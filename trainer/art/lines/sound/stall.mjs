import assert from "node:assert/strict";
import { drive, open } from "./drive.mjs";

const evaluate = (fn) => ({ do: "eval", js: "(" + fn.toString() + ")()" });
const wait = (ms) => ({ do: "wait", ms });
const install = () => {
  const start = AudioBufferSourceNode.prototype.start;
  const stop = AudioBufferSourceNode.prototype.stop;
  const probe = window.stallProbe = { stopped: 0, contexts: new Set() };
  AudioBufferSourceNode.prototype.start = function (...args) {
    probe.ctx = this.context;
    probe.contexts.add(this.context);
    return start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args) {
    if (!this.loop) probe.stopped++;
    return stop.apply(this, args);
  };
  probe.strike = (t, hand) => __trainer.fire({ kind: "damage", t, hand, amount: 342, label: "Test",
    outcome: "crit", source: hand === "main" ? "mh_white" : "oh_white" });
  probe.hold = () => Object.defineProperty(probe.ctx, "currentTime", { value: probe.ctx.currentTime, configurable: true });
  return true;
};
const state = () => {
  const { running, stalled, stalls, error, dropped, voices, log } = __trainer.audio();
  const { contexts, stopped } = window.stallProbe;
  return { running, stalled, stalls, error, dropped, voices, contexts: contexts.size, stopped,
    played: log.filter((n) => n.event.kind === "damage").map((n) => n.event.t),
    label: document.querySelector(".trainer-sound button")?.textContent };
};
const read = evaluate(state);
const results = await drive([open, { do: "viewport", w: 1728, h: 1117, quiet: true },
  evaluate(install), { do: "realkey", k: "Shift", quiet: true }, wait(230), read,
  evaluate(() => { stallProbe.hold(); stallProbe.strike(1, "main"); return true; }), wait(400),
  evaluate(() => { stallProbe.strike(2, "off"); stallProbe.strike(3, "main"); return true; }),
  read, { do: "shot", path: "paused.png" },
  evaluate(() => delete stallProbe.ctx.currentTime), wait(350),
  evaluate(() => { stallProbe.strike(4, "off"); return true; }), read,
  evaluate(() => { stallProbe.hold(); return true; }), wait(370),
  { do: "mouse", action: "move", x: 1664, y: 31 }, { do: "mouse", action: "down" }, { do: "mouse", action: "up" },
  wait(160), evaluate(() => {
    [...document.querySelectorAll(".trainer-sound button")].find((b) => b.textContent === "Retry")?.focus();
    return true;
  }), { do: "realkey", k: "Enter", quiet: true }, wait(380), read,
], "stall");
const [initial, stalled, recovered, retry] = results.filter((s) => s?.contexts);
console.log({ initial, stalled, recovered, retry });
assert(initial.running && !initial.stalled);
assert(stalled.stalled && !stalled.running && stalled.label.includes("paused"));
assert(stalled.stopped >= 1 && stalled.dropped === 2 && stalled.voices === 2);
assert(recovered.running && !recovered.stalled && !recovered.error && recovered.stalls === 1);
assert.deepEqual(recovered.played, [1, 4]);
assert(retry.running && !retry.stalled && !retry.error && retry.contexts === 2 && retry.stalls === 2);
assert.deepEqual(retry.played, [1, 4]);
