import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadReplay } from "./replay-engine.mjs";

const [trainer, output] = process.argv.slice(2);
if (!trainer || !output) throw Error("Usage: node replay-approach.mjs TRAINER OUTPUT");
const { engine, config, provenance } = await loadReplay(resolve(trainer));
const iterations = 5000, seed = 42;
const base = structuredClone(config);
base.encounter.duration = 180;
base.encounter.variation = 0;
base.rotation.startingRage = 0;
base.rotation.prepull = true;
base.session.autoPrepull = true;
base.session.startingDistance = null;
base.consumables.ragePotion = "great";
base.consumables.dynamite = false;

function firstFight(input, distance) {
  const session = new engine.Session(input, seed, "autopilot");
  try {
    if (distance === null) session.start();
    const events = JSON.parse(session.advance(200));
    const report = JSON.parse(session.finish());
    const start = events.find(e => e.kind === "phase" && e.phase === "start");
    const firstSwing = events.find(e => e.kind === "damage" && ["mh_white", "oh_white", "heroic_strike"].includes(e.source));
    const casts = events.filter(e => e.kind === "cast" && e.elapsed < 5)
      .map(({ t, elapsed, command }) => ({ t, elapsed, command }));
    return {
      pullElapsed: start?.elapsed ?? null, firstSwing: firstSwing && { t: firstSwing.t, elapsed: firstSwing.elapsed },
      openingCasts: casts, prepCasts: report.timeline?.prepCasts, seconds: report.tally.seconds,
    };
  } finally {
    session.free();
  }
}

const runs = {};
for (const [name, distance] of [["stationary", null], ["contact", 4.5], ["approach", 15]]) {
  const scoped = structuredClone(base);
  scoped.session.startingDistance = distance;
  const input = JSON.stringify(scoped);
  const { dps, perFight } = JSON.parse(engine.expectation(input, iterations, seed));
  runs[name] = {
    startingDistance: distance, dps, margin95: 1.96 * dps.sd / Math.sqrt(iterations),
    perFight, firstFight: firstFight(input, distance),
  };
  console.log(name, "DPS", dps.mean, "±", runs[name].margin95, "opening", runs[name].firstFight);
}
const deltas = {
  approachMinusStationary: runs.approach.dps.mean - runs.stationary.dps.mean,
  approachMinusContact: runs.approach.dps.mean - runs.contact.dps.mean,
  contactMinusStationary: runs.contact.dps.mean - runs.stationary.dps.mean,
};
const proof = {
  provenance, iterations, seed, base, runs, deltas,
  scope: "December 14 saved Fury items. Only session.startingDistance differs. This is a scripted comparison, independent of the five historical pulls.",
  clocks: "All runs enable automatic preparation. The stationary estimator applies the batch prepull rules. A finite distance runs the live preparation and approach. Opening times come from a separate seed 42 trace. Damage is divided by the combat clock.",
  caution: "The stationary batch and scripted paths consume random numbers differently. Their difference combines engine path and opening behavior. Contact and approach use the same live script with different opening ranges.",
};
await mkdir(output, { recursive: true });
await writeFile(resolve(output, "approach.json"), JSON.stringify(proof, null, 2) + "\n");
console.log(deltas);
for (const run of Object.values(runs)) {
  assert.equal(run.firstFight.seconds, base.encounter.duration);
  assert.ok(Number.isFinite(run.dps.mean) && run.dps.mean > 0);
}
if (provenance.capturedAt === "2026-12-14 18:47:38") assert.equal(runs.stationary.dps.mean.toFixed(2), "774.65");
