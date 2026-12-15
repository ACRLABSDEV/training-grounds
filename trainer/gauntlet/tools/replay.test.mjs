import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeRecording, clockIntervals, round } from "./replay-observations.mjs";
import { ownerEvidence, weaponEvidence } from "./replay-engine.mjs";

const [trainer, output] = process.argv.slice(2);
if (!trainer || !output) throw Error("Usage: node replay.test.mjs TRAINER OUTPUT");
const profileFile = process.env.GAUNTLET_PROFILE || resolve(process.env.GAUNTLET_DIST || trainer, "profile/profile.json");
const profileBytes = readFileSync(profileFile);
const profile = JSON.parse(profileBytes);
const configGear = profile.gear.trainer.filter(g => g.id).map(({ slot, id, enchant }) => ({ slot, id, enchant }));
const expected = [
  [187, 10110, 54, 23.503, 35.391, 99.437],
  [293, 16669, 102, 47.105, 51.202, 86.202],
  [423, 24501, 181, 62.559, 68.756, 105.09],
  [899, 53156, 363, 155.73, 154.747, 160.23],
  [386, 30651, 120, 43.429, 54.342, 185.754],
];
const parse = data => data.trimEnd().split("\n").map(JSON.parse);

function replay(number, seed, variant) {
  const dir = resolve(output, variant ?? "profile");
  const inputs = [resolve(trainer, "gauntlet/tools/replay.mjs"), trainer, String(number), dir, String(seed)];
  if (variant) inputs.push(variant);
  execFileSync(process.execPath, inputs, { stdio: "inherit" });
  const read = name => readFileSync(resolve(dir, "pull_" + number + "_" + name), "utf8");
  const a = JSON.parse(read("analysis.json")), notes = JSON.parse(read("replay_notes.json"));
  const raw = readFileSync(resolve(trainer, "gauntlet/bar/combat/pull_" + number + ".jsonl"), "utf8");
  assert.equal(read("recorded.jsonl"), raw);
  const game = parse(raw), result = parse(read("replay.jsonl")), projected = parse(read("trainer.jsonl"));
  const [count, damage, failures, cutoff, lastDamage, duration] = expected[number - 1];
  assert.deepEqual([game.length, a.recorded.damage, a.recorded.failedCastRows, a.recorded.lastAttackSeconds,
    a.recorded.lastDamageSeconds, a.recorded.encounterSeconds], [count, damage, failures, cutoff, lastDamage, duration]);
  assert.equal(a.recorded.dps, damage / duration);
  assert.equal(a.recorded.missingAmounts, 0);
  assert.deepEqual(a.ownerConfirmation, ownerEvidence(a.recorded.sha256));
  assert.equal(a.ownerConfirmation.date, "2026-12-13");
  assert.equal(a.ownerConfirmation.statement, "Both equipped");
  assert.deepEqual([a.ownerConfirmation.head, a.ownerConfirmation.legs], [2543, 2543]);
  assert.match(read("replay.md"), /owner confirmed both 1% haste enchants/);
  assert.deepEqual(a.weaponConfirmation, weaponEvidence(a.recorded.sha256));
  assert.deepEqual(a.weaponConfirmation.weapons, ["Persuader", "Frostbite"]);
  assert.equal(a.weaponConfirmation.statement, "Yes, on all five");
  assert.match(read("replay.md"), /confirmed Persuader and Frostbite/);
  assert.equal(a.variant, variant ?? "profile");
  assert.equal(a.replay, true);
  assert.equal(a.seed, seed);
  assert.equal(a.provenance.capturedAt, profile.capturedAt);
  assert.deepEqual(a.savedRapiditySlots, configGear.filter(g => g.enchant === 2543).map(g => g.slot));
  assert.equal(a.config.encounter.duration, duration);
  if (a.provenance.abi >= 5) assert.equal(a.simulated.startingDistance, 4.5);
  assert.equal(a.config.consumables.ragePotion, profile.ragePotion);
  if (profile.itemCounts?.[a.config.consumables.dynamiteName] === 0) assert.equal(a.config.consumables.dynamite, false);
  assert.equal(a.seconds, cutoff);
  assert.equal(a.tally.seconds, cutoff);
  assert.equal(a.tally.includesUnobservedTail, false);
  assert.equal(a.expectation, undefined);
  assert.ok(result.every(e => e.simulated && e.t <= cutoff + 1e-8));
  assert.ok(projected.every(e => e.simulated && e.t <= cutoff + 1e-8 && !e.afterCutoff));
  assert.equal(result.at(-1).phase, "end");
  assert.equal(round(result.at(-1).t), cutoff);
  assert.ok(Math.abs(result.filter(e => e.kind === "damage").reduce((sum, e) => sum + e.amount, 0) - a.tally.damage) < 1e-6);
  assert.ok(a.findings.every(f => f.id === "replay" && f.dpsGap === null && f.severity === "info"));
  if (a.provenance.abi >= 5) assert.equal(a.findings.length, 1);
  assert.deepEqual(notes.casts.map(c => [c.recordedAt, c.spell]), game.filter(r => r.event === "SPELL_CAST_SUCCESS").map(r => [r.t, r.spell]));
  assert.equal(notes.presses + notes.unsupported.length, notes.casts.length);
  const queued = notes.casts.filter(c => c.outcome === "queued" && c.castAt == null);
  assert.equal((read("replay.md").match(/Queued · no separate cast matched/g) ?? []).length, queued.length);
  for (const c of notes.casts) {
    assert.equal(game[c.row - 1].event, "SPELL_CAST_SUCCESS");
    if (c.outcome === "unsupported") continue;
    assert.equal(c.timing, c.spell === "Heroic Strike" ? "assumed queue" : "cast time proxy");
    assert.ok(Math.abs(c.t - c.attemptedAt) < 1e-8);
    if (c.outcome === "denied") assert.equal(c.castAt, null);
  }
  assert.deepEqual(notes.actualSimulatedCasts.map(e => [round(e.t), e.command]),
    result.filter(e => e.kind === "cast").map(e => [round(e.t), e.command]));
  assert.deepEqual(notes.casts.filter(c => c.castAt != null).map(c => [c.castAt, c.id]).sort(),
    notes.actualSimulatedCasts.map(e => [round(e.t, 6), e.command]).sort());
  assert.equal(projected.filter(e => e.event === "SPELL_CAST_SUCCESS").length, notes.actualSimulatedCasts.length);
  if (number === 3) {
    const [o] = a.recorded.overpower;
    assert.deepEqual([o.precedingDodge.at, o.battle, o.cast, o.amount, o.berserker], [5.974, 8.378, 8.974, 680, 9.699]);
    assert.match(read("replay.md"), /Overpower for 680 at 8.974 s/);
  }
  if (number === 4) {
    assert.deepEqual(notes.unsupported.map(e => [e.spell, e.recordedAt]), [["Rapid Regeneration", 71.628]]);
    assert.equal(notes.unsupported[0].passive, true);
    assert.equal(notes.casts.find(c => c.row === 415).attemptedAt, undefined);
    assert.match(read("replay.md"), /0 unsupported active casts. The owner confirmed Rapid Regeneration is passive/);
    assert.match(read("replay.md"), /Rapid Regeneration \| — \| Passive · no input or simulated effect/);
    const gap = a.recorded.gaps.find(g => g.from === 58.525);
    assert.equal(gap.to, 83.678);
    assert.ok(gap.casts.some(c => c.spell === "Intercept" && c.t === 82.674));
    assert.deepEqual(projected.filter(r => r.event === "SPELL_CAST_SUCCESS" && r.spell === "Defensive Stance").map(r => r.t), [65.97, 139.668]);
    const { swings } = clockIntervals(game, true);
    assert.deepEqual(swings.filter(s => [8, 14, 20, 31].includes(s.row)).map(s => s.hand), ["main", "off", "main", "off"]);
  }
  return a;
}

let successes = 0;
assert.equal(ownerEvidence("0".repeat(64)), null);
assert.equal(weaponEvidence("0".repeat(64)), null);
for (let number = 1; number <= 5; number++) {
  const current = replay(number, 40 + number * 7);
  const bare = replay(number, 40 + number * 7, "no-rapidity");
  const paired = replay(number, 40 + number * 7, "paired");
  assert.deepEqual(current.config.gear, configGear);
  assert.deepEqual(paired.config.gear, configGear.map(g => ["head", "legs"].includes(g.slot) ? { ...g, enchant: 2543 } : g));
  assert.deepEqual(bare.config.gear, configGear.map(g => g.enchant === 2543 && ["head", "legs"].includes(g.slot) ? { ...g, enchant: 0 } : g));
  assert.deepEqual(current.recorded, bare.recorded);
  assert.deepEqual(current.recorded, paired.recorded);
  assert.deepEqual([round(paired.simulated.swing.main), round(paired.simulated.swing.off)], [2.745, 2.647]);
  assert.deepEqual(bare.simulated.swing, { main: 2.8, off: 2.7 });
  if (profile.capturedAt === "2026-12-14 18:47:38") {
    assert.deepEqual([round(current.simulated.swing.main, 2), round(current.simulated.swing.off, 2)], [2.77, 2.67]);
    assert.deepEqual(configGear.filter(g => g.enchant === 2543).map(g => g.slot), ["legs"]);
  }
  if (profile.capturedAt === "2026-12-14 20:04:23") {
    assert.deepEqual(configGear.filter(g => g.enchant === 2543).map(g => g.slot), ["head", "legs"]);
    assert.deepEqual(current.simulated.swing, paired.simulated.swing);
    assert.deepEqual(current.tally, paired.tally);
  }
  assert.notEqual(current.tally.damage, bare.tally.damage);
  successes += current.recorded.overpower.length;
}
assert.equal(successes, 5);
const incomplete = describeRecording({ seconds: 10, rows: [{ event: "SWING_DAMAGE", t: 1, amount: null }] });
assert.equal(incomplete.dps, null);
assert.equal(incomplete.missingAmounts, 1);
assert.deepEqual(readFileSync(profileFile), profileBytes);
console.log("All 5 recorded encounters and 15 bounded simulations passed. Profile bytes unchanged.");
