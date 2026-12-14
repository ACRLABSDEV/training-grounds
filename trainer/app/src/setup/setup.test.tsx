import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import init, * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import profileJson from "../../../profile/profile.json";
import type { Profile } from "../../../contracts/profile";
import type { ConfigField, TrainerConfig } from "../../../contracts/engine";
import { createFilterQuery, createFilterRule } from "@/components/reui/filters/filters-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createPractice } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { createSetup, editField, editGear, fieldValue, slots } from "./config";
import { enchantsFor, itemsFor, loadCatalog, type GearCatalog } from "./catalog";
import { searchItems } from "./ItemPicker";
import { Gear } from "./Gear";
import { rowsFor } from "./fields";
import { compare } from "./Stats";
import { ranks, withRank } from "./talents";
import { itemStats } from "./Sheet";
import { Settings } from "./Settings";
import { ExpectationStrip, Setup } from "./Setup";

const profile = profileJson as Profile;
const engine = wrap(wasm);
let fields: ConfigField[];
let catalog: GearCatalog;
const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };

beforeAll(async () => {
  const binary = new URL("../../../engine-wasm/pkg/forever_trainer_engine_bg.wasm", import.meta.url);
  await init({ module_or_path: await readFile(binary) });
  fields = engine.describeConfig();
  catalog = loadCatalog(engine, profile.character.race);
});

afterEach(() => vi.unstubAllGlobals());

function edit(config: TrainerConfig, path: string, value: boolean | string | number) {
  return editField(config, fields.find((field) => field.path === path)!, value);
}

function storage() {
  const records = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
      removeItem: (key: string) => records.delete(key),
    },
  });
  return records;
}

it("uses the imported loadout and passes each field type and the new gear through a real session", () => {
  const original = createSetup(engine, profile, "").defaults;
  expect(original.gear).toContainEqual({ slot: "offHand", id: 19103, enchant: 1900 });
  expect(original.talents).toBe(profile.talents.trainer.string);
  let config = editGear(original, { slot: "trinket1", id: 744, enchant: 0 });
  config = editGear(config, { slot: "chest", id: 252484, enchant: 1891 });
  config = edit(config, "buffs.kings", false);
  config = edit(config, "debuffs.sunderArmor", false);
  config = edit(config, "consumables.statItems", "[]");
  config = edit(config, "rotation.reaction", 0.123);
  config = edit(config, "encounter.mobType", "beast");
  config = edit(config, "encounter.duration", 15);
  config = edit(config, "session.queueWindowMs", 250);
  expect(original.buffs.kings).toBe(true);
  expect(config.gear).toHaveLength(17);
  expect(config.gear).toContainEqual({ slot: "chest", id: 252484, enchant: 1891 });
  expect(config).toMatchObject({
    buffs: { kings: false }, debuffs: { sunderArmor: false },
    consumables: { statItems: "[]" }, rotation: { reaction: 0.123 },
    encounter: { mobType: "beast", duration: 15 }, session: { queueWindowMs: 250 },
  });
  const app = createPractice(engine, profile, false, scene, "");
  app.setup.apply(config);
  expect(app.lookup("13")?.name).toBe("Thunderbrew's Boot Flask");
  app.start("manual", 42);
  app.fastForward(15);
  const report = app.report()!;
  expect(report.config).toEqual(config);
  expect(report.tally.seconds).toBe(15);
  expect(report.expectation.dps).toEqual(engine.expectation(config, 500, 42).dps);
  app.back();
});

it("changes the distribution when target armor changes at the same seed", () => {
  const original = createSetup(engine, profile, "").defaults;
  const changed = edit(original, "encounter.targetArmor", 15000);
  const baseline = engine.expectation(original, 500, 42).dps;
  const armored = engine.expectation(changed, 500, 42).dps;
  expect(armored.mean).toBeLessThan(baseline.mean);
  expect(armored.p90).toBeLessThan(baseline.p10);
  expect(armored.p10).toBeGreaterThan(0);
});

it("restores a validated setup, preserves it on rejection, and resets to the profile", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "");
  const next = edit(setup.defaults, "encounter.duration", 60);
  expect(setup.apply(next)).toBe(true);
  expect(() => setup.apply(edit(next, "encounter.variation", 61))).toThrow(/variation/);
  expect(setup.current.config.encounter.variation).toBe(0);
  const restarted = createSetup(engine, profile, "");
  expect(restarted.current.config.encounter.duration).toBe(60);
  restarted.apply(restarted.defaults);
  expect(records.size).toBe(0);
  expect(createSetup(engine, profile, "").current.config.encounter.duration).toBe(180);
});

it("keeps the previous percentile range clearly labeled when a two-hand combination is rejected", () => {
  const setup = createSetup(engine, profile, "");
  const accepted = engine.expectation(setup.defaults, 500, 42);
  const invalid = editGear(setup.defaults, { slot: "mainHand", id: 647, enchant: 0 });
  expect(() => setup.apply(invalid)).toThrow(/off hand/);
  const html = renderToStaticMarkup(
    <ExpectationStrip accepted={accepted} error="Incompatible off hand" loading={false} retry={() => {}} />,
  );
  for (const text of ["Retry", "Last valid DPS", "Incompatible off hand"]) expect(html).toContain(text);
  for (const dps of [accepted.dps.mean, accepted.dps.p10, accepted.dps.p90]) {
    expect(html).toContain(dps.toLocaleString("en-US", { maximumFractionDigits: 1 }));
  }
  const valid = editGear(invalid, { slot: "offHand", id: 0, enchant: 0 });
  setup.apply(valid);
  expect(setup.current.weapons).toEqual(["Destiny"]);
});

it("ignores an older version even if the engine still accepts its config, and tolerates corrupt saves", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "");
  setup.apply(edit(setup.defaults, "encounter.duration", 12));
  const [[key, raw]] = records;
  const saved = JSON.parse(raw);
  expect(saved.version).toBe(1);
  records.set(key, JSON.stringify({ ...saved, version: 0 }));
  expect(createSetup(engine, profile, "").current.config).toEqual(setup.defaults);
  records.set(key, "{");
  expect(createSetup(engine, profile, "").current.config).toEqual(setup.defaults);
});

it("matches paired slots, excludes invalid hands and searches the slot by name, level and ID", () => {
  const main = itemsFor(catalog, "mainHand");
  const off = itemsFor(catalog, "offHand");
  expect(main.some((item) => item.id === 647)).toBe(true);
  expect(off.some((item) => item.id === 647)).toBe(false);
  expect(off.some((item) => item.id === 19103)).toBe(true);
  const query = createFilterQuery([
    createFilterRule({ id: "min", path: ["itemLevel"], operator: "gte", value: 65 }),
  ]);
  expect(searchItems(off, "fRoStBiTe", query).map((item) => item.id)).toContain(19103);
  expect(searchItems(off, "19103", createFilterQuery())[0].name).toBe("Frostbite");
  expect(searchItems(main, "Destiny", query).some((item) => item.id === 647)).toBe(false);
  for (const slot of ["finger1", "finger2"]) {
    expect(itemsFor(catalog, slot).some((item) => item.id === 19325)).toBe(true);
    expect(itemsFor(catalog, slot).every((item) => item.slot === "finger")).toBe(true);
  }
  expect(enchantsFor(catalog, "hands", itemsFor(catalog, "hands")[0]).some((option) => option.value === 927)).toBe(true);
  expect(enchantsFor(catalog, "mainHand", main.find((item) => item.id === 647)).filter((option) => option.value === 805)).toHaveLength(1);
});

it("filters enchants by both the hand and the equipped item before grouping effect IDs", () => {
  const item = (id: number) => catalog.items.find((item) => item.id === id)!;
  const one = enchantsFor(catalog, "mainHand", item(22384));
  const off = enchantsFor(catalog, "offHand", item(19103));
  const two = enchantsFor(catalog, "mainHand", item(647));
  expect(item(22384).name).toBe("Persuader");
  expect(one).toHaveLength(30);
  expect(off).toEqual(one);
  expect(two).toHaveLength(46);
  for (const option of one) {
    expect(option.effect.length).toBeGreaterThan(2);
    expect(option.label).not.toMatch(/2H |Shield|Off-Hand|Fishing Line/);
  }
  expect(one.find((option) => option.value === 805)?.label).toContain("Greater Striking");
  expect(two.find((option) => option.value === 805)?.label).toContain("Minor Impact");
  expect(two.find((option) => option.value === 2618)?.effect).toBe("Agility +9");
  expect(two.find((option) => option.value === 7943)?.effect).toContain("+200 Strength");
  expect(two.map((option) => option.label).join(" ")).not.toMatch(/Shield|Off-Hand|Fishing Line/);
  expect(enchantsFor(catalog, "ranged", item(19107))).toHaveLength(7);
  expect(enchantsFor(catalog, "ranged", item(13173))).toEqual([]);
  expect(enchantsFor(catalog, "head", undefined)).toEqual([]);
  expect(enchantsFor(catalog, "hands", item(12640))).toEqual([]);
  const head = enchantsFor(catalog, "head", item(12640));
  expect(head).toHaveLength(16);
  expect(head.find((e) => e.value === 2583)?.label).toBe("Presence of Might");
  expect(head.some((e) => e.value >= 2584 && e.value <= 2591)).toBe(false);
  const arcanums = head.filter((e) => e.label === "Lesser Arcane Amalgamation");
  expect(new Set(arcanums.map((e) => e.effect))).toEqual(new Set([
    "Mana +150", "HP +100", "Armor +125", "+20 Fire Resistance", "Strength +8", "Stamina +8",
    "Agility +8", "Intellect +8", "Spirit +8",
  ]));
});

it("refuses impossible enchants and salvages older saves without the incompatible enchant", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "");
  const orc = { ...setup.defaults, race: "Orc" };
  setup.apply(orc);
  const gear = orc.gear.find((piece) => piece.slot === "mainHand")!;
  for (const enchant of [7943, 2618, 7659, 1704, 2603, 2584]) {
    expect(() => setup.apply(editGear(orc, { ...gear, enchant }))).toThrow(/doesn’t fit the main hand/);
    expect(setup.current.config).toBe(orc);
  }
  const [key] = records.keys();
  records.set(key, JSON.stringify({ version: 1, config: editGear(orc, { ...gear, enchant: 2618 }) }));
  const restored = createSetup(engine, profile, "").current;
  expect(restored.config.race).toBe("Orc");
  expect(restored.config.gear).toContainEqual({ ...gear, enchant: 0 });
  expect(restored.warnings.join(" ")).toContain("Main hand");
  const strength = editGear(orc, { slot: "head", id: 12640, enchant: 1506 });
  const bare = editGear(orc, { slot: "head", id: 12640, enchant: 0 });
  const stats = (build: TrainerConfig) => engine.expectation(edit(build, "buffs.kings", false), 5, 42).stats!;
  expect(stats(strength).strength - stats(bare).strength).toBe(8);
});

it("offers the imported rage potion and both alternatives with their actual script effects", () => {
  const setup = createSetup(engine, profile, "");
  const potion = fields.find((field) => field.path === "consumables.ragePotion")!;
  expect(potion.choices?.map((item) => item.value)).toEqual(["none", "great", "mighty"]);
  expect(setup.defaults.consumables.ragePotion).toBe("great");
  expect(rowsFor(setup.defaults, potion)).toHaveLength(1);
  for (const value of ["great", "mighty", "none"]) {
    const config = editField(setup.defaults, potion, value);
    const uses = engine.expectation(config, 40, 42).perFight.uses;
    expect(uses.some((u) => u.name === "Great Rage Potion")).toBe(value === "great");
    expect(uses.some((u) => u.name === "Mighty Rage Potion")).toBe(value === "mighty");
  }
});

it("renders all 17 slots, an empty choice, provenance, and the catalog loading state", () => {
  const app = createPractice(engine, profile, false, scene, "");
  const config = editGear(app.config, { slot: "offHand", id: 0, enchant: 0 });
  expect(config.gear).toHaveLength(16);
  const html = renderToStaticMarkup(
    <TooltipProvider>
      <Gear config={config} catalog={catalog} profileGear={profile.gear.trainer}
        error={undefined} retry={() => {}} change={() => {}} />
    </TooltipProvider>,
  );
  expect(Object.keys(slots)).toHaveLength(17);
  for (const label of Object.values(slots)) expect(html).toContain(label);
  for (const text of ["Choose item", "Lionheart Helm", "Planned and owned", "Arcanum of Rapidity"]) {
    expect(html).toContain(text);
  }
  const pending = renderToStaticMarkup(<TooltipProvider><Setup app={app} back={() => {}} /></TooltipProvider>);
  expect(pending).toContain("Expected DPS");
  expect(pending.match(/data-slot="skeleton"/g)?.length).toBeGreaterThan(17);
});

it("renders dynamic fields from each group and round-trips the unspecified choice", () => {
  const nextField: ConfigField = { group: "rotation", path: "rotation.extra", label: "Extra setting", type: "boolean" };
  const defaults = createSetup(engine, profile, "").defaults;
  const configured = edit(edit(defaults, "encounter.mobType", "beast"), "encounter.mobType", "");
  expect(configured.encounter.mobType).toBeNull();
  const config = editField(configured, nextField, true);
  expect(fieldValue(config, nextField)).toBe(true);
  const all = [...fields, nextField];
  const html = renderToStaticMarkup(
    <Settings groups={["buffs", "debuffs", "consumables", "rotation", "encounter", "session"]}
      fields={all} config={config} change={() => {}} />,
  );
  for (const field of all) {
    if (["consumables.dynamiteDamage", "rotation.inFront", "rotation.prepull", "consumables.statItems"].includes(field.path)) continue;
    expect(html.includes(field.label), field.label).toBe(true);
  }
  expect(html.includes("Dynamite damage")).toBe(false);
  for (const label of ["Automatic pre-pull", "Attack from the front", "Dynamite", "Flask"]) {
    expect(html.split('aria-label="' + label + '"')).toHaveLength(2);
  }
  expect(html).toContain("Unspecified");
});

it("keeps the last good build on parser errors, confirms an assumption and resets after reload", () => {
  storage();
  const setup = createSetup(engine, profile, "");
  expect(setup.current.confirmed).toBe(false);
  setup.apply(setup.defaults, true);
  expect(createSetup(engine, profile, "").current.confirmed).toBe(true);
  const orc = { ...setup.defaults, race: "Orc", talents: "30303213002-050530045122100031" };
  setup.apply(orc);
  expect(() => setup.apply({ ...orc, talents: "4" })).toThrow(/Improved Heroic Strike.*3/);
  expect(() => setup.apply({ ...orc, talents: "31303213002-050530045122100231" })).toThrow(/Deflection.*52.*51/);
  expect(() => setup.apply({ ...orc, talents: "abc" })).toThrow(/non-digit/);
  expect(setup.current.config).toEqual(orc);
  const restored = createSetup(engine, profile, "");
  expect(restored.current.config).toEqual(orc);
  expect(restored.current.slots[106].trainerName).toBe("Blood Fury");
  restored.apply(restored.defaults);
  expect(restored.current.confirmed).toBe(false);
  expect(restored.current.config.race).toBe("Troll");
  expect(restored.current.config.talents).toBe(profile.talents.trainer.string);
});

it("runs a manual build without Bloodthirst and compares it to a script without Bloodthirst", () => {
  const app = createPractice(engine, profile, false, scene, "?duration=30");
  const build = { ...app.config, race: "Orc", talents: "30303213002-05053004512210023" };
  const before = engine.expectation(app.config, 500, 42);
  app.setup.apply(build);
  expect(app.profile.slots[101]).toBeUndefined();
  expect(JSON.stringify(app.profile.hud.foreverWarriorHud?.slots)).not.toContain("Bloodthirst");
  expect(JSON.stringify(profile.hud.foreverWarriorHud?.slots)).toContain("Bloodthirst");
  expect(app.profile.slots[106].trainerName).toBe("Blood Fury");
  expect(app.lookup("Bloodthirst")).toBeUndefined();
  app.start("manual", 42);
  app.fastForward(1);
  expect(app.state().commands).not.toHaveProperty("bloodthirst");
  app.pressKey("5");
  app.pressKey("0");
  app.fastForward(30);
  const report = app.report()!;
  expect(report.presses.map((press) => press.command)).not.toContain("bloodthirst");
  expect(report.presses).toContainEqual(expect.objectContaining({ command: app.lookup("Blood Fury")!.id, outcome: "cast" }));
  expect(report.config).toEqual(build);
  expect(report.expectation.dps).toEqual(engine.expectation(build, 500, 42).dps);
  expect(report.expectation.dps.mean).not.toBe(before.dps.mean);
  expect(report.expectation.perFight.sources.some((s) => s.source === "bloodthirst" && s.count > 0)).toBe(false);
  expect(report.findings.some((f) => f.id === "cast.bloodthirst")).toBe(false);
  app.back();
});

it("uses the selected racial in the script, session and bindings, including disabled cooldowns", () => {
  const app = createPractice(engine, profile, false, scene, "?duration=30");
  expect(catalog.raceDetails).toHaveLength(10);
  expect(catalog.talentTrees?.map((t) => [t.name, t.talents.length])).toEqual([
    ["Arms", 17], ["Fury", 18], ["Protection", 18],
  ]);
  for (const race of catalog.raceDetails!) {
    app.setup.apply({ ...app.setup.defaults, race: race.value });
    if (race.ability && !race.passive) expect(app.lookup(race.ability)).toBeDefined();
    else expect(app.profile.slots[106]).toBeUndefined();
  }
  app.setup.apply({ ...app.setup.defaults, useRacial: false, talents: "--2" });
  for (const slot of [97, 101, 106, 107]) expect(app.profile.slots[slot]).toBeUndefined();
  expect(JSON.stringify(app.profile.hud.foreverWarriorHud?.slots)).not.toMatch(/RecklessSwings|DeathWish|Bloodthirst|Flurry/);
  app.start("autopilot", 42);
  app.fastForward(30);
  const report = app.report()!;
  expect(report.config.useRacial).toBe(false);
  for (const tally of [report.tally, report.expectation.perFight]) {
    expect(tally.uses.map((use) => use.name)).not.toContain("Berserking");
  }
  app.back();
  app.setup.apply(app.setup.defaults);
  expect(app.lookup("Berserking")).toBeDefined();
});

it("edits rank digits without shifting later trees or using the wrong rank limits", () => {
  const trees = catalog.talentTrees!;
  const start = ranks("30303213002-050530045122100231", trees);
  expect(withRank(start, 1, 17, 0)).toBe("30303213002-05053004512210023");
  expect(withRank(ranks("", trees), 2, 0, 2)).toBe("--2");
  expect(withRank(ranks("--2", trees), 0, 2, 1)).toBe("001--2");
  expect(trees[1].talents[17]).toMatchObject({ name: "Bloodthirst", order: 17, maxRank: 1 });
});

it("rejects out-of-range numbers without changing either accepted comparison", () => {
  const setup = createSetup(engine, profile, "");
  const sixty = edit(setup.defaults, "encounter.duration", 60);
  setup.apply(sixty);
  for (const field of fields.filter((entry) => entry.type === "number")) {
    expect(Number.isFinite(field.min), field.path).toBe(true);
    expect(Number.isFinite(field.max), field.path).toBe(true);
    for (const value of [null, field.min! - 1, field.max! + 1]) {
      expect(() => setup.apply(editField(sixty, field, value))).toThrow(field.label);
    }
  }
  expect(() => setup.apply(edit(sixty, "encounter.duration", 0))).toThrow(/1 to 600/);
  expect(() => setup.apply(edit(sixty, "encounter.targetLevel", 64))).toThrow(/57 to 63/);
  expect(setup.current.config).toBe(sixty);
  expect(setup.previous).toBe(setup.defaults);
});

it("bounds every numeric input before estimating, including restored builds and fight endpoints", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "?duration=100000");
  expect(setup.defaults.encounter.duration).toBe(180);
  for (const field of fields.filter((entry) => entry.type === "number")) {
    const invalid = editField(setup.defaults, field, field.max! + 1);
    expect(() => engine.expectation(invalid, 1, 42)).toThrow();
    const base = field.path === "encounter.variation" ? edit(setup.defaults, "encounter.duration", 300.5) : setup.defaults;
    for (const value of [field.min!, field.max!]) {
      const valid = editField(base, field, value);
      expect(engine.expectation(valid, 2, 42).dps.mean, field.label).toBeGreaterThanOrEqual(0);
      setup.apply(valid);
    }
  }
  for (const [path, value] of [
    ["encounter.duration", 100000], ["encounter.duration", 0.01], ["rotation.battleShoutAp", 999999999],
    ["rotation.reaction", 999999999], ["encounter.variation", 179.01], ["rotation.heroicStrikeThreshold", 42.5],
  ] as const) {
    const invalid = edit(setup.defaults, path, value);
    expect(() => setup.apply(invalid)).toThrow();
    expect(() => engine.expectation(invalid, 1, 42)).toThrow();
    const [key] = records.keys();
    records.set(key, JSON.stringify({ version: 1, config: invalid }));
    expect(createSetup(engine, profile, "").current.config).toEqual(setup.defaults);
  }
  const long = edit(setup.defaults, "encounter.duration", 599);
  expect(() => setup.apply(edit(long, "encounter.variation", 1.01))).toThrow(/variation/);
});

it("recovers from a huge legacy fight without discarding an imported odd build or potion", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "");
  const odd = { ...setup.defaults, race: "Orc", talents: "00000000000-000000000000000001" };
  setup.apply(odd);
  const [key] = records.keys();
  let config = edit(odd, "encounter.duration", 100000);
  config = edit(config, "rotation.battleShoutAp", 999999999);
  config = edit(config, "consumables.ragePotion", "none");
  records.set(key, JSON.stringify({ version: 1, config }));
  const { current } = createSetup(engine, profile, "");
  expect(current.config).toMatchObject({
    race: "Orc", talents: odd.talents, encounter: { duration: 180 }, rotation: { battleShoutAp: 115 },
    consumables: { ragePotion: "none" },
  });
  expect(current.warnings.join(" ")).toMatch(/Shout.*115.*Fight length.*180/);
  expect(current.plan?.warning).toMatch(/not legal in the game.*30 Fury.*Death Wish/);
});

it("links facing, opening choices, explosive damage and independent consumable groups across reload", () => {
  storage();
  const setup = createSetup(engine, profile, "");
  let next = edit(setup.defaults, "encounter.inFront", true);
  expect(next.rotation.inFront).toBe(true);
  next = edit(next, "encounter.inFront", false);
  expect(next.rotation.inFront).toBe(false);
  const choose = (label: string, value: string) => {
    const rows = fields.flatMap((field) => rowsFor(next, field));
    next = rows.find((row) => row.field.label === label)!.update(value);
  };
  choose("Automatic pre-pull", "script");
  expect(next.rotation.prepull).toBe(true);
  expect(next.session.autoPrepull).toBe(false);
  choose("Dynamite", "Ez-Thro Dynamite II");
  expect(JSON.parse(String(next.consumables.dynamiteDamage))).toEqual([213, 287]);
  choose("Strength", "Juju Power");
  choose("Food", "Mightfish Steak");
  setup.apply(next);
  const restored = createSetup(engine, profile, "").current.config;
  expect(restored).toEqual(next);
  const active = JSON.parse(String(restored.consumables.statItems));
  expect(active).toContain("Juju Power");
  expect(active).toContain("Mightfish Steak");
  expect(active).not.toContain("Elixir of Ferocity");
});

it("matches the sheet in the batch report and keeps small changes neutral", () => {
  const setup = createSetup(engine, profile, "");
  const baseline = engine.expectation(setup.defaults, 500, 42);
  expect(baseline.stats).toMatchObject({ attackPower: 1366, strength: 438, agility: 338, hit: 8 });
  expect(baseline.stats?.crit).toBeCloseTo(37.9);
  expect(itemStats(catalog.items.find((item) => item.id === 12640)!)).toContain("+28 crit rating");
  expect(itemStats(catalog.items.find((item) => item.id === 19103)!)).toContain("80–150 damage");
  const tiny = engine.expectation(edit(setup.defaults, "rotation.heroicStrikeBonus", 139), 500, 42);
  expect(compare(tiny, baseline).trend).toBe("within noise");
  const changed = engine.expectation({ ...setup.defaults, talents: "30303213002-050530045122100031" }, 500, 42);
  expect(compare(changed, baseline).trend).toBe("loss");
  expect(compare(baseline, changed).trend).toBe("gain");
});
