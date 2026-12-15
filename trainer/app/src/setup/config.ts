import type { Catalog, ConfigField, GearEntry, TrainerConfig, TrainerEngine } from "../../../contracts/engine";
import type { Profile, ProfileGearItem } from "../../../contracts/profile";
import { editField, fieldValue, numericIssue, rangesFor, validItems } from "./fields";
import { ranks, talentError } from "./talents";
import { enchantFits } from "./catalog";
import { commandLookup, equipment, liveEquipment, resolveSlot } from "../input/macros";
import { markerIssue } from "./markers";
import { createEstimates } from "./simulation";
import { bagStatus, practiceConfig } from "./stock";
import { scriptedOpening } from "./opening";
import { confirmedContact, passThrough } from "./evidence";

export const slots: Record<string, string> = {
  head: "Head", neck: "Neck", shoulder: "Shoulder", back: "Back", chest: "Chest",
  wrist: "Wrist", hands: "Hands", waist: "Waist", legs: "Legs", feet: "Feet",
  finger1: "Ring 1", finger2: "Ring 2", trinket1: "Trinket 1", trinket2: "Trinket 2",
  mainHand: "Main hand", offHand: "Off hand", ranged: "Ranged",
};

export { editField, fieldValue } from "./fields";

export function practiceGear(items: ProfileGearItem[]) {
  const order = Object.keys(slots);
  return items.filter((piece) => piece.id > 0 && piece.origin !== "missing" && Object.hasOwn(slots, piece.slot))
    .map(({ slot, id, enchant }) => ({ slot, id, enchant }))
    .sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
}

export function withGear(config: TrainerConfig, items: ProfileGearItem[]) {
  return { ...config, gear: practiceGear(items) };
}

export function editGear(config: TrainerConfig, entry: GearEntry): TrainerConfig {
  const gear = config.gear.filter((piece) => piece.slot !== entry.slot);
  if (entry.id) gear.push(entry);
  const order = Object.keys(slots);
  gear.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  return { ...config, gear };
}

function characterConfig(engine: TrainerEngine, profile: Profile, search: string, fields: ConfigField[]) {
  const config = engine.defaultConfig(profile.character.race.toLowerCase().replaceAll(" ", ""));
  config.talents = profile.talents.trainer.string;
  if (profile.ragePotion && "ragePotion" in config.consumables)
    config.consumables.ragePotion = profile.ragePotion;
  config.consumables = bagStatus(profile, config).corrected;
  const gear = practiceGear(profile.gear.trainer);
  if (gear.length) config.gear = gear;
  config.encounter.variation = 0;
  const supported = (path: string, value: number) => {
    const field = fields.find((f) => f.path === path);
    return Number.isFinite(value) && value >= (field?.min ?? 0) && value <= (field?.max ?? Infinity) &&
      (field?.step !== 1 || Number.isInteger(value));
  };
  const duration = Number(new URLSearchParams(search).get("duration"));
  if (duration > 0 && supported("encounter.duration", duration)) config.encounter.duration = duration;
  const queueWindow = Number(profile.client.cvars.SpellQueueWindow ?? 400);
  if (supported("session.queueWindowMs", queueWindow)) config.session.queueWindowMs = queueWindow;
  return config;
}

function validateEnchants(catalog: Catalog, gear: GearEntry[]) {
  for (const { slot, id, enchant } of gear) {
    if (!enchantFits(catalog, slot, id, enchant)) throw Error(`That enchant doesn’t fit the ${slots[slot].toLowerCase()} item.`);
  }
}

const version = 1;

export function createSetup(engine: TrainerEngine, profile: Profile, search: string) {
  const fields = engine.describeConfig().map((field) =>
    field.path === "session.startingDistance" && confirmedContact(profile)
      ? { ...field, help: `Starts below 3.5 yd begin at 3.5 yd from the dummy’s center. Charge or Intercept from 8–25 yd. ${passThrough}` }
      : field,
  );
  const defaults = characterConfig(engine, profile, search, fields);
  const storageKey = "forever.trainer.setup." + profile.character.name + "." + defaults.race;
  let names: Map<number, string> | undefined;

  let catalog: Catalog | undefined;
  const metadata = () => catalog ??= engine.catalog();
  const gearKey = (config: TrainerConfig) => JSON.stringify([
    profile.capturedAt, config.gear.map(({ slot, id, enchant }) => [slot, id, enchant]),
  ]);

  function prepare(draft: TrainerConfig, confirmed = false, reviewed = false) {
    const config = practiceConfig(profile, draft);
    for (const field of fields) {
      const issue = numericIssue(config, field);
      if (issue) throw Error(issue);
    }
    const variation = rangesFor(fields, config).find((f) => f.path === "encounter.variation");
    if (variation) {
      const issue = numericIssue(config, variation);
      if (issue) throw Error(issue);
    }
    const invalidMarker = markerIssue(config.encounter);
    if (invalidMarker) throw Error(invalidMarker);
    if (fields.length) validateEnchants(metadata(), config.gear);
    let commands;
    try {
      commands = engine.commands(config);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("talent string")) {
        throw Error(talentError(err.message, metadata().talentTrees ?? [], current?.config.talents ?? defaults.talents, config.talents));
      }
      throw err;
    }
    const trainer = config.gear.map((piece): ProfileGearItem => {
      const source = [...profile.gear.trainer, ...profile.gear.planned ?? [], ...profile.gear.worn, ...profile.gear.previous?.worn ?? []]
        .find((g) => g.slot === piece.slot && g.id === piece.id);
      if (source) return { ...source, ...piece };
      names ??= new Map(metadata().items.map((item) => [item.id, item.name]));
      return { ...piece, name: names.get(piece.id) ?? String(piece.id), origin: "worn" };
    });
    const loadout = { ...profile, gear: { ...profile.gear, trainer } };
    const lookup = commandLookup(commands, loadout);
    const equipped = equipment(loadout);
    const races = config.race === defaults.race && config.useRacial !== false ? [] : metadata().raceDetails;
    const race = races?.find((entry) => entry.value === config.race);
    const imported = races?.find((entry) => entry.value === defaults.race);
    const trees = fields.length ? metadata().talentTrees ?? [] : [];
    const build = ranks(config.talents, trees);
    const unlearned = new Set(trees.flatMap((tree, i) => tree.talents.flatMap(({ name, order }) =>
      build[i][order] ? [] : [name.replaceAll(" ", "")],
    )));
    const slots = { ...profile.slots };
    if (race || unlearned.size) {
      for (const [key, slot] of Object.entries(slots)) {
        const { label } = resolveSlot(loadout, slot, { stance: "berserker", combat: true, equipped });
        if (label === imported?.ability) {
          if (race?.ability && lookup(race.ability)) slots[key] = { ...slot, trainerName: race.ability };
          else delete slots[key];
        } else if (unlearned.has(label.replaceAll(" ", "")) && slot.name !== "ToSpear" && !lookup(label)) {
          delete slots[key];
        }
      }
    }
    const hud = { ...profile.hud };
    const cues = hud.foreverWarriorHud?.slots;
    if (unlearned.size && cues && typeof cues === "object") {
      hud.foreverWarriorHud = {
        ...hud.foreverWarriorHud,
        slots: Object.fromEntries(Object.entries(cues).map(([key, row]) =>
          [key, Array.isArray(row) ? row.filter((name) => !unlearned.has(name)) : row],
        )),
      };
    }
    const preview = engine.createSession(config, 1, "manual");
    try {
      const snapshot = preview.snapshot();
      return {
        config, draft, confirmed, reviewed, slots, lookup, hud, plan: engine.talentPlan?.(config.talents),
        race: race?.label ?? profile.character.race,
        weapons: trainer.filter((g) => g.slot === "mainHand" || g.slot === "offHand").map((g) => g.name),
        equipped: liveEquipment(equipped, snapshot),
        snapshot,
        warnings: snapshot.warnings ?? [],
      };
    } finally {
      preview.dispose();
    }
  }

  function restore() {
    if (!fields.length || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.version !== version) return;
      let config: TrainerConfig = saved.config;
      if (typeof config.talents !== "string" || typeof config.race !== "string") return;
      if (config.useRacial !== undefined && typeof config.useRacial !== "boolean") return;
      if (config.session.startingDistance === undefined && defaults.session.startingDistance !== undefined) {
        config.session.startingDistance = defaults.session.startingDistance;
        config.rotation.prepull = config.rotation.prepull && config.session.autoPrepull;
      }
      config.session.repeatHeroicStrikeCancels ??= defaults.session.repeatHeroicStrikeCancels;
      config.session.stopCastingClearsQueue ??= defaults.session.stopCastingClearsQueue;
      config.session.replaceQueuedAttack ??= defaults.session.replaceQueuedAttack;
      const inheritedRage = defaults.session.prepullRage && !config.session.prepullRage;
      if (defaults.session.prepullRage) config.session.prepullRage = true;
      if (defaults.encounter.events && config.encounter.events === undefined) config.encounter.events = [];
      if ("ragePotion" in defaults.consumables && "mightyRagePotion" in config.consumables) {
        config.consumables.ragePotion ??= config.consumables.mightyRagePotion === false
          ? "none" : defaults.consumables.ragePotion;
        delete config.consumables.mightyRagePotion;
      }
      if (saved.hypotheticalPotion === "great" || saved.hypotheticalPotion === "mighty") {
        config.consumables.ragePotion = saved.hypotheticalPotion;
      }
      const explosives = fields.find((f) => f.path === "consumables.dynamiteName")?.choices;
      const match = explosives?.find((option) => option.value === config.consumables.dynamiteName);
      if (match?.damage) config.consumables.dynamiteDamage = match.damage;
      for (const field of fields) {
        const value = fieldValue(config, field);
        if (field.type === "choice") {
          if (field.path === "consumables.statItems" && validItems(field, value)) continue;
          if (!field.choices?.some((option) => option.value === (value ?? ""))) return;
        } else if (typeof value !== field.type) return;
      }
      if (typeof config.rotation.inFront === "boolean" && config.rotation.inFront !== config.encounter.inFront) {
        config.rotation.inFront = true;
        config.encounter.inFront = true;
      }
      const repaired: string[] = [];
      function restoreNumber(field: ConfigField) {
        if (!numericIssue(config, field)) return;
        const value = fieldValue(defaults, field);
        config = editField(config, field, value);
        repaired.push(`${field.label} restored to ${value}.`);
      }
      fields.forEach(restoreNumber);
      const variation = rangesFor(fields, config).find((f) => f.path === "encounter.variation");
      if (variation) restoreNumber(variation);
      const removed: string[] = [];
      for (const entry of config.gear) {
        if (entry.enchant && !enchantFits(metadata(), entry.slot, entry.id, entry.enchant)) {
          entry.enchant = 0;
          removed.push(slots[entry.slot]);
        }
      }
      const invalidMarker = markerIssue(config.encounter);
      if (invalidMarker) {
        const events = config.encounter.events;
        config.encounter.events = [];
        if (Array.isArray(events)) {
          const seen = new Set<string>();
          for (const event of events) {
            if (markerIssue({ ...config.encounter, events: [event] })) continue;
            const id = event.id.trim();
            if (!seen.has(id)) config.encounter.events.push({ ...event, id });
            seen.add(id);
          }
        }
      }
      const restored = prepare(config, saved.confirmed === true && saved.talentSnapshot === profile.capturedAt,
        saved.reviewedGear === gearKey(config));
      if (invalidMarker) restored.warnings.push(`Invalid saved markers were skipped. ${invalidMarker}`);
      if (inheritedRage && config.rotation.startingRage)
        restored.warnings.push(`Your saved ${config.rotation.startingRage} starting rage now applies to you and the script. Change it in Rotation.`);
      if (repaired.length) restored.warnings.push(`Saved values outside the supported range. ${repaired.join(" ")}`);
      if (removed.length) restored.warnings.push(`Incompatible saved enchants were removed from ${removed.join(", ")}.`);
      return restored;
    } catch {
      return;
    }
  }

  let current: ReturnType<typeof prepare>;
  current = restore() ?? prepare(defaults);
  let previous: TrainerConfig | undefined;
  return {
    defaults,
    fields,
    source: profile,
    gearCatalog: metadata,
    engineVersion: engine.version(),
    opening: () => scriptedOpening(engine, current.config),
    ...createEstimates(engine, fields.length > 0),
    get current() { return current; },
    get previous() { return previous; },
    apply(config: TrainerConfig, confirm = false, review?: boolean) {
      const reset = config === defaults && !confirm && review === undefined;
      const confirmed = confirm || (!reset && current.confirmed && config.talents === current.config.talents);
      const reviewed = review ?? (!reset && current.reviewed && gearKey(current.config) === gearKey(config));
      const accepted = prepare(config, confirmed, reviewed);
      if (JSON.stringify(current.draft) !== JSON.stringify(config)) previous = current.config;
      current = accepted;
      if (typeof window === "undefined") return false;
      try {
        if (reset) window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, JSON.stringify({
          version, config: accepted.config, confirmed,
          hypotheticalPotion: accepted.config === config ? undefined : config.consumables.ragePotion,
          talentSnapshot: confirmed ? profile.capturedAt : undefined,
          reviewedGear: reviewed ? gearKey(config) : undefined,
        }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
