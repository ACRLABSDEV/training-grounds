import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { evaluate, install, key, open, proof, run } from "./native.mjs";

const tools = () => {
  tap.until = async (test) => {
    for (let i = 0; i < 180; i++) {
      if (test()) return true;
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  };
  tap.button = (label) => [...document.querySelectorAll(".trainer-sound button")].find((b) =>
    b.getAttribute("aria-label") === label || b.textContent.trim() === label);
  tap.readState = (label) => {
    const report = tap.report();
    const { rows, log, ...state } = report;
    const samples = rows.slice(tap.checked ?? 0).filter((r) => r.context === report.contexts).slice(-5);
    const peak = samples.length ? Math.max(...samples.flatMap((r) => [r.l.peak, r.r.peak])) : null;
    tap.checked = rows.length;
    const soundFocus = !!document.activeElement?.closest(".trainer-sound");
    return { label, state, peak, soundFocus, hits: log.filter((v) => v.event.kind === "damage").map((n) => n.event.t) };
  };
  tap.hit = (t) => {
    __trainer.fire({ t, kind: "damage", source: "mh_white", label: "Swing", outcome: "crit", amount: 786, hand: "main" });
    for (let i = 0; i < 12; i++) __trainer.step(1 / 60);
  };
  tap.hold = () => Object.defineProperty(tap.ctx, "currentTime", {
    value: tap.ctx.currentTime, configurable: true,
  });
  return true;
};
const click = (label) => ({ do: "click", selector: '.trainer-sound [aria-label="' + label + '"]', quiet: true });
export const recoverySteps = [open(), evaluate(install), evaluate(tools), key("Shift"),
  evaluate(async () => {
    await tap.progress(0.29);
    return tap.readState("initial");
  }),
  click("Sound settings"), click("Lower volume"), click("Mute"),
  evaluate(async () => {
    await tap.progress(0.63);
    return tap.readState("muted");
  }),
  click("Mute"), click("Raise volume"),
  evaluate(async () => {
    await tap.until(() => !__trainer.audio().settings.muted);
    tap.button("10 s fight").click();
    await tap.progress(0.21);
    return tap.readState("preview");
  }),
  evaluate(async () => {
    tap.hold();
    await tap.until(() => __trainer.audio().stalled && tap.button("Retry"));
    tap.hit(1);
    return tap.readState("clock-held");
  }),
  evaluate(async () => {
    delete tap.ctx.currentTime;
    await tap.until(() => __trainer.audio().running);
    await tap.progress(0.31);
    return tap.readState("restored");
  }),
  evaluate(async () => {
    tap.master.gain.value = 0;
    await tap.until(() => __trainer.audio().stalled && tap.button("Retry"));
    tap.hit(2);
    tap.button("Retry")?.focus();
    return tap.readState("signal-lost");
  }),
  key("Enter"),
  evaluate(async () => {
    await tap.until(() => tap.contexts.length > 1);
    await tap.progress(0.26);
    tap.hit(3);
    await tap.progress(0.072);
    return tap.readState("retry");
  }),
  key("Escape"),
  evaluate(async () => {
    await tap.ctx.suspend();
    await tap.until(() => __trainer.audio().blocked);
    tap.hit(4);
    return tap.readState("suspended");
  }),
  key("Shift"),
  evaluate(async () => {
    await tap.until(() => __trainer.audio().running);
    await tap.progress(0.15);
    tap.hit(5);
    await tap.progress(0.079);
    return tap.readState("resumed");
  }),
  evaluate(async () => {
    tap.hold();
    await tap.until(() => __trainer.audio().stalled);
    return tap.readState("held-again");
  }),
  key("Shift"),
  evaluate(async () => {
    await tap.until(() => tap.contexts.length === 3);
    await tap.progress(0.18);
    tap.hit(6);
    await tap.progress(0.066);
    return tap.readState("gesture");
  }),
  click("Sound settings"), click("Lower volume"), click("Mute"),
  open(), evaluate(install), evaluate(tools), key("Shift"),
  evaluate(async () => {
    await tap.progress(0.54);
    return tap.readState("reload");
  }),
];

export async function verifyRecovery(name, results) {
  const sessions = results.filter((s) => s?.state);
  await writeFile(proof + "/" + name + ".json", JSON.stringify(sessions, null, 2));
  console.table(sessions.map(({ label, peak, state, hits }) => ({
    label, peak, running: state.running, stalled: state.stalled, dropped: state.dropped,
    contexts: state.contexts, voices: state.voices, hits: hits.join(), error: state.error,
  })));
  const [initial, muted, preview, clock, restored, silent, retry, suspended, resumed, held, gesture, reload] = sessions;
  assert(initial.peak > 0.0001 && initial.state.meter.audible > 0 && initial.state.stalls === 0);
  assert(muted.state.running && muted.state.settings.muted && muted.state.settings.volume === 70);
  assert(muted.peak < 0.000001 && muted.state.stalls === 0);
  assert(preview.state.playing === "mix" && preview.peak > 0.015);
  assert(clock.state.stalled && !clock.state.running && clock.state.label.includes("paused"));
  assert.equal(clock.state.voices, 2);
  assert.deepEqual(clock.hits, []);
  assert(restored.state.running && !restored.state.playing && restored.state.voices === 2);
  assert(restored.peak > 0 && restored.peak < 0.022);
  assert(silent.state.stalled && !silent.state.running && silent.state.error.includes("signal") && silent.peak === 0);
  assert(silent.state.contextTime > restored.state.contextTime);
  assert(retry.state.running && retry.state.contexts === 2 && retry.peak > 0.12);
  assert.deepEqual(retry.hits, [3]);
  assert(suspended.state.blocked && !suspended.state.running && suspended.state.state === "suspended");
  assert(resumed.state.running && resumed.state.contexts === 2 && resumed.peak > 0.12);
  assert(held.state.stalled && !held.state.running);
  assert(gesture.state.running && gesture.state.contexts === 3 && gesture.peak > 0.12);
  assert.equal(gesture.state.stalls, 3);
  assert.equal(gesture.state.dropped, 3);
  assert.deepEqual(gesture.hits, [3, 5, 6]);
  assert.deepEqual(reload.state.settings, muted.state.settings);
  assert(reload.state.running && reload.peak === 0 && reload.state.stalls === 0);
}

if (import.meta.main) {
  const name = process.argv[2] ?? "recovery";
  await verifyRecovery(name, await run(name, recoverySteps));
}
