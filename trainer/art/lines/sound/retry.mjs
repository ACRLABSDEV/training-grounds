import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { evaluate, key, proof } from "./native.mjs";

const click = (label) => ({ do: "click", selector: '.trainer-sound [aria-label="' + label + '"]', quiet: true });
const state = (label, frames = 0) => evaluate(async (label, frames) => {
  if (frames) await tap.advance(frames);
  await tap.progress(label === "closed" ? 0.45 : 0.12);
  const n = __trainer;
  const report = n.report();
  const { running, meter, settings, log, dropped, stalls } = n.audio();
  const { phase, controls, distance, airborne } = n.state();
  const focus = document.activeElement;
  const rows = tap.rows.slice(tap.mark);
  tap.mark = tap.rows.length;
  return {
    label, phase, running, meter, settings, dropped, stalls, controls, distance, airborne,
    focus: focus?.getAttribute("aria-label") ?? focus?.getAttribute("role") ?? focus?.tagName,
    open: document.querySelector('.trainer-sound [aria-label="Sound settings"]')?.getAttribute("aria-expanded"),
    peak: rows.reduce((p, r) => Math.max(p, r.l.peak, r.r.peak), 0),
    hits: log.filter((r) => r.event.kind === "damage").length,
    cues: [...new Set(log.map((r) => r.kind))],
    reportCleared: report === null, seed: report?.seed,
    sameConfig: !!report && JSON.stringify(report.config) === tap.previousConfig,
  };
}, label, frames);

export const retrySteps = [
  evaluate(() => {
    const report = __trainer.report();
    tap.previousConfig = JSON.stringify(report.config);
    tap.mark = tap.rows.length;
    return { label: "first", seed: report.seed };
  }),
  { do: "click", selector: "main.results button:text-is('Try again') >> nth=0", quiet: true },
  state("new"),
  click("Sound settings"), click("Master volume"),
  { do: "keydown", k: "KeyW" }, state("editing", 6), { do: "keyup", k: "KeyW" },
  key("ArrowDown"), state("lower"),
  key("ArrowUp"), click("Mute"), state("muted"),
  key("Space"), state("space", 2),
  key("Escape"), state("closed"),
  key("Space"), state("jump", 2), state("landed", 64),
  { do: "keydown", k: "KeyW" }, state("moving", 12), { do: "keyup", k: "KeyW" },
  key("KeyX"), key("Digit2"), state("pull", 50),
  state("fresh", 34 * 60),
];

export async function verifyRetry(name, results) {
  const states = results.filter((row) => row?.label);
  await writeFile(proof + "/" + name + ".json", JSON.stringify(states, null, 2));
  const [first, next, edit, lower, muted, space, closed, jump, landed, moving, pull, fresh] = states;
  console.table(states.map(({ label, phase, focus, open, running, peak, seed, distance }) =>
    ({ label, phase, focus, open, running, peak, seed, distance })));
  assert(first.seed === 7 && next.phase === "prepull" && next.reportCleared);
  assert(fresh.phase === "results" && Number.isInteger(fresh.seed) && first.seed !== fresh.seed && fresh.sameConfig);
  assert(fresh.running && fresh.peak > 0.08 && fresh.hits > 5 && !fresh.dropped && !fresh.stalls);
  assert(edit.focus === "Master volume" && !edit.controls.forward && next.distance === edit.distance);
  assert(lower.settings.volume === 70 && muted.settings.volume === 75 && muted.settings.muted);
  assert(!space.settings.muted && space.open === "true" && !space.airborne && !space.cues.includes("jump"));
  assert(closed.open === "false" && closed.focus === "BODY");
  assert(jump.open === "false" && jump.airborne && jump.cues.includes("jump"));
  assert(landed.open === "false" && !landed.airborne && landed.cues.includes("land"));
  assert(moving.controls.forward === 1 && moving.distance < next.distance);
  assert(pull.phase === "fight" && pull.running && pull.peak > 0.01);
}
