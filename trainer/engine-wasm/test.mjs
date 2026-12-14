import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import init, * as engine from "./pkg/forever_trainer_engine.js";

const binary = new URL("./pkg/forever_trainer_engine_bg.wasm", import.meta.url);
await init({ module_or_path: await readFile(binary) });

const defaults = JSON.parse(engine.default_config("Troll"));
assert.equal(defaults.talents, "30303213002-050530045122100231");
assert.equal(defaults.encounter.duration, 180);
assert.equal(defaults.session.queueWindowMs, 400);
assert.equal(defaults.session.repeatHeroicStrikeCancels, false);
assert.equal(defaults.session.stopCastingClearsQueue, true);
assert.equal(defaults.session.replaceQueuedAttack, false);
assert.equal(defaults.consumables.ragePotion, "mighty");
const fields = JSON.parse(engine.describe_config());
assert.deepEqual(fields.find(f => f.path === "consumables.ragePotion").choices.map(c => c.value),
  ["none", "great", "mighty"]);
const paths = ["buffs", "debuffs", "consumables", "rotation", "encounter", "session"]
  .flatMap(group => Object.keys(defaults[group]).map(k => group + "." + k));
assert.deepEqual(fields.map(f => f.path).sort(), paths.sort());
for (const field of fields.filter(f => f.type === "choice")) {
  const [group, key] = field.path.split(".");
  assert.ok(field.choices.some(c => c.value === (defaults[group][key] ?? "")), field.path);
}
const catalog = JSON.parse(engine.catalog());
assert.ok(catalog.races.includes("Troll"));
for (const { id, enchant } of defaults.gear) {
  assert.ok(catalog.items.some(item => item.id === id));
  if (enchant) assert.ok(catalog.enchants.some(e => e.id === enchant));
}
defaults.encounter.duration = 30;
defaults.encounter.variation = 0;
const config = JSON.stringify(defaults);
for (const enabled of [true, false]) {
  const legacy = JSON.parse(config);
  delete legacy.consumables.ragePotion;
  legacy.consumables.mightyRagePotion = enabled;
  const uses = JSON.parse(engine.expectation(JSON.stringify(legacy), 5, 42)).perFight.uses;
  assert.deepEqual(uses.filter(u => u.name.endsWith("Rage Potion")).map(u => u.name),
    enabled ? ["Mighty Rage Potion"] : []);
}
const unknownPotion = JSON.parse(config);
unknownPotion.consumables.ragePotion = "unknown";
assert.throws(() => engine.commands(JSON.stringify(unknownPotion)), /Invalid config/);
const commands = JSON.parse(engine.commands(config));
assert.ok(commands.some(c => c.spellNames.includes("Berserking")));
assert.equal(new Set(commands.map(c => c.id)).size, commands.length);
assert.throws(() => new engine.Session(config, 1, "wrong"), /mode/);
assert.throws(() => engine.commands("{"), /config/);
assert.throws(() => engine.expectation(config, 0, 1), /iterations/);
const session = new engine.Session(config, 42, "autopilot");
const phases = [];
let total = 0;
let report;
try {
  assert.throws(() => session.advance(-1), /nonnegative/);
  session.start();
  for (let frame = 1; frame <= 1800; frame++) {
    for (const event of JSON.parse(session.advance(1 / 60))) {
      if (event.kind === "damage") total += event.amount;
      if (event.kind === "phase") phases.push([event.phase, event.t]);
    }
    if (frame % 60 === 0) {
      const snap = JSON.parse(session.snapshot());
      assert.equal(snap.t, frame / 60);
      assert.equal(snap.finished, frame === 1800);
      assert.equal(snap.inExecute, frame >= 1440);
      assert.equal(snap.damage, total);
    }
  }
  report = JSON.parse(session.finish());
} finally {
  session.free();
}
assert.deepEqual(phases, [["start", 0], ["execute", 24], ["end", 30]]);
assert.ok(total > 0);
assert.equal(report.tally.damage, total);
assert.deepEqual(report.config, defaults);
const expectation = JSON.parse(engine.expectation(config, 500, 42));
const { mean, sd, p10, p50, p90 } = expectation.dps;
assert.ok(mean > 0 && sd > 0 && p10 < p50 && p50 < p90);
assert.equal(expectation.iterations, 500);
assert.equal(expectation.perFight.seconds, 30);
const findings = JSON.parse(engine.analyze(JSON.stringify(report), JSON.stringify(expectation)));
assert.ok(findings.some(f => f.id === "idle"));
const manual = new engine.Session(config, 42, "manual");
try {
  manual.start();
  assert.ok(commands.some(c => c.id === manual.advise()));
  assert.equal(JSON.parse(manual.press("bloodthirst")).outcome, "cast");
  manual.advance(1.3);
  assert.equal(JSON.parse(manual.press("whirlwind")).outcome, "queued");
  assert.ok(JSON.parse(manual.advance(0.25)).some(e => e.kind === "cast" && e.queued && e.t === 1.5));
  assert.equal(JSON.parse(manual.press("unknown")).reason, "not_modeled");
  assert.equal(JSON.parse(manual.finish()).deniedByReason.not_modeled, 1);
} finally {
  manual.free();
}
console.log(`Engine ${engine.engine_version()} | 30s | ${total.toFixed(1)} damage | ${report.tally.dps.toFixed(2)} DPS | 500 fights mean ${mean.toFixed(2)} | ${findings.length} findings`);
