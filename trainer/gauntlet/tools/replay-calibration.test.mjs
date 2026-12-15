import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ownerEvidence } from "./replay-engine.mjs";

const [output, native] = process.argv.slice(2);
if (!output) throw Error("Usage: node replay-calibration.test.mjs OUTPUT [NATIVE_FURY_RESULTS]");
const read = name => readFileSync(resolve(output, name), "utf8");
const game = JSON.parse(read("observations.json"));
const results = JSON.parse(read("calibration.json"));
const { recorded, pairedComparison: pair, timing, scenarios, execute, nativeComparison } = results;
assert.equal(game.length, 5);
assert.equal(recorded.ownerConfirmedPulls, 5);
assert.equal(recorded.loggedEquipmentRows, 0);
assert.equal(recorded.pulls.reduce((n, p) => n + p.events, 0), 2188);
for (const p of game) {
  assert.deepEqual(p.ownerConfirmation, ownerEvidence(p.sha256));
  assert.equal(p.ownerConfirmation.statement, "Both equipped");
  assert.deepEqual(recorded.pulls[p.number - 1].ownerConfirmation, p.ownerConfirmation);
}
assert.deepEqual(recorded.intervalCounts, { stable: 127, "haste change": 45, "unknown hand between": 16 });
assert.deepEqual(pair.votes, { suppressed: 92, modeled: 2, neither: 33 });
assert.equal(pair.meetsTenWithoutContrary, false);
assert.deepEqual(pair.contrary.map(r => [r.pull, r.startRow, r.endRow, r.seconds, r.endpointEvidence]), [
  [3, 22, 39, 2.035, "corroborated"],
  [4, 750, 767, 2.054, "corroborated"],
]);
for (const r of pair.contrary) {
  assert.equal(r.hand, "off");
  assert.equal(r.state, "Flurry");
  assert.equal(r.reason, null);
  assert.match(read("calibration.md"), new RegExp("Pull " + r.pull + ", rows " + r.startRow + "–" + r.endRow));
}
assert.deepEqual(pair.byTolerance.explicit[20], { suppressed: 12, neither: 9 });
assert.deepEqual(pair.byTolerance.corroboratedOrExplicit[20], { suppressed: 54, modeled: 2, neither: 21 });
for (const tolerance of Object.values(pair.byTolerance.all)) assert.ok(tolerance.modeled > 0);
assert.deepEqual(timing["main base"].cluster, { n: 13, median: 2.806, min: 2.793, max: 2.816 });
assert.deepEqual(timing["off base"].cluster, { n: 11, median: 2.698, min: 2.687, max: 2.711 });
for (const state of ["main base", "off base", "main Flurry"]) assert.equal(timing[state].slowerThanPaired, true);
assert.equal(timing["off Flurry"].slowerThanPaired, false);
for (const [state, tab] of Object.entries(timing)) {
  assert.ok(Math.abs(tab.model.paired * 1.01 * 1.01 - tab.model["no-rapidity"]) < 0.000002, state);
}
assert.equal(recorded.white.crit, 42);
assert.equal(recorded.white.n, 179);
assert.equal(execute.recordedAttempts, 0);
assert.equal(execute.probe["other dodge"].windfury, 0);
assert.equal(execute.probe["other miss"].windfury, 0);
assert.ok(execute.probe["execute dodge"].windfury > 0);
assert.deepEqual(scenarios["plan-head-only"].batch, scenarios["plan-legs-only"].batch);
assert.ok(pair.deltaDps > 0);
for (const s of Object.values(scenarios)) {
  assert.equal(s.batch.iterations, 20000);
  assert.equal(s.batch.seed, 1);
}
if (native) {
  assert.equal(results.provenance.capturedAt, "2026-12-14 18:47:38");
  const runs = {
    profile: resolve(native, "sim-check.txt"),
    plan: resolve(native, "planned-sim.txt"),
    withoutFlask: resolve(output, "native-without-flask.txt"),
  };
  for (const [name, path] of Object.entries(runs)) {
    const { seed, iterations, dps } = nativeComparison[name];
    assert.equal(iterations, 5000);
    assert.equal(seed, 42);
    const line = readFileSync(path, "utf8").match(/^DPS (\d+\.\d+).*5000 iterations, 180s fights/m);
    assert.ok(line, path);
    assert.equal(dps.mean.toFixed(2), line[1], name);
  }
  assert.deepEqual(nativeComparison.profile.dps, nativeComparison.withoutFlask.dps);
  const lines = read("native-rapidity.txt").trim().split("\n").slice(1);
  const names = ["profile", "paired", "no-rapidity", "plan", "plan-head-only", "plan-legs-only", "plan-no-rapidity"];
  assert.equal(lines.length, names.length);
  for (const [i, line] of lines.entries()) {
    const [mean, confidence, spec] = line.trim().split(/\s+/);
    const { batch, gear } = scenarios[names[i]];
    const expected = structuredClone(scenarios.profile.gear);
    if (spec !== "(base)") {
      for (const part of spec.split(",")) {
        const [slot, entry] = part.split("=");
        const [id, enchant] = entry.split(":").map(Number);
        Object.assign(expected.find(g => g.slot === slot), { id, enchant });
      }
    }
    assert.deepEqual(gear, expected, names[i]);
    assert.equal(batch.dps.mean.toFixed(2), mean, names[i]);
    assert.ok(Math.abs(batch.stderr * 1.96 - Number(confidence)) < 0.006, names[i]);
  }
}
console.log("Five confirmed pulls, paired timing, contrary evidence and batch sensitivity verified.", native ? "Ten native controls matched." : "");
