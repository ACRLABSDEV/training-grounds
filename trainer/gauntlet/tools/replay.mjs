import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { gearScenario, loadReplay, prepareReplay, replayNotes, simulate } from "./replay-engine.mjs";
import { clockIntervals, round } from "./replay-observations.mjs";

const projectedEvents = new Set([
  "SWING_DAMAGE", "SWING_MISSED", "SPELL_DAMAGE", "SPELL_MISSED", "SPELL_PERIODIC_DAMAGE",
  "SPELL_CAST_SUCCESS", "SPELL_AURA_APPLIED", "SPELL_AURA_REMOVED",
]);

function projectGame(rows) {
  return rows.filter(r => projectedEvents.has(r.event)).map(r => {
    const out = { t: r.t, event: r.event, onSelf: Boolean(r.onSelf) };
    for (const key of ["spell", "amount", "crit", "glancing", "missType", "offHand", "auraType", "rage", "attackPower"]) {
      if (r[key] != null) out[key] = r[key];
    }
    return out;
  });
}

function projectTrainer(run, setup, cutoff) {
  const samples = new Map(run.report.timeline.samples.map(s => [s.t, s.rage]));
  const rows = [];
  for (const e of run.events) {
    const base = { t: round(e.t), onSelf: false, simulated: true, afterCutoff: e.t > cutoff };
    if (samples.has(e.t)) base.rage = round(samples.get(e.t), 1);
    if (e.kind === "damage") {
      const white = e.source === "mh_white" || e.source === "oh_white";
      const miss = ["miss", "dodge", "parry", "block"].includes(e.outcome);
      const row = { ...base, event: (white ? "SWING_" : "SPELL_") + (miss ? "MISSED" : "DAMAGE") };
      if (white) row.offHand = e.source === "oh_white";
      else row.spell = e.label.replace(/ \((main|off) hand\)$/, "").replace(/ hit$/, "").replace(/^Deep Wounds$/, "Deep Wound");
      if (miss) row.missType = e.outcome.toUpperCase();
      else Object.assign(row, { amount: Math.round(e.amount), crit: e.outcome === "crit", glancing: e.outcome === "glance" });
      rows.push(row);
    } else if (e.kind === "cast") {
      rows.push({ ...base, event: "SPELL_CAST_SUCCESS", spell: setup.names.get(e.command) ?? e.command });
    } else if (e.kind === "aura") {
      const event = { gain: "SPELL_AURA_APPLIED", fade: "SPELL_AURA_REMOVED", refresh: "SPELL_AURA_REFRESH" }[e.change];
      if (event) rows.push({ ...base, event, onSelf: e.on === "self", spell: e.name.replace(/^Deep Wounds$/, "Deep Wound") });
    }
  }
  return rows;
}

function describeReplay(analysis, notes) {
  const { pull, recorded: r, simulated: s, seed, variant } = analysis;
  const slots = analysis.config.gear.filter(g => g.enchant === 2543).map(g => g.slot);
  const enchantSlots = items => items.length ? items.join(" and ") : "neither slot";
  const basis = variant.startsWith("plan") ? "Earlier gear plan" : "Saved items";
  const evidence = analysis.ownerConfirmation
    ? "The owner confirmed both 1% haste enchants on the helm and legs for this December 13 pull. " +
      (analysis.weaponConfirmation ? "The owner also confirmed Persuader and Frostbite. " : "") +
      "The log has no item list. The remaining loadout and buffs are unverified."
    : "The log has no item list. The historical loadout and buffs are unverified.";
  const at = t => t == null ? "unknown" : t.toFixed(3) + " s";
  const passive = notes.unsupported.filter(e => e.passive).length;
  const queued = notes.casts.filter(c => c.outcome === "queued" && c.castAt == null).length;
  const result = c => c.passive ? "Passive · no input or simulated effect"
    : c.outcome === "unsupported" ? "Unsupported" : c.reason ? "Denied · " + c.reason.replaceAll("_", " ")
    : c.outcome === "queued" && c.castAt == null ? "Queued · no separate cast matched"
    : c.castAt == null ? "No simulated cast" : at(c.castAt);
  const gap = g => "- " + at(g.from) + " to " + at(g.to) + " · " +
    (g.casts.map(c => c.spell + " at " + at(c.t)).join(", ") || "no successful casts logged");
  const base = analysis.timing.intervals.filter(s => !s.reason && s.state === "base");
  const intervals = base.map(r => "| " + r.hand + " | " + r.startRow + "–" + r.endRow + " | " +
    at(r.seconds) + " | " + at(s.swing[r.hand]) + " |");
  const reactions = r.overpower.flatMap(o => {
    const dodge = o.precedingDodge;
    if (!dodge || o.amount == null) return [];
    const reaction = notes.casts.find(c => c.row === o.row);
    const timeline = [
      [dodge.at, dodge.spell + " dodged"], [o.battle, "Battle Stance"],
      [o.cast, "Overpower for " + o.amount], [o.berserker, "Berserker Stance"],
    ].filter(([t]) => t != null).sort(([a], [b]) => a - b);
    return ["- " + timeline.map(([t, action]) => action + " at " + at(t)).join(" → ") +
      ". The logged cast follows the dodge by " + at(o.elapsed) + " (rows " + dodge.row + ", " +
      o.row + ", " + o.damageRow + "). Simulated outcome · " + result(reaction) + "."];
  });
  return [
    "# Pull " + pull + " · recorded fight",
    "",
    "**" + (r.dps == null ? "Incomplete damage" : r.dps.toFixed(1) + " recorded DPS") + "** · " +
      r.damage + " outgoing damage over " + at(r.encounterSeconds) + ". " + r.definition,
    "",
    "Last successful cast at " + at(r.lastCastSeconds) + ", last swing at " + at(r.lastSwingSeconds) +
      ", last attack or cast attempt at " + at(r.lastAttackSeconds) + ". Last damage at " +
      at(r.lastDamageSeconds) + ". Last log row at " + at(r.lastEventSeconds) + ".",
    "",
    r.failedCastRows + " failed cast rows have no recorded reason. The file contains no key-down times or target health.",
    "",
    evidence,
    "",
    ...(reactions.length ? ["## Recorded Overpower responses", "", ...reactions, ""] : []),
    "## Gaps between recorded swings",
    "", r.gapDefinition, "", ...(r.gaps.length ? r.gaps.map(gap) : ["No gaps above that threshold."]),
    "",
    "## What the trainer rerolled",
    "",
    "The saved trainer set (" + analysis.provenance.capturedAt + ") has Arcanum of Rapidity on " +
      enchantSlots(analysis.savedRapiditySlots) + ". " + basis + " · effect modeled on " + enchantSlots(slots) + ". " +
      (variant === "paired" ? "This models both enchant effects on a copy of the saved items." :
        variant === "profile" ? "This uses the saved gear as captured." : "This is a sensitivity check on a copy of the gear."),
    "",
    "Seed " + seed + " · main and off hand " + at(s.swing.main) + " / " + at(s.swing.off) +
      " · " + s.casts + " simulated casts · " + notes.denied.length + " denied by the trainer · " +
      (notes.unsupported.length - passive) + " unsupported active casts." +
      (passive ? " The owner confirmed Rapid Regeneration is passive. The replay preserves the event and assigns no action or cost." : ""),
    "",
    "The replay stops at " + at(s.tally.seconds) + ". " + s.description + " " + notes.definition + " " + notes.attribution,
    ...(queued ? ["", "Queued inputs without a separate simulated cast · " + queued +
      ". Each cast is matched to the latest eligible input for that command. Repeated inputs can share a single queue."] : []),
    "",
    "Raid buffs, armor, movement and any deaths are unknown. The real log's attack power reads about 750 high. No corrections or player costs are applied.",
    "",
    "## Swing timing without Flurry or Berserking",
    "",
    "Hands come from miss flags, Heroic Strike or rage steps. Long gaps are retained. The trainer column shows its starting swing timer. The log cannot isolate the effect of an enchant.",
    "",
    ...(base.length ? ["| Inferred hand | Source rows | Time between attacks | Trainer |", "|---|---|---:|---:|", ...intervals]
      : ["No consecutive attacks could be matched to the same hand in this state."]),
    "",
    "## Recorded successes and simulated inputs",
    "",
    "| Source row | Recorded success | Spell | Simulated input | Simulated cast or status |",
    "|---:|---:|---|---:|---|",
    ...notes.casts.map(c => "| " + c.row + " | " + at(c.recordedAt) + " | " + c.spell +
      " | " + (c.t == null ? "—" : at(c.t)) + " | " + result(c) + " |"),
    "",
    "The recorded JSONL preserves every source row. The replay JSONL contains only simulated events. " +
      (analysis.tally.includesUnobservedTail
        ? "The trainer JSONL is a full-duration engine check. Rows after the cutoff are marked and excluded from this replay."
        : "The trainer JSONL projects the replay into the game’s event names."),
    "",
  ].join("\n");
}

const [root, number, output, seedText = "11", variant = "profile", flag] = process.argv.slice(2);
const pull = Number(number), seed = Number(seedText);
if (!root || !output || !Number.isInteger(pull) || pull < 1 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
    flag && flag !== "--full-diagnostic") {
  throw Error("Usage: node replay.mjs TRAINER PULL OUTPUT [SEED] [profile|paired|no-rapidity|plan|plan-no-rapidity|plan-head-only|plan-legs-only] [--full-diagnostic]");
}
const { engine, config, plan, pulls, provenance } = await loadReplay(resolve(root));
const source = pulls[pull - 1];
if (!source) throw Error("No such pull in combat/index.json");
const { recorded } = source;
const cutoff = recorded.lastAttackSeconds;
if (!cutoff) throw Error("No recorded attack window to replay");
const setup = prepareReplay(engine, gearScenario(config, variant, plan), source);
const run = simulate(engine, setup, seed, cutoff);
const notes = replayNotes(run, setup);
const full = flag === "--full-diagnostic" && cutoff < source.seconds;
const diagnostic = full ? simulate(engine, setup, seed, source.seconds) : run;
const expectation = JSON.parse(engine.expectation(setup.input, 500, seed));
const findings = expectation.config
  ? JSON.parse(engine.analyze(JSON.stringify({ ...run.report, replay: true }), JSON.stringify({ ...expectation, replay: true })))
  : [];
if (findings.some(f => f.id !== "replay" || f.dpsGap != null || f.severity !== "info")) {
  throw Error("Replay analysis returned inappropriate coaching or a player cost");
}
const analysis = {
  pull, replay: true, recorded, ownerConfirmation: source.owner, weaponConfirmation: source.weapons,
  timing: clockIntervals(source.rows, true),
  savedRapiditySlots: config.gear.filter(g => g.enchant === 2543).map(g => g.slot),
  simulated: {
    description: "The trainer starts directly in melee at zero rage and rerolls damage, dodges, rage, procs and movement-dependent refusals. " +
      (run.initial.auras?.some(a => a.id === "battle_shout") ? "It assumes Battle Shout is already active. " : "") +
      "It assumes continuous reach, even in gaps. Execute uses the simulated fight clock.",
    startingDistance: run.initial.distance ?? null,
    startingAuras: run.initial.auras ?? [],
    swing: { main: run.initial.swing.main.total, off: run.initial.swing.off?.total ?? null },
    tally: run.report.tally, deniedByReason: run.report.deniedByReason, warnings: run.report.warnings,
    casts: notes.actualSimulatedCasts.length, unsupported: notes.unsupported,
  },
  seed, variant, provenance, config: setup.config, findings,
  seconds: diagnostic.report.tally.seconds,
  tally: { ...diagnostic.report.tally, simulated: true, includesUnobservedTail: full },
  ...(full ? {
    diagnostics: "Top-level tally and trainer JSONL include extra simulated swings for regression tests. Expectation is the adaptive script over the full encounter. Neither measures player performance.",
    expectation: expectation.dps, iterations: expectation.iterations, expectedPerFight: expectation.perFight,
  } : {}),
};
const lines = rows => rows.map(r => JSON.stringify(r)).join("\n") + "\n";
await mkdir(output, { recursive: true });
const save = (suffix, data) => writeFile(resolve(output, "pull_" + pull + "_" + suffix), data);
await save("recorded.jsonl", source.data);
await save("replay.jsonl", lines(run.events.map(e => ({ ...e, simulated: true }))));
await save("game.jsonl", lines(projectGame(source.rows)));
await save("trainer.jsonl", lines(projectTrainer(diagnostic, setup, cutoff)));
await save("analysis.json", JSON.stringify(analysis, null, 1) + "\n");
await save("replay_notes.json", JSON.stringify(notes, null, 1) + "\n");
await save("replay.md", describeReplay(analysis, notes));
console.log("Pull", pull, "| logged DPS", recorded.dps?.toFixed(1) ?? "incomplete", "over", source.seconds,
  "s | simulated through", cutoff, "s |", variant, "| seed", seed, "| simulated denials", notes.denied.length,
  "| unmodeled events", JSON.stringify(notes.unmappedSpells), "| no player costs");
