import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const trainer = resolve(process.argv[2]);
const pullNumber = Number(process.argv[3]);
const outDir = resolve(process.argv[4]);
const seed = Number(process.argv[5] ?? 11);

const KEEP = new Set([
  "SWING_DAMAGE",
  "SWING_MISSED",
  "SPELL_DAMAGE",
  "SPELL_MISSED",
  "SPELL_PERIODIC_DAMAGE",
  "SPELL_CAST_SUCCESS",
  "SPELL_AURA_APPLIED",
  "SPELL_AURA_REMOVED",
]);

const pkg = resolve(trainer, "engine-wasm/pkg");
const mod = await import(pkg + "/forever_trainer_engine.js");
await mod.default({ module_or_path: await readFile(pkg + "/forever_trainer_engine_bg.wasm") });

const profile = JSON.parse(await readFile(resolve(trainer, "profile/profile.json"), "utf8"));
const index = JSON.parse(await readFile(resolve(trainer, "gauntlet/bar/combat/index.json"), "utf8"));
const pull = index[pullNumber - 1];
const real = (await readFile(resolve(trainer, "gauntlet/bar/combat", pull.file), "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const config = JSON.parse(mod.default_config(profile.character.race.toLowerCase()));
config.talents = profile.talents.trainer.string;
config.gear = profile.gear.trainer.filter((g) => g.id).map((g) => ({ slot: g.slot, id: g.id, enchant: g.enchant }));
config.encounter.duration = pull.seconds;
config.encounter.variation = 0;
config.rotation.prepull = false;
config.rotation.startingRage = 0;
config.session.autoPrepull = false;

const commands = JSON.parse(mod.commands(JSON.stringify(config)));
const bySpell = new Map();
for (const c of commands) for (const name of c.spellNames) bySpell.set(name.toLowerCase(), c);
const byId = new Map(commands.map((c) => [c.id, c]));

const presses = [];
const unmapped = {};
for (const row of real) {
  if (row.event !== "SPELL_CAST_SUCCESS") continue;
  const command = bySpell.get(row.spell.toLowerCase());
  if (!command) {
    unmapped[row.spell] = (unmapped[row.spell] ?? 0) + 1;
    continue;
  }
  presses.push({ t: command.id === "heroic_strike" ? Math.max(0, row.t - 0.6) : row.t, id: command.id, spell: row.spell });
}
presses.sort((a, b) => a.t - b.t);

const session = new mod.Session(JSON.stringify(config), seed, "manual");
session.start();
const ours = [];
const results = [];
const logName = { "Deep Wounds": "Deep Wound" };
const spellOf = (label) => {
  const name = label.replace(/ \((main|off) hand\)$/, "").replace(/ hit$/, "");
  return logName[name] ?? name;
};
const missWord = { miss: "MISS", dodge: "DODGE", parry: "PARRY", block: "BLOCK" };
let now = 0;
let next = 0;
const step = 0.02;
while (now < pull.seconds) {
  while (next < presses.length && presses[next].t <= now) {
    const outcome = JSON.parse(session.press(presses[next].id));
    results.push({ t: presses[next].t, spell: presses[next].spell, outcome: outcome.outcome, reason: outcome.reason ?? null });
    next += 1;
  }
  const untilPress = next < presses.length ? presses[next].t - now : step;
  const dt = untilPress > 1e-6 ? Math.min(step, untilPress) : step;
  const events = JSON.parse(session.advance(dt));
  now += dt;
  if (!events.length) continue;
  const snap = JSON.parse(session.snapshot());
  for (const e of events) {
    const base = { t: Number(e.t.toFixed(3)), rage: Number(snap.rage.toFixed(1)), attackPower: Math.round(snap.attackPower) };
    if (e.kind === "damage") {
      const white = e.source === "mh_white" || e.source === "oh_white";
      const missed = missWord[e.outcome];
      if (white && missed) ours.push({ t: base.t, event: "SWING_MISSED", onSelf: false, missType: missed, offHand: e.hand === "off" });
      else if (white) ours.push({ ...base, event: "SWING_DAMAGE", onSelf: false, amount: Math.round(e.amount), crit: e.outcome === "crit", glancing: e.outcome === "glance" });
      else if (missed) ours.push({ t: base.t, event: "SPELL_MISSED", onSelf: false, spell: spellOf(e.label), missType: missed });
      else ours.push({ t: base.t, event: "SPELL_DAMAGE", onSelf: false, spell: spellOf(e.label), amount: Math.round(e.amount), crit: e.outcome === "crit", glancing: false });
    } else if (e.kind === "cast") {
      ours.push({ ...base, event: "SPELL_CAST_SUCCESS", onSelf: false, spell: byId.get(e.command)?.name ?? e.command });
    } else if (e.kind === "aura" && e.change !== "refresh") {
      ours.push({ t: base.t, event: e.change === "gain" ? "SPELL_AURA_APPLIED" : "SPELL_AURA_REMOVED", onSelf: e.on === "self", spell: logName[e.name] ?? e.name, auraType: e.on === "self" ? "BUFF" : "DEBUFF" });
    } else if (e.kind === "stance") {
      ours.push({ ...base, event: "SPELL_CAST_SUCCESS", onSelf: false, spell: e.to === "battle" ? "Battle Stance" : "Berserker Stance" });
    }
  }
}
const report = JSON.parse(session.finish());
const expectation = JSON.parse(mod.expectation(JSON.stringify(config), 500, seed));
const findings = JSON.parse(mod.analyze(JSON.stringify(report), JSON.stringify(expectation)));
session.free();

const normalize = (rows) =>
  rows
    .filter((r) => KEEP.has(r.event))
    .map((r) => {
      const out = { t: r.t, event: r.event, onSelf: Boolean(r.onSelf) };
      for (const key of ["spell", "amount", "crit", "glancing", "missType", "offHand", "auraType", "rage", "attackPower"]) if (r[key] !== undefined && r[key] !== null) out[key] = r[key];
      return out;
    });
const lines = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

await mkdir(outDir, { recursive: true });
await writeFile(resolve(outDir, `pull_${pullNumber}_game.jsonl`), lines(normalize(real)));
await writeFile(resolve(outDir, `pull_${pullNumber}_trainer.jsonl`), lines(normalize(ours)));
await writeFile(
  resolve(outDir, `pull_${pullNumber}_analysis.json`),
  JSON.stringify({ pull: pullNumber, seconds: pull.seconds, tally: report.tally, expectation: expectation.dps, expectedPerFight: expectation.perFight, findings, deniedByReason: report.deniedByReason, gcdIdleSeconds: report.gcdIdleSeconds, castableIdleSeconds: report.castableIdleSeconds, overpowerWindows: report.overpowerWindows, stanceChanges: report.stanceChanges, agreement: report.agreement }, null, 1),
);
await writeFile(resolve(outDir, `pull_${pullNumber}_replay_notes.json`), JSON.stringify({ presses: results.length, outcomes: results.reduce((m, r) => ((m[r.outcome + (r.reason ? ":" + r.reason : "")] = (m[r.outcome + (r.reason ? ":" + r.reason : "")] ?? 0) + 1), m), {}), unmappedSpells: unmapped, denied: results.filter((r) => r.outcome === "denied").slice(0, 40) }, null, 1));
console.log(`pull ${pullNumber}: ${pull.seconds}s, ${results.length} presses`, JSON.stringify(results.reduce((m, r) => ((m[r.outcome + (r.reason ? ":" + r.reason : "")] = (m[r.outcome + (r.reason ? ":" + r.reason : "")] ?? 0) + 1), m), {})), "unmapped", JSON.stringify(unmapped), "| trainer dps", report.tally.dps.toFixed(1), "findings", findings.length);
