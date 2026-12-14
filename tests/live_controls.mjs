import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as wasm from "../trainer/engine-wasm/pkg/forever_trainer_engine.js";

const appDir = new URL("../trainer/app/", import.meta.url);
const { createServer } = await import(createRequire(appDir).resolve("vite"));
const server = await createServer({
  root: fileURLToPath(appDir),
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { createPractice, useFrame } = await server.ssrLoadModule("/src/controller.ts");
  const { wrap } = await server.ssrLoadModule("/src/engine/wasmEngine.ts");
  const { capture } = await server.ssrLoadModule("/src/input/binds.ts");
  const profile = JSON.parse(readFileSync(new URL("../profile/profile.json", appDir)));
  wasm.initSync({ module: readFileSync(new URL("../engine-wasm/pkg/forever_trainer_engine_bg.wasm", appDir)) });
  const events = [];
  const app = createPractice(wrap(wasm), profile, false, {
    standIn: true, noGL: true, show(e) { events.push(e); }, frame() {}, zoom() {}, home() {},
  }, "?duration=30");
  const target = new EventTarget();
  capture(app.active, app.pressKey, target);
  const send = (type, input) => target.dispatchEvent(Object.assign(new Event(type), input));
  app.start("manual", 42);
  assert.equal(app.config.session.autoPrepull, false);
  app.frame(performance.now() + 60);
  const start = app.state();
  assert.deepEqual([start.phase, start.started, start.rage, start.t], ["prepull", false, 0, 0]);
  assert.ok(!events.some(e => e.kind === "cast"));
  console.log("Manual start", start.phase, start.distance, start.rage, start.elapsed);
  const great = app.lookup("Great Rage Potion");
  const mighty = app.lookup("Mighty Rage Potion");
  assert.notEqual(great.id, mighty.id);
  send("keydown", { code: "Digit1", shiftKey: true });
  const potion = app.state();
  assert.ok(potion.rage >= 30 && potion.rage <= 60);
  assert.equal(potion.attackPower, start.attackPower);
  assert.equal(potion.commands[great.id].cooldown.remaining, 120);
  assert.equal(potion.commands[mighty.id].cooldown.remaining, 120);
  assert.deepEqual(events.filter(e => e.kind === "cast").map(e => e.command), [great.id]);
  console.log("Shift-1", great.name, potion.rage, "AP", potion.attackPower);
  for (let i = 0; i < 4; ++i) {
    send("wheel", { deltaY: -1 });
    assert.equal(app.state().heroicStrikeQueued, true);
    assert.equal(app.state().rage, potion.rage);
    assert.equal(useFrame.getState().refusal, undefined);
  }
  console.log("Wheel log", useFrame.getState().log);
  send("keydown", { code: "KeyW" });
  app.fastForward(1.51);
  assert.equal(events.find(e => e.kind === "damage").source, "heroic_strike");
  assert.equal(app.state().heroicStrikeQueued, false);
  app.fastForward(30);
  const report = app.report();
  assert.equal(report.tally.uses.find(u => u.name === great.name).count, 1);
  assert.equal(report.tally.uses.find(u => u.name === mighty.name).count, 0);
  assert.equal(report.tally.sources.find(u => u.source === "heroic_strike").count, 1);
  console.log("Four wheel presses, one strike on contact");
  app.back();

  app.start("manual", 42);
  send("keydown", { code: "Digit1", shiftKey: true });
  send("keydown", { code: "KeyW" });
  app.fastForward(1.51);
  assert.equal(app.state().started, true);
  for (let i = 0; i < 2; ++i) {
    send("wheel", { deltaY: -1 });
    assert.equal(app.state().heroicStrikeQueued, true);
  }
  send("keydown", { code: "Equal", shiftKey: true });
  assert.equal(app.state().heroicStrikeQueued, false);
  assert.equal(app.state().autoAttacking, false);
  events.length = 0;
  const resume = performance.now() + 5000;
  app.frame(resume);
  assert.deepEqual(events.filter(e => e.kind === "damage" && e.hand), []);
  assert.ok(events.some(e => e.kind === "damage" && e.source === "deep_wounds"));
  send("wheel", { deltaY: 1 });
  assert.equal(app.state().autoAttacking, true);
  assert.equal(app.state().cleaveQueued, true);
  app.frame(resume + 10);
  assert.equal(events.find(e => e.kind === "damage" && e.hand === "main").source, "cleave");
  app.fastForward(30);
  const lines = app.report().inputLog.map(line => line.split("  ")[1]);
  assert.deepEqual(lines.slice(2), [
    "Heroic Strike · queued", "Auto attack · off", "Stop · queue cleared",
    "Auto attack · on", "Cleave · queued", "Cleave · cast",
  ]);
  console.log(app.report().inputLog.join("\n"));
  app.back();

  for (const seed of [1, 42, 43, 500, 20261214]) {
    app.start("autopilot", seed);
    app.fastForward(30);
    const run = app.report();
    assert.equal(run.tally.seconds, 30);
    assert.equal(run.expectation.iterations, 500);
    for (const tally of [run.tally, run.expectation.perFight]) {
      const pots = tally.uses.filter(u => u.name.endsWith("Rage Potion"));
      assert.deepEqual(pots.map(u => [u.name, u.count]), [["Great Rage Potion", 1]]);
    }
    assert.deepEqual(run.findings.filter(f => f.id.startsWith("unbound-")), []);
    app.back();
  }
  console.log("Five 30s scripts and their 500-fight expectations used one Great Rage Potion each, no missing keys");
} finally {
  await server.close();
}
