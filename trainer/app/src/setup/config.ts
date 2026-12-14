import type { Catalog, ConfigField, GearEntry, Snapshot, TrainerConfig, TrainerEngine } from "../../../contracts/engine";
import type { Profile, ProfileGearItem } from "../../../contracts/profile";
import { editField, fieldValue, numericIssue, rangesFor, validItems } from "./fields";
import { ranks, talentError } from "./talents";
import { enchantFits } from "./catalog";
import { commandLookup, equipment, resolveSlot } from "../input/macros";

export const slots: Record<string, string> = {
  head: "Head", neck: "Neck", shoulder: "Shoulder", back: "Back", chest: "Chest",
  wrist: "Wrist", hands: "Hands", waist: "Waist", legs: "Legs", feet: "Feet",
  finger1: "Ring 1", finger2: "Ring 2", trinket1: "Trinket 1", trinket2: "Trinket 2",
  mainHand: "Main hand", offHand: "Off hand", ranged: "Ranged",
};

export { editField, fieldValue } from "./fields";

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
  const gear = profile.gear.trainer.filter(
    (g) => g.origin !== "missing" && g.id > 0 && Object.hasOwn(slots, g.slot),
  );
  if (gear.length) config.gear = gear.map(({ slot, id, enchant }) => ({ slot, id, enchant }));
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
  const fields = engine.describeConfig();
  const defaults = characterConfig(engine, profile, search, fields);
  const storageKey = "forever.trainer.setup." + profile.character.name + "." + defaults.race;
  let names: Map<number, string> | undefined;

  let catalog: Catalog | undefined;
  const metadata = () => catalog ??= engine.catalog();

  function prepare(config: TrainerConfig, confirmed = false) {
    for (const field of fields) {
      const issue = numericIssue(config, field);
      if (issue) throw Error(issue);
    }
    const variation = rangesFor(fields, config).find((f) => f.path === "encounter.variation");
    if (variation) {
      const issue = numericIssue(config, variation);
      if (issue) throw Error(issue);
    }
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
      const source = profile.gear.trainer.find((g) => g.slot === piece.slot && g.id === piece.id);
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
        } else if (unlearned.has(label.replaceAll(" ", ""))) {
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
      return {
        config, confirmed, slots, lookup, hud, plan: engine.talentPlan?.(config.talents),
        race: race?.label ?? profile.character.race,
        weapons: trainer.filter((g) => g.slot === "mainHand" || g.slot === "offHand").map((g) => g.name),
        equipped,
        warnings: (preview.snapshot() as Snapshot & { warnings?: string[] }).warnings ?? [],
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
      if ("ragePotion" in defaults.consumables && "mightyRagePotion" in config.consumables) {
        config.consumables.ragePotion ??= config.consumables.mightyRagePotion === false
          ? "none" : defaults.consumables.ragePotion;
        delete config.consumables.mightyRagePotion;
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
      const restored = prepare(config, saved.confirmed === true || config.talents !== defaults.talents);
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
    get current() { return current; },
    get previous() { return previous; },
    apply(config: TrainerConfig, confirm = false) {
      const confirmed = confirm || (config !== defaults && (current.confirmed || config.talents !== current.config.talents));
      const accepted = prepare(config, confirmed);
      if (JSON.stringify(current.config) !== JSON.stringify(config)) previous = current.config;
      current = accepted;
      if (typeof window === "undefined") return false;
      try {
        if (config === defaults && !confirmed) window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, JSON.stringify({ version, config, confirmed }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
