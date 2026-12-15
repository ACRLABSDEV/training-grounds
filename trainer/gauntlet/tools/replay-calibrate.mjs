import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gearScenario, loadReplay, prepareReplay, simulate, variants, weaponEvidence } from "./replay-engine.mjs";
import { clockIntervals, countBy, distribution, round } from "./replay-observations.mjs";

function whiteTable(swings) {
  const n = swings.length;
  const crit = swings.filter(s => s.crit || s.outcome === "crit").length;
  const fraction = crit / n;
  const z = 1.96;
  const center = fraction + z ** 2 / (2 * n);
  const radius = z * Math.sqrt(fraction * (1 - fraction) / n + z ** 2 / (4 * n ** 2));
  return {
    n, crit, fraction, wilson95: [center - radius, center + radius].map(x => x / (1 + z ** 2 / n)),
    outcomes: countBy(swings, s => s.outcome ?? s.missType?.toLowerCase() ?? (s.crit ? "crit" : s.glancing ? "glance" : "hit")),
  };
}

function rerolls(engine, config, pulls) {
  const intervals = [], swings = [], casts = [];
  for (const source of pulls) {
    const setup = prepareReplay(engine, config, source);
    for (let seed = 11; seed <= 42; seed++) {
      const { events } = simulate(engine, setup, seed, source.recorded.lastAttackSeconds, false);
      const { intervals: measured } = clockIntervals(events, false);
      intervals.push(...measured.filter(r => !r.reason));
      swings.push(...events.filter(e => e.kind === "damage" && ["mh_white", "oh_white"].includes(e.source)));
      casts.push(...events.filter(e => e.kind === "cast"));
    }
  }
  return {
    white: whiteTable(swings), casts: countBy(casts, e => e.command),
    periods: Object.fromEntries(Object.entries(Object.groupBy(intervals, key))
      .map(([k, group]) => [k, distribution(group.map(e => e.seconds))])),
  };
}

function executeProbe(engine, config) {
  const cases = {};
  for (let seed = 1; seed <= 100; seed++) {
    const session = new engine.Session(JSON.stringify(config), seed, "autopilot");
    try {
      session.start();
      const damage = JSON.parse(session.advance(config.encounter.duration + config.encounter.variation))
        .filter(e => e.kind === "damage");
      for (const group of Object.values(Object.groupBy(damage, r => r.t))) {
        const eligible = group.filter(r => ["execute", "mh_white", "bloodthirst", "heroic_strike", "overpower", "hamstring", "whirlwind_mh"].includes(r.source));
        if (eligible.length !== 1) continue;
        const hit = eligible[0];
        const k = (hit.source === "execute" ? "execute" : "other") + " " + hit.outcome;
        const counts = cases[k] ??= { attempts: 0, windfury: 0 };
        counts.attempts++;
        if (group.some(e => e.source === "windfury")) counts.windfury++;
      }
    } finally {
      session.free();
    }
  }
  return cases;
}

function batchEstimate(engine, config, iterations, seed) {
  const { dps, perFight, stats } = JSON.parse(engine.expectation(JSON.stringify(config), iterations, seed));
  return {
    iterations, seed, dps, stderr: dps.sd / Math.sqrt(iterations), haste: stats.haste, uses: perFight.uses,
    ragePerFight: perFight.rageGained, heroicStrikes: perFight.sources.find(s => s.source === "heroic_strike")?.count ?? 0,
  };
}

function key(r) {
  return r.hand + " " + r.state;
}

function reading(seconds, model, equipped, suppressed, ms) {
  const close = name => Math.abs(seconds - model[name]) * 1000 <= ms + 1e-5;
  const a = close(equipped), b = close(suppressed);
  return a && !b ? "modeled" : b && !a ? "suppressed" : a ? "both" : "neither";
}

function endpointEvidence(row, swings) {
  const ends = [row.startRow, row.endRow].map(n => swings.find(s => s.row === n));
  const explicit = s => s.via === "flag" || s.via === "Heroic Strike";
  const corroborated = s => explicit(s) || s.corroborated;
  if (ends.every(explicit)) return "explicit";
  if (ends.every(corroborated)) return "corroborated";
  return "one rage reading";
}

function describeCalibration(summary) {
  const { timing, recorded, pairedComparison: pair, scenarios, provenance } = summary;
  const seconds = n => n == null ? "—" : n.toFixed(3);
  const modelRows = Object.entries(timing).filter(([, row]) => row.cluster?.n);
  const current = scenarios.profile.gear.filter(g => g.enchant === 2543).map(g => g.slot);
  const confirmed = recorded.ownerConfirmedPulls === 5 && recorded.pulls.length === 5
    ? "all five December 13 Fury pulls" : recorded.ownerConfirmedPulls + " of the recorded pulls";
  const weapons = recorded.pulls.length === 5 && recorded.pulls.every(p => weaponEvidence(p.sha256));
  const saved = current.length === 1 ? "one 1% haste enchant on the " + current[0] + " only"
    : current.length ? "a 1% haste enchant on both the helm and legs" : "no 1% haste enchants";
  const helm = scenarios.profile.gear.find(g => g.slot === "head");
  const report = [
    "# Swing timing from the five pulls",
    "",
    "The owner confirmed that both 1% haste enchants were equipped for " + confirmed +
      ", one on the helm and one on the legs. " +
      (weapons ? "The owner also confirmed Persuader and Frostbite for all five. " : "") +
      "The remaining gear and raid buffs are unknown. The saved profile from " + provenance.capturedAt +
      " has " + saved + "." + (helm?.enchant === 0 ? " The helm is unenchanted." : ""),
    "",
    "## What changed with two haste enchants",
    "",
    "The last three times in each row come from rerunning the trainer with the same items. Paired uses both enchant effects. Suppressed zeros their effects in a copy. All times are seconds.",
    "",
    "| Hand and haste | Recorded median | Count | Saved | Paired | Suppressed |",
    "|---|---:|---:|---:|---:|---:|",
    ...modelRows.map(([name, m]) => "| " + name + " | " + seconds(m.cluster.median) + " | " +
      m.cluster.n + " | " + seconds(m.model.profile) + " | " + seconds(m.model.paired) + " | " +
      seconds(m.model["no-rapidity"]) + " |"),
    "",
    "The recorded medians exclude intervals over 100 ms from every model. The counts below include those intervals. Hands come from miss flags, Heroic Strike or rage steps. An unknown hand between swings or a change in haste disqualifies the interval.",
    "",
    "| Tolerance | Suppressed only | Paired only | Both | Neither |",
    "|---:|---:|---:|---:|---:|",
    ...Object.entries(pair.byTolerance.all).map(([ms, counts]) => "| ±" + ms + " ms | " +
      [counts.suppressed, counts.modeled, counts.both, counts.neither].map(n => n ?? 0).join(" | ") + " |"),
    "",
    "At ±20 ms the following intervals favor the paired model. Adjacent intervals share endpoints, so the counts cannot be treated as independent trials.",
    "",
    ...pair.contrary.map(r => "- Pull " + r.pull + ", rows " + r.startRow + "–" + r.endRow +
      " · " + key(r) + " · " + seconds(r.seconds) + " s · " + r.endpointEvidence + " hand readings"),
    "",
    "The timing difference does not identify its cause. The paired equipment needs an uninterrupted stationary swing test with all active haste modifiers recorded. No gear or combat rule has been changed.",
    "",
    "## Optimizer sensitivity",
    "",
    "Each row is an adaptive simulation of " + summary.batchConfig.encounter.duration + " s over 20,000 fights, starting at seed 1. The uncertainty shown is one standard error. The earlier plan differs from the saved profile in several slots.",
    "",
    "| Scenario | DPS | Standard error | Rage per fight | Heroic Strikes |",
    "|---|---:|---:|---:|---:|",
    ...Object.entries(scenarios).map(([id, { batch: b }]) => "| " + id + " | " + b.dps.mean.toFixed(2) +
      " | " + b.stderr.toFixed(2) + " | " + b.ragePerFight.toFixed(1) + " | " + b.heroicStrikes.toFixed(2) + " |"),
    "",
    "Paired minus suppressed is " + pair.deltaDps.toFixed(2) +
      " simulated DPS with the same items. This measures sensitivity to a model assumption. It cannot measure a player mistake.",
    "",
    "The full readings, excluded intervals and source rows are in [observations.json](observations.json). The configuration, seeds, profile and engine hashes are in [calibration.json](calibration.json).",
    "",
  ];
  return report.join("\n");
}

function evidence(intervals, scenarios) {
  const timing = {};
  for (const [k, group] of Object.entries(Object.groupBy(intervals.filter(r => !r.reason), key))) {
    const model = Object.fromEntries(Object.entries(scenarios).map(([id, s]) => [id, s.replay.periods[k]?.median ?? null]));
    if (Object.values(model).some(n => n === null)) {
      timing[k] = { recorded: distribution(group.map(r => r.seconds)), model, verdict: "no comparison" };
      continue;
    }
    for (const r of group) {
      const distance = id => Math.abs(r.seconds - model[id]);
      r.fits = Object.keys(model).filter(id => distance(id) <= 0.0200001);
      r.outside = Math.min(...Object.keys(model).map(distance)) > 0.1;
      r.pair = reading(r.seconds, model, "paired", "no-rapidity", 20);
      r.current = reading(r.seconds, model, "profile", "no-rapidity", 20);
    }
    const readings = countBy(group, r => r.pair);
    const profileReadings = countBy(group, r => r.current);
    const threshold = counts => (counts.suppressed ?? 0) >= 10 && (counts.modeled ?? 0) === 0;
    timing[k] = {
      model, allStable: distribution(group.map(r => r.seconds)),
      cluster: distribution(group.filter(r => !r.outside).map(r => r.seconds)),
      fits: Object.fromEntries(Object.keys(model).map(id => [id, group.filter(r => r.fits.includes(id)).length])),
      readings, byPull: Object.fromEntries(Object.entries(Object.groupBy(group, r => r.pull))
        .map(([n, rows]) => [n, countBy(rows, r => r.pair)])),
      profileReadings,
      slowerThanPaired: threshold(readings), slowerThanProfile: threshold(profileReadings),
      pairedToleranceMs: Object.fromEntries([10, 15, 20, 25, 30].map(ms =>
        [ms, countBy(group, r => reading(r.seconds, model, "paired", "no-rapidity", ms))])),
    };
  }
  return timing;
}

const [trainer, output] = process.argv.slice(2);
if (!trainer || !output) throw Error("Usage: node replay-calibrate.mjs TRAINER OUTPUT");
const { engine, config, plan, pulls, provenance } = await loadReplay(resolve(trainer));
const batch = structuredClone(config);
batch.session.startingDistance = null;
batch.session.autoPrepull = true;
batch.rotation.startingRage = 0;
batch.rotation.prepull = true;
batch.encounter.variation = 0;
const game = pulls.map(p => ({ number: p.number, ownerConfirmation: p.owner, weaponConfirmation: p.weapons, ...p.recorded, ...clockIntervals(p.rows, true) }));
const rows = pulls.flatMap(p => p.rows);
const ownerConfirmedPulls = game.filter(p => p.ownerConfirmation).length;
const confirmation = ownerConfirmedPulls === 5 && game.length === 5
  ? "The owner confirmed both enchants on the five historical pulls."
  : "Owner evidence applies only to the individual recordings marked confirmed.";
const scenarios = {};
for (const id of Object.keys(variants)) {
  const scoped = gearScenario(batch, id, plan);
  const estimate = batchEstimate(engine, scoped, 20000, 1);
  const replay = rerolls(engine, gearScenario(config, id, plan), pulls);
  scenarios[id] = { gear: scoped.gear, batch: estimate, replay };
  console.log(id, "batch", round(estimate.dps.mean), "SE", round(estimate.stderr), "white crit", round(replay.white.fraction * 100), "%");
}
const intervals = game.flatMap(p => p.intervals.map(r => Object.assign(r, {
  pull: p.number, endpointEvidence: endpointEvidence(r, p.swings),
})));
const timing = evidence(intervals, scenarios);
const stable = intervals.filter(r => !r.reason && r.pair);
const contrary = stable.filter(r => r.pair === "modeled");
const tallies = countBy(stable, r => r.pair);
const byEvidence = {
  all: stable,
  corroboratedOrExplicit: stable.filter(r => r.endpointEvidence !== "one rage reading"),
  explicit: stable.filter(r => r.endpointEvidence === "explicit"),
};
const byTolerance = Object.fromEntries(Object.entries(byEvidence).map(([name, rows]) =>
  [name, Object.fromEntries([10, 15, 20, 25, 30].map(ms => [ms, countBy(rows, r =>
    reading(r.seconds, timing[key(r)].model, "paired", "no-rapidity", ms))]))]));
const nativeControls = {
  profile: batch, withoutFlask: { ...batch, gear: batch.gear.filter(g => g.slot !== "trinket2") },
  plan: gearScenario(batch, "plan", plan),
};
const nativeComparison = Object.fromEntries(Object.entries(nativeControls)
  .map(([name, scoped]) => [name, batchEstimate(engine, scoped, 5000, 42)]));
const changedBuffs = structuredClone(config);
changedBuffs.buffs.leaderOfThePack = false;
changedBuffs.buffs.graceOfAir = 0;
const white = whiteTable(rows.filter(r => r.event === "SWING_DAMAGE" || r.event === "SWING_MISSED"));
const execute = {
  recordedAttempts: rows.filter(r => r.spell === "Execute" && r.event.startsWith("SPELL_CAST")).length,
  probe: executeProbe(engine, batch),
};
const summary = {
  provenance,
  method: {
    batch: "Adaptive batch simulator. Compare enchant changes only within the same gear set. The profile and earlier plan differ in several slots. Same starting seed, divergent rolls after a timing change.",
    replay: "All five pulls, seeds 11 through 42 each. Cast-success proxies in continuous melee through the last recorded action, no prepull, zero rage. No prices or player skill inferred.",
    hands: "Miss flags and Heroic Strike identify hands. Damage rows use immediate rage or delayed talent credit, without matching any clock. Disagreements and insufficient readings remain unlabeled.",
    endpointEvidence: "Explicit requires a miss flag or Heroic Strike at both ends. Corroborated also accepts two agreeing rage readings at the same endpoint. Counts at all tolerances preserve conflicting observations.",
    periods: "Consecutive known hands, no unlabelled swing between. No Flurry or Berserking change after the 60 or 10 ms application allowance and before the final 5 ms. WASM clocks use exact aura events.",
    comparison: "Each stable reading within 20 ms of exactly one model in a pair votes for that model. Compare two active Arcanums and the saved profile separately with their effects suppressed on the same items. Cluster excludes readings over 100 ms from every scenario for descriptive medians only. Counts retain all stable readings.",
    threshold: "At least ten for slower timing and none for the modeled effect. Tests cadence only. " + confirmation + " Suppressing their effects is a simulation control. The logs do not isolate a mechanic or confirm the remaining gear.",
    white: "White crit share includes misses and glances. Wilson intervals are descriptive. No inference of raid buffs or independence within a pull.",
    execute: "100 autopilot fights, seeds 1 through 100. Compare Windfury at the same instant as one isolated main-hand attack. The bar contains no Execute test.",
  },
  batchConfig: batch, recorded: {
    white, hands: countBy(game.flatMap(p => p.swings), s => s.via),
    intervalCounts: countBy(intervals, r => r.reason ?? "stable"),
    loggedEquipmentRows: rows.filter(r => Object.keys(r).some(k => /item|equipment|enchant/i.test(k))).length,
    ownerConfirmedPulls,
    pulls: game.map(({ number, source, sha256, events, lastAttackSeconds, ownerConfirmation, weaponConfirmation }) =>
      ({ number, source, sha256, events, lastAttackSeconds, ownerConfirmation, weaponConfirmation })),
  },
  pairedComparison: {
    votes: tallies, contrary, byTolerance,
    byPull: Object.fromEntries(Object.entries(Object.groupBy(stable, r => r.pull)).map(([p, group]) =>
      [p, countBy(group, r => r.pair)])),
    meetsTenWithoutContrary: (tallies.suppressed ?? 0) >= 10 && contrary.length === 0,
    deltaDps: scenarios.paired.batch.dps.mean - scenarios["no-rapidity"].batch.dps.mean,
  },
  timing, scenarios, execute, nativeComparison,
  buffSensitivity: { changed: { leaderOfThePack: false, graceOfAir: 0 }, white: rerolls(engine, changedBuffs, pulls).white },
};
console.log("recorded crit", round(white.fraction * 100), "% | two buffs off", round(summary.buffSensitivity.white.fraction * 100), "%");
console.log("WASM", provenance.wasmSha256, "native controls", Object.entries(nativeComparison).map(([k,v]) => [k, round(v.dps.mean)]));
console.log("paired votes", tallies, "delta DPS", round(summary.pairedComparison.deltaDps));
for (const [k, m] of Object.entries(timing)) console.log(k, m.cluster, m.readings);
console.log("Execute", execute);
await mkdir(output, { recursive: true });
await writeFile(resolve(output, "calibration.json"), JSON.stringify(summary, null, 2) + "\n");
await writeFile(resolve(output, "observations.json"), JSON.stringify(game, null, 2) + "\n");
await writeFile(resolve(output, "calibration.md"), describeCalibration(summary));
