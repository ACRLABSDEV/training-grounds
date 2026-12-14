import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import init, * as engine from "./pkg/forever_trainer_engine.js";

await init({ module_or_path: await readFile(new URL("./pkg/forever_trainer_engine_bg.wasm", import.meta.url)) });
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
  const uses = commands.filter(c => c.kind === "item" || c.id.startsWith("use_"));
  assert.equal(uses.length, expected.delete(id) ? 1 : 0, `${name} (${id})`);
  for (const c of uses) {
    const item = byId.get(id);
    const cooldown = item.effects.find(e => e.onUse)?.onUse.cooldownMs / 1000;
    assert.ok(cooldown > 0, name);
    assert.equal(name, item.name);
    assert.equal(c.kind, "item", name);
    assert.equal(c.name, name);
    assert.equal(c.cooldown, cooldown, name);
    const s = new engine.Session(JSON.stringify(config), 1, "manual");
    try {
      s.start();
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
  const raw = JSON.stringify(cfg);
  const s = new engine.Session(raw, 1, "autopilot");
  try {
    s.start();
    s.advance(cfg.encounter.duration + cfg.encounter.variation);
    const report = JSON.parse(s.finish());
    assert.ok(report.tally.damage > 0);
    console.log("Profile", report.tally.dps, "DPS", report.warnings.length, "warnings", JSON.parse(engine.commands(raw)).filter(c => c.id.startsWith("use_")).map(c => c.id + "=" + c.name).join(", "));
  } finally {
    s.free();
  }
}
