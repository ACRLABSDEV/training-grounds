import { drive, open } from "./drive.mjs";
import assert from "node:assert/strict";

async function runs() {
  const api = window.__trainer;
  const next = () => new Promise((done) => requestAnimationFrame(done));
  const buffs = ["Death Wish", "Recklessness", "Berserking", "Berserker Rage", "Bloodrage",
    "Reckless Swings", "Mighty Rage", "Battle Shout", "Flurry"];
  const trials = [];
  api.hud(false);
  api.view("play");
  for (let i = 0; i < 4; i++) {
    const t = 1 + i + (api.audio().running ? 4 : 0);
    api.fire({ kind: "phase", phase: "start", t });
    for (let j = 0; j < buffs.length; j++)
      api.fire({ t, kind: "aura", change: "gain", id: "buff_" + j, name: buffs[j], on: "self" });
    for (let k = 0; k < 4; k++) await next();
    for (const [hand, source] of [["main", "whirlwind_mh"], ["off", "whirlwind_oh"]])
      api.fire({ t, kind: "damage", source, hand, label: "Whirlwind", outcome: "crit", amount: 784 });
    const tick = await next();
    let end = tick;
    for (let frame = 0; frame < 60; frame++) end = await next();
    const { frameTimesMs, drawCalls, triangles } = api.stats();
    const played = api.audio().log.filter((n) => n.event.t === t && n.event.kind !== "state").map((n) => n.kind);
    trials.push({ ms: end - tick, frames: frameTimesMs.slice(-60), drawCalls, triangles, played });
  }
  return trials;
}

const probe = () => {
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.meterContext = this.context;
    return start.apply(this, args);
  };
  return __trainer.audio().state;
};

const playback = () => {
  const ctx = window.meterContext;
  const stats = ctx.playbackStats;
  const out = {};
  if (stats) for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(stats)))
    if (typeof stats[key] === "number") out[key] = stats[key];
  return { state: ctx.state, latency: ctx.outputLatency, stats: out, clock: ctx.currentTime, stalls: __trainer.audio().stalls };
};

const evaluate = (fn) => ({ do: "eval", js: "(" + fn.toString() + ")()" });
const [before, silent, live, output] = await drive([
  open, { do: "viewport", w: 1728, h: 1117, quiet: true },
  evaluate(probe), evaluate(runs), { do: "realkey", k: "Shift" }, { do: "wait", ms: 400 },
  evaluate(runs), evaluate(playback),
], "perf");
for (const [name, data] of Object.entries({ silent, live })) {
  const frames = data.flatMap((run) => run.frames).sort((a, b) => a - b);
  console.log(name, {
    msPer60: data.map((r) => Math.round(r.ms * 10) / 10),
    sources: data.map((r) => r.played.length),
    median: frames[120], p95: frames[227], worst: frames.at(-1),
    over20: frames.filter((x) => x > 20).length,
  });
}
console.log({ before, output, liveVoices: live[0].played });
assert.equal(before, "idle");
assert.equal(output.state, "running");
assert(silent.every((r) => !r.played.length));
assert(live.every((r) => r.played.length === 12 && r.played.includes("whirlwind_mh_crit")
  && r.played.includes("whirlwind_oh_crit")));
assert.equal(output.stalls, 0);
assert.equal(output.stats.underrunEvents ?? 0, 0);
assert(output.clock > 3.8, "Audio clock did not advance through the test");
