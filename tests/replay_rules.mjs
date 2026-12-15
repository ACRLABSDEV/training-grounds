import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const trainerRoot = resolve(process.argv[2] ?? fileURLToPath(new URL("../trainer", import.meta.url)));
const replayDir = resolve(process.argv[3] ?? trainerRoot + "/.target/rules/r4/replay");
const dist = process.env.GAUNTLET_DIST;
const pkg = process.env.GAUNTLET_WASM || (dist ? resolve(dist, "engine") : resolve(trainerRoot, "engine-wasm/pkg"));
const engine = await import(resolve(pkg, "forever_trainer_engine.js"));
const read = path => readFileSync(resolve(trainerRoot, path));
const rows = path => read(path).toString().trim().split("\n").map(JSON.parse);
const wasm = read(resolve(pkg, "forever_trainer_engine_bg.wasm"));
const wasmSha256 = createHash("sha256").update(wasm).digest("hex");
await engine.default({ module_or_path: wasm });
const profile = JSON.parse(read(process.env.GAUNTLET_PROFILE || resolve(dist || trainerRoot, "profile/profile.json")));
const index = JSON.parse(read("gauntlet/bar/combat/index.json"));
const config = JSON.parse(engine.default_config(profile.character.race));
config.gear = (profile.gear.planned ?? profile.gear.trainer).filter(g => g.id).map(({ slot, id, enchant }) => ({ slot, id, enchant }));
if (profile.ragePotion && "ragePotion" in config.consumables) config.consumables.ragePotion = profile.ragePotion;
if (profile.itemCounts?.[config.consumables.dynamiteName] === 0) config.consumables.dynamite = false;
assert.deepEqual(config.gear.filter(g => g.enchant === 2543).map(g => g.slot).sort(), ["head", "legs"]);
config.talents = profile.talents.trainer.string;
config.encounter.variation = config.rotation.startingRage = 0;
config.session.autoPrepull = config.rotation.prepull = false;
const commands = JSON.parse(engine.commands(JSON.stringify(config)));
const byName = new Map(commands.flatMap(c => c.spellNames.map(name => [name, c])));
const byId = new Map(commands.map(c => [c.id, c]));
const expected = {
  3: [[29.967, "whirlwind", 30.241]],
  4: [[20.314, "reckless_swings", 20.32], [22.494, "whirlwind", 22.503], [55.095, "whirlwind", 55.107]],
  5: [[35.579, "berserker_stance", 35.588]],
};

function run(pull, presses, input, seed, inspect = false, { exact = false, snapshots = "none" } = {}) {
  const session = new engine.Session(input, seed, "manual");
  session.start();
  if (snapshots === "initial") session.snapshot();
  const events = [];
  let now = 0;
  for (const press of presses) {
    events.push(...JSON.parse(session.advance(press.t - now)));
    now = press.t;
    const before = (inspect || snapshots === "each") && JSON.parse(session.snapshot());
    const result = JSON.parse(session.press(press.id));
    if (inspect && result.reason) {
      const { rage, stance, overpowerWindow, heroicStrikeQueued } = before;
      console.log(pull, press.t, press.id, result.reason, { rage, stance, overpowerWindow, heroicStrikeQueued });
    }
  }
  events.push(...JSON.parse(session.advance(config.encounter.duration - (exact ? now : 0))));
  const report = JSON.parse(session.finish());
  session.free();
  return { report, events };
}

function checkDirectStart(presses, seed, expected, events) {
  const trace = rows => rows.filter(e => e.kind === "damage").map(e => [e.t, e.source, e.amount, e.outcome]);
  const reference = trace(events);
  const cases = [];
  for (const startingDistance of [null, 15]) {
    const scoped = { ...config, session: { ...config.session, startingDistance } };
    for (const exact of [false, true]) {
      for (const snapshots of ["initial", "each", "none"]) {
        const { report, events } = run(5, presses, JSON.stringify(scoped), seed, false, { exact, snapshots });
        const damage = trace(events);
        const difference = damage.findIndex((e, i) => e.some((v, j) => reference[i]?.[j] !== v));
        cases.push({
          startingDistance, exact, snapshots, seconds: report.tally.seconds, damage: report.tally.damage,
          events: damage.length, firstDifference: difference,
          afterShout: damage.find(([t]) => t > 180),
        });
      }
    }
  }
  const proof = { wasmSha256, pull: 5, seed, presses: presses.length, directStart: true, cases };
  writeFileSync(resolve(replayDir, "end-parity.json"), JSON.stringify(proof, null, 2) + "\n");
  for (const observation of cases) {
    assert.ok(observation.afterShout);
    assert.equal(observation.firstDifference, -1, JSON.stringify(observation));
    assert.equal(observation.events, reference.length);
    assert.equal(observation.damage, expected.tally.damage);
    assert.equal(observation.seconds, config.encounter.duration);
  }
  console.log("Direct start matched across distance, advance and snapshot controls", cases.length, wasmSha256);
}

function checkSwingRage(pull, trainer, events, samples) {
  const logged = trainer.filter(r => r.event === "SWING_DAMAGE");
  const landed = events.filter(e => e.amount > 0 && ["oh_white", "mh_white"].includes(e.source));
  assert.equal(landed.length, logged.length);
  const counts = {};
  for (const [i, e] of landed.entries()) {
    const row = logged[i];
    const where = `pull ${pull} at ${row.t} ${e.hand} ${e.outcome}`;
    assert.deepEqual([row.t, row.amount, row.crit, row.glancing],
      [Number(e.t.toFixed(3)), Math.round(e.amount), e.outcome === "crit", e.outcome === "glance"], where);
    const index = samples.findIndex(s => s.t === e.t);
    assert.ok(index > 0, where);
    const before = samples[index - 1], after = samples[index];
    assert.ok(samples.some(s => s.t >= e.t && s.t <= e.t + 0.020001 && Number(s.rage.toFixed(1)) === row.rage), where);
    const lost = after.wasted - before.wasted;
    const extra = events.filter(x => x.t === e.t && x.source === "windfury" && x.amount > 0);
    const windfury = extra.reduce((sum, x) => sum + (x.outcome === "crit" ? 19.376 : 9.688), 0);
    const gain = after.rage - before.rage + lost - windfury;
    const expected = e.hand === "off" ? (row.crit ? 11.6775 : 7.0065) : (row.crit ? 19.376 : 9.688);
    const credits = Math.round(gain - expected);
    assert.ok(credits >= 0 && credits <= 16 * (1 + extra.length) && credits % 5 <= 1 + extra.length, where);
    assert.ok(Math.abs(gain - credits - expected) < 1e-8, `${where} gained ${gain}`);
    const key = e.hand + " " + e.outcome;
    counts[key] = (counts[key] ?? 0) + 1;
    if (key === "off crit") {
      assert.equal(extra.length, 0);
      console.log(where, "including UW", (gain - credits + credits % 5).toFixed(1),
        "other credits", credits - credits % 5, "cap loss", lost.toFixed(4));
    }
  }
  assert.ok(counts["off crit"] && counts["off hit"] && counts["off glance"] && counts["main crit"]);
  console.log(pull, "rage checked", counts);
}

const critSamples = new Map();
function sample(label, swings, isCrit) {
  const total = critSamples.get(label) ?? { crits: 0, swings: 0 };
  total.crits += swings.filter(isCrit).length;
  total.swings += swings.length;
  critSamples.set(label, total);
}

for (const pull of [3, 4, 5]) {
  const seed = { 3: 61, 4: 68, 5: 75 }[pull];
  execFileSync(process.execPath, [trainerRoot + "/gauntlet/tools/replay.mjs", trainerRoot, String(pull), replayDir, String(seed), "plan", "--full-diagnostic"], { stdio: "inherit" });
  const path = replayDir + "/pull_" + pull;
  assert.deepEqual(read(path + "_game.jsonl"), read(`gauntlet/rounds/r3/verdicts/rules/fight_${pull}_${pull === 3 ? "B" : "A"}.jsonl`));
  const game = rows(path + "_game.jsonl");
  const trainer = rows(path + "_trainer.jsonl");
  const presses = game.filter(r => r.event === "SPELL_CAST_SUCCESS" && byName.has(r.spell))
    .map(r => ({ t: r.t - (r.spell === "Heroic Strike" ? 0.6 : 0), id: byName.get(r.spell).id }))
    .sort((a, b) => a.t - b.t);
  config.encounter.duration = index[pull - 1].seconds;
  const { report, events } = run(pull, presses, JSON.stringify(config), seed, true);
  const resultAt = t => report.presses[presses.findIndex(p => p.t === t)];
  const replay = JSON.parse(read(path + "_analysis.json"));
  assert.equal(replay.provenance.wasmSha256, wasmSha256);
  assert.deepEqual(replay.config, config);
  assert.equal(report.tally.damage, replay.tally.damage);
  if (pull === 5 && "startingDistance" in config.session) checkDirectStart(presses, seed, report, events);
  checkSwingRage(pull, trainer, events, report.timeline.samples);
  const casts = events.filter(e => e.kind === "cast");
  if (pull === 4) {
    assert.deepEqual(events.filter(e => e.kind === "stance" && e.to === "defensive").map(e => Number(e.t.toFixed(3))), [65.97, 139.668]);
    assert.deepEqual(casts.filter(e => e.command === "defensive_stance").map(e => Number(e.t.toFixed(3))), [65.97, 139.668]);
  }
  const logged = trainer.filter(r => r.event === "SPELL_CAST_SUCCESS")
    .filter((r, i, a) => !r.spell.endsWith(" Stance") || a[i - 1]?.t !== r.t ||
      !(a[i - 1].spell === r.spell || (a[i - 1].spell === "Defensive Stance" && r.spell === "Berserker Stance")));
  assert.deepEqual(casts.map(e => [Number(e.t.toFixed(3)), byId.get(e.command).name]), logged.map(r => [r.t, r.spell]));
  const strikes = casts.filter(e => e.command === "heroic_strike");
  const inputs = presses.filter(p => p.id === "heroic_strike");
  assert.equal(strikes.length, inputs.length);
  if (pull === 4) assert.equal(strikes.length, 15);
  for (const [i, input] of inputs.entries()) {
    const press = resultAt(input.t);
    assert.equal(press.outcome, "queued");
    assert.ok(Math.abs(press.t - input.t) < 1e-9);
    const swing = events.find(e => e.t > press.t && ["mh_white", "extra_attack", "heroic_strike"].includes(e.source));
    assert.equal(swing.source, "heroic_strike", `pull ${pull} press ${press.t} missed ${swing.t}`);
    assert.equal(strikes[i].t, swing.t);
    assert.equal(strikes[i].queued, true);
    console.log(pull, "Heroic Strike", press.t.toFixed(3), "first main hand", swing.t.toFixed(3));
  }
  if (pull === 3) {
    const control = presses.map(p => p === inputs[0] ? { ...p, t: 20.544 } : p);
    const repeat = run(pull, control, JSON.stringify(config), seed);
    const firstThree = repeat.events.filter(e => e.command === "heroic_strike" && e.kind === "cast").slice(0, 3);
    assert.deepEqual(firstThree.map(e => e.t.toFixed(3)), ["22.762", "24.874", "26.985"]);
    console.log("Delayed first input only, third Heroic Strike at", firstThree[2].t.toFixed(3));
  }
  if (pull === 4) {
    const original = run(pull, presses, JSON.stringify(config), 11);
    const missed = original.events.find(e => e.source === "mh_white" && e.t > 112);
    const late = inputs.find(p => p.t.toFixed(3) === "114.237");
    assert.equal(missed.t.toFixed(3), "114.090");
    const aligned = presses.map(p => p === late ? { ...p, t: 114.040 } : p);
    const repeat = run(pull, aligned, JSON.stringify(config), 11);
    const hits = repeat.events.filter(e => e.source === "heroic_strike");
    assert.equal(hits.length, 15);
    assert.ok(hits.some(e => e.t === missed.t));
    console.log("Seed 11 control", late.t, "moved to 114.040 for swing", missed.t);
  }
  const last = new Map();
  let gcd = 0;
  for (const cast of casts) {
    const c = byId.get(cast.command);
    const key = c.kind === "stance" ? "stance" : c.id;
    const cd = { stance: 1, whirlwind: 8, bloodthirst: 6, reckless_swings: 15 }[key] ?? c.cooldown;
    if (last.has(key)) assert.ok(cast.t >= last.get(key) + cd, `early ${key} at ${cast.t}`);
    last.set(key, cast.t);
    if (c.onGcd) {
      assert.ok(cast.t >= gcd, `early GCD at ${cast.t}`);
      gcd = cast.t + (c.id === "reckless_swings" ? 1 : 1.5);
    }
  }
  for (const [t, id, due] of expected[pull]) {
    const press = resultAt(t);
    assert.equal(press.command, id);
    assert.equal(press.outcome, "queued");
    assert.equal(casts.filter(e => e.command === id && e.queued && Math.abs(e.t - due) < 1e-9).length, 1);
    console.log(pull, t, id, "queued at", press.t, "cast at", due);
  }
  const count = id => casts.filter(c => c.command === id).length;
  if (pull === 4) {
    const short = resultAt(109.436).reason === "rage";
    assert.equal(count("whirlwind"), short ? 15 : 16);
    assert.equal(count("reckless_swings"), 6);
  } else {
    assert.equal(count("whirlwind"), pull === 3 ? 8 : 5);
  }
  if (pull === 5) {
    assert.ok(trainer.some(r => r.event === "SPELL_AURA_APPLIED" && r.spell === "Berserker Stance" && r.t === 35.598));
    assert.ok(logged.some(r => r.spell === "Whirlwind" && r.t === 37.928));
  }
  console.log(pull, casts.length, "casts checked");

  const white = rows => rows.filter(r => r.event === "SWING_DAMAGE" || r.event === "SWING_MISSED");
  sample("game", white(game), r => r.crit);
  sample("critic seeds", white(trainer), r => r.crit);
  const end = white(game).at(-1).t;
  for (const [label, changes] of [["defaults", {}], ["two buffs off", { leaderOfThePack: false, graceOfAir: 0 }]]) {
    const input = JSON.stringify({ ...config, buffs: { ...config.buffs, ...changes } });
    for (let seed = 1; seed <= 100; seed++) {
      const { events } = run(pull, presses, input, seed);
      const swings = events.filter(e => e.source === "mh_white" || e.source === "oh_white");
      sample(label, swings, e => e.outcome === "crit");
      sample(label + " through last real swing", swings.filter(e => e.t <= end), e => e.outcome === "crit");
    }
  }
}

console.log("White swings", critSamples);
for (const slot of [null, "head", "legs"]) {
  if (slot) config.gear.find(g => g.slot === slot).enchant = 0;
  const session = new engine.Session(JSON.stringify(config), 11, "manual");
  session.start();
  const { swing } = JSON.parse(session.snapshot());
  session.free();
  console.log("Removed enchant", slot, swing.main.total, swing.off.total);
}
