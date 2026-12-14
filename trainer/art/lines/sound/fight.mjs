import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { drive, open } from "./drive.mjs";

const [length = "30", prefix = "/tmp/trainer-fight"] = process.argv.slice(2).filter((x) => x !== "--driver");
const seconds = Number(length);
assert([30, 120].includes(seconds));
const install = () => {
  const probe = window.soundProbe = { numbers: [], lines: new Set(), starts: [], buffers: new WeakMap(), count: 0 };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const time = this.context.currentTime;
    const result = start.apply(this, args);
    if (!probe.buffers.has(this.buffer)) probe.buffers.set(this.buffer, ++probe.count);
    probe.starts.push([args[0], time, probe.buffers.get(this.buffer)]);
    probe.context = this.context;
    return result;
  };
  new MutationObserver((changes) => {
    for (const change of changes) for (const node of change.addedNodes) {
      if (node.matches?.(".damage"))
        probe.numbers.push([node.getAttribute("aria-label"), __trainer.audio().sceneTime]);
    }
  }).observe(document.getElementById("scene"), { childList: true });
  new MutationObserver(() => {
    for (const node of document.querySelectorAll(".hud .log > div")) probe.lines.add(node.textContent);
  }).observe(document.getElementById("root"), { childList: true, characterData: true, subtree: true });
  return __trainer.audio().running;
};
const collect = async () => {
  for (let i = 0; i < 100 && !__trainer.report(); i++) await new Promise((done) => setTimeout(done, 100));
  const { numbers, starts, context, lines } = window.soundProbe;
  const stats = context?.playbackStats;
  return {
    numbers, starts, audio: __trainer.audio(), phase: __trainer.state().phase,
    lines: __trainer.report()?.inputLog ?? [], observed: [...lines], standIns: __trainer.state().standIns,
    playback: stats ? {
      underruns: stats.underrunEvents, underrunSeconds: stats.underrunDuration,
      seconds: stats.totalDuration, latency: stats.averageLatency,
    } : null,
  };
};
const evaluate = (fn) => ({ do: "eval", js: "(" + fn.toString() + ")()" });
const [before, unlocked, data] = await drive([
  { ...open, query: "?duration=" + seconds }, evaluate(install),
  { do: "mouse", action: "move", x: 812, y: 23 },
  { do: "mouse", action: "down" }, { do: "mouse", action: "up" }, { do: "wait", ms: 180 },
  evaluate(() => {
    window.soundProbe.starts.length = 0;
    return __trainer.audio().running;
  }),
  { do: "start", mode: "autopilot", seed: 5, quiet: true },
  { do: "wait", ms: seconds * 1000 + 6700 }, evaluate(collect),
], "fight-" + seconds);
const { numbers, starts, audio, lines, observed, phase, playback, standIns } = data;
const { log, dropped } = audio;
await writeFile(prefix + ".json", JSON.stringify(log, null, 2) + "\n");
const damage = log.filter((n) => n.event.kind === "damage");
const whites = [];
const errors = [];
const sameHand = new Map();
let repeat = 0;
log.forEach((n, i) => {
  const [when, now, id] = starts[i] ?? [];
  if (n.contextTime !== when || Math.abs(when - now) > 0.017) errors.push(["source", i, n.contextTime, when, now]);
  if (!/^(mh|oh)_white$/.test(n.event.source)) return;
  if (whites.at(-1) === id || sameHand.get(n.event.source) === id) repeat++;
  whites.push(id);
  sameHand.set(n.event.source, id);
});
const unmatched = numbers.slice();
let maxNumberMs = 0;
for (const note of damage) {
  const e = note.event;
  const label = e.label + " " + e.outcome + " " + Math.round(e.amount);
  const i = unmatched.findIndex(([name, time]) => name === label && Math.abs(time - note.startTime) <= 0.017);
  if (i < 0) errors.push(["number", label, note.startTime]);
  else {
    maxNumberMs = Math.max(maxNumberMs, 1000 * Math.abs(unmatched[i][1] - note.startTime));
    unmatched.splice(i, 1);
  }
}
const unused = log.slice();
for (const line of new Set([...observed, ...lines])) {
  const [, stamp, name] = /^(?:Prep )?([\d.]+)\s+(.+) · cast$/.exec(line) ?? [];
  const id = name?.toLowerCase().replaceAll(" ", "_");
  const i = unused.findIndex(({ event: e, kind }) => id && Math.abs(e.t - Number(stamp)) <= 0.05001
    && (e.command === id || e.source === id || kind === id));
  if (i < 0) errors.push(["log line", line]);
  else unused.splice(i, 1);
}
console.log({
  before, unlocked, phase, standIns, lines: lines.length, observed: observed.length, matched: log.length - unused.length,
  started: starts.length, logged: log.length, damage: damage.length, numbers: numbers.length, unmatched: unmatched.length,
  maxNumberMs, dropped, stalls: audio.stalls, contextSeconds: audio.contextTime,
  whites: whites.length, repeat, playback, errors: errors.slice(0, 12),
  maxContactMs: Math.max(...damage.map((n) => Math.abs(n.contactTime - n.startTime) * 1000)),
  maxStartMs: Math.max(...starts.map(([scheduled, actual]) => Math.abs(scheduled - actual) * 1000)),
});
assert(!before && unlocked && audio.running && !audio.blocked && !dropped);
assert.equal(phase, "results");
assert.equal(audio.stalls, 0);
assert(audio.contextTime >= seconds && (playback?.seconds ?? seconds) >= seconds, "Audio clock stopped");
assert.equal(playback?.underruns ?? 0, 0);
assert.equal(starts.length, log.length);
assert(lines.length && observed.length && starts.length >= lines.length && numbers.length >= seconds);
assert.equal(errors.length + unmatched.length, 0);
assert(whites.length >= seconds / 2 && !repeat);
for (const kind of ["pull", "execute_phase", "kill", "fall"])
  assert.equal(log.filter((n) => n.kind === kind).length, 1, kind);
