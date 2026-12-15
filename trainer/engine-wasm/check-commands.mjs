import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.env.TRAINER_TEST_ENGINE ?? process.env.TRAINER_WASM_DIR;
const moduleUrl = dir
  ? pathToFileURL(resolve(dir, "forever_trainer_engine.js"))
  : new URL("./pkg/forever_trainer_engine.js", import.meta.url);
const engine = await import(moduleUrl);
await engine.default({ module_or_path: await readFile(new URL("forever_trainer_engine_bg.wasm", moduleUrl)) });
assert.equal(engine.engine_abi(), 5);
const catalog = JSON.parse(engine.catalog());
const config = JSON.parse(engine.default_config("Human"));
config.consumables.ragePotion = "none";
config.consumables.dynamite = false;
config.consumables.sapper = false;
const items = JSON.parse(await readFile(new URL("../../data/items.json", import.meta.url), "utf8"));
const byId = new Map(items.map(item => [item.id, item]));
const expected = new Set([
  744, 8348, 11905, 13171, 13965, 14134, 14554, 15873, 20130, 21180, 23041,
  249470, 270226, 272438, 274759, 274760, 280071,
]);
const reactive = new Set([
  "equip_frostbite", "equip_immovable_object", "major_healthstone", "major_healing_potion",
  "whipper_root_tuber", "major_frenzy_potion", "greater_stoneshield_potion",
  "greater_fire_protection_potion", "thorium_grenade",
]);
const insignia = "greater_insignia_of_the_horde";
const gearUses = [];
for (const {id, slot, name} of catalog.items) {
  const slots = { finger: "finger1", trinket: "trinket1", weapon: "mainHand" };
  config.gear = [{ slot: slots[slot] ?? slot, id, enchant: 0 }];
  const raw = JSON.stringify(config);
  let commands;
  try {
    commands = JSON.parse(engine.commands(raw));
  } catch (error) {
    if (slot === "weapon" && error.message.includes("cannot go in the Main hand slot")) {
      config.gear[0].slot = "offHand";
      commands = JSON.parse(engine.commands(JSON.stringify(config)));
    } else throw error;
  }
  const itemCommands = commands.filter(c => c.kind === "item" || c.id.startsWith("use_"));
  const available = new Set(reactive);
  if (id === 274444) available.add(insignia);
  assert.deepEqual(new Set(itemCommands.filter(c => !c.id.startsWith("use_")).map(c => c.id)), available, name);
  if (id === 274444) {
    const s = new engine.Session(JSON.stringify(config), 1, "manual");
    try {
      assert.equal(itemCommands.find(c => c.id === insignia).cooldown, 300);
      s.start();
      assert.equal(JSON.parse(s.press(insignia)).outcome, "cast");
      assert.equal(JSON.parse(s.snapshot()).commands[insignia].cooldown.remaining, 300);
      assert.equal(JSON.parse(s.press(insignia)).reason, "cooldown");
    } finally {
      s.free();
    }
  }
  const uses = itemCommands.filter(c => !available.has(c.id));
  assert.equal(uses.length, expected.delete(id) ? 1 : 0, `${name} (${id})`);
  for (const c of uses) {
    const item = byId.get(id);
    const cooldown = item.effects.find(e => e.onUse)?.onUse.cooldownMs / 1000;
    assert.ok(cooldown > 0, name);
    assert.equal(name, item.name);
    assert.equal(c.kind, "item", name);
    assert.equal(c.name, name);
    assert.equal(c.cooldown, cooldown, name);
    if (id === 11905) {
      assert.equal(c.minRange, 8, name);
      assert.equal(c.maxRange, 30, name);
      const close = new engine.Session(JSON.stringify(config), 1, "manual");
      try {
        close.start();
        assert.equal(JSON.parse(close.snapshot()).distance, 4.5, name);
        assert.equal(JSON.parse(close.press(c.id)).reason, "out_of_range", name);
      } finally {
        close.free();
      }
    }
    const s = new engine.Session(JSON.stringify(config), 1, "manual");
    try {
      if (id === 11905) {
        assert.equal(JSON.parse(s.snapshot()).phase, "prepull", name);
        assert.equal(JSON.parse(s.snapshot()).distance, 15, name);
      } else s.start();
      assert.ok(c.spellNames.includes(name));
      assert.equal(JSON.parse(s.press(c.id)).outcome, "cast", name);
      assert.equal(JSON.parse(s.snapshot()).commands[c.id].cooldown.remaining, cooldown, name);
      const repeat = JSON.parse(s.press(c.id));
      assert.equal(repeat.outcome, "denied", name);
      assert.equal(repeat.reason, "cooldown", name);
      s.advance(10);
      assert.equal(JSON.parse(s.snapshot()).commands[c.id].cooldown.remaining, cooldown - 10, name);
      assert.equal(JSON.parse(s.finish()).tally.uses.find(u => u.name === name).count, 1);
      gearUses.push(name);
    } finally {
      s.free();
    }
  }
}
assert.deepEqual([...expected], [], "Supported on-use items missing from the catalog");
console.log(gearUses.length, "on-use items", gearUses.join(", "));
for (const race of catalog.races) {
  const defaults = engine.default_config(race);
  const commands = JSON.parse(engine.commands(defaults));
  console.log(race, commands.filter(c => c.id.startsWith("use_")).map(c => c.id + "=" + c.name).join(", "));
}
if (process.argv[2]) {
  const profile = JSON.parse(await readFile(process.argv[2], "utf8"));
  const cfg = JSON.parse(engine.default_config(profile.character.race));
  cfg.gear = profile.gear.trainer.filter(row => row.id > 0).map(({slot, id, enchant}) => ({slot, id, enchant}));
  cfg.talents = profile.talents.trainer.string;
  if (profile.ragePotion) cfg.consumables.ragePotion = profile.ragePotion;
  cfg.encounter.variation = 0;
  if (profile.itemCounts?.[cfg.consumables.dynamiteName] === 0) cfg.consumables.dynamite = false;
  if (profile.itemCounts?.["Goblin Sapper Charge"] === 0) cfg.consumables.sapper = false;
  const raw = JSON.stringify(cfg);
  const s = new engine.Session(raw, 1, "autopilot");
  try {
    assert.equal(JSON.parse(s.snapshot()).phase, "prepull");
    s.advance(cfg.encounter.duration + 20);
    assert.equal(JSON.parse(s.snapshot()).finished, true);
    const report = JSON.parse(s.finish());
    assert.ok(report.tally.damage > 0);
    const expected = JSON.parse(engine.expectation(raw, 1, 1));
    assert.deepEqual(expected.config, report.config);
    assert.equal(expected.dps.mean, report.tally.dps);
    const commands = JSON.parse(engine.commands(raw));
    assert.equal(commands.some(c => c.id === insignia), cfg.gear.some(g => g.id === 274444));
    const actions = commands.filter(c => c.id.startsWith("use_") || c.id === insignia);
    console.log("Profile", report.tally.dps, "DPS", actions.map(c => c.id + "=" + c.name).join(", "));
    for (const warning of report.warnings) console.log("Model warning", warning);
  } finally {
    s.free();
  }
}
