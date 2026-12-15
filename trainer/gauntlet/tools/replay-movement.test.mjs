import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadReplay, prepareReplay } from "./replay-engine.mjs";

const [trainer, output] = process.argv.slice(2);
if (!trainer || !output) throw Error("Usage: node replay-movement.test.mjs TRAINER OUTPUT");
const { engine, config, pulls, provenance } = await loadReplay(resolve(trainer));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);

function scenario(number, movements, end, prepull) {
  const setup = prepareReplay(engine, config, pulls[number - 1]);
  const session = new engine.Session(setup.input, 40 + 7 * number, "manual");
  try {
    const events = [], decisions = [];
    const frame = () => JSON.parse(session.snapshot());
    const advance = dt => events.push(...JSON.parse(session.advance(dt)));
    if (!prepull) session.start();
    let t = 0;
    for (const input of [...setup.presses, ...movements].sort((a, b) => a.t - b.t)) {
      if (input.t > end) break;
      advance(input.t - t);
      t = input.t;
      const { distance, rage } = frame();
      if (input.id) {
        const response = JSON.parse(session.press(input.id));
        decisions.push({ at: t, command: input.id, distance, rage, response, rageAfter: frame().rage });
      } else session.motion(JSON.stringify({ forward: input.forward, strafe: 0, turn: 0, facing: 0 }));
      advance(0);
    }
    advance(end - t);
    const last = frame();
    const report = JSON.parse(session.finish());
    const swings = events.filter(e => ["mh_white", "oh_white", "heroic_strike"].includes(e.source))
      .map(e => ({ t: e.t, elapsed: e.elapsed, source: e.source }));
    return {
      number, prepull, movements, initialGear: setup.config.gear, decisions, swings, unsupported: setup.unsupported,
      outOfRange: report.timeline.outOfRange, lastDistance: last.distance,
      interceptDamage: events.filter(e => e.source === "intercept"),
    };
  } finally {
    session.free();
  }
}

const opener = scenario(1, [], 3, true);
const charge = opener.decisions.find(r => r.command === "charge");
near(charge.distance, 15);
near(charge.at, 2.189);
assert.equal(charge.response.outcome, "cast");
near(charge.rageAfter - charge.rage, 15);
near(opener.swings[0].elapsed, 2.689);
near(opener.lastDistance, 4.5);
const stationary = scenario(4, [], 86, false);
const withdraw = scenario(4, [
  { t: 58.65, forward: -1 }, { t: 59.05, forward: 0 },
  { t: 63.3, forward: -1 }, { t: 65.8, forward: 0 },
], 86, false);
const intercept = data => data.decisions.find(r => r.command === "intercept");
assert.equal(intercept(stationary).response.outcome, "denied");
const dash = intercept(withdraw);
near(dash.at, 82.674);
assert.ok(dash.distance >= 8 && dash.distance <= 25);
assert.equal(dash.response.outcome, "cast");
near(dash.rage - dash.rageAfter, 10);
assert.equal(withdraw.interceptDamage.length, 0);
assert.equal(withdraw.swings.filter(e => e.t >= 59.05 && e.t <= dash.at).length, 0);
assert.ok(stationary.swings.filter(e => e.t >= 59.05 && e.t <= dash.at).length > 10);
const returning = withdraw.swings.filter(e => e.t > dash.at);
assert.ok(returning.length >= 2 && returning[0].t - dash.at < 1);
assert.ok(new Set(returning.filter(e => e.t - dash.at < 1).map(e => e.source)).size === 2);
near(withdraw.lastDistance, 4.5);
const proof = {
  provenance, scope: "Synthetic motion only. Cast times from the real pulls, with a 600 ms lead for Heroic Strike. Distances, actions during travel and dice are trainer assumptions. The log cannot establish the actual path.",
  opener, stationary, withdraw,
};
await mkdir(output, { recursive: true });
await writeFile(resolve(output, "movement.json"), JSON.stringify(proof, null, 2) + "\n");
console.log("Charge", charge, "first elapsed", opener.swings[0].elapsed, "stationary", intercept(stationary), "after withdrawing", dash, returning);
