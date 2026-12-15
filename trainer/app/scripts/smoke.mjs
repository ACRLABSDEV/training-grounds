import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";

const root = resolve(process.env.GAUNTLET_DIST ?? "dist");
const output = resolve(process.env.TRAINER_SMOKE ?? "smoke");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
};
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(root + "/")) throw Error();
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, "127.0.0.1");
let browser;
try {
  await once(server, "listening");
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?duration=20");
  await page.evaluate(() => window.__trainer.ready);
  const shot = (name) => page.screenshot({ path: resolve(output, name + ".png") });
  const advance = (seconds) => page.evaluate((dt) => {
    window.__trainer.step(dt);
    return window.__trainer.state();
  }, seconds);
  await page.getByRole("button", { name: /Start practice/ }).waitFor();
  const badges = await page.evaluate(() => window.__trainer.state().standIns);
  for (const [file, badge] of [
    ["engine/forever_trainer_engine.js", "stand-in engine"],
    ["assets/manifest.json", "stand-in art"],
    ["profile/profile.json", "sample profile"],
  ]) {
    if (existsSync(resolve(root, file)))
      assert.ok(!badges.includes(badge), file + " failed to load");
  }
  assert.ok(!badges.includes("WebGL unavailable"));
  await shot("start");
  await page.evaluate(() => {
    const api = window.__trainer;
    api.freeze(true);
    api.start("autopilot", 42);
    api.fastForward(7);
  });
  await page.locator(".hud").waitFor();
  await shot("fight");
  async function complete(mode, file) {
    await advance(24);
    await page.getByRole("heading", { name: "Session results" }).waitFor();
    const report = await page.evaluate(() => window.__trainer.report());
    assert.equal(report.mode, mode);
    assert.equal(report.tally.seconds, 20);
    assert.ok(report.tally.damage > 0);
    assert.ok(report.expectation.dps.mean > 0);
    assert.ok((await page.locator("tbody tr").count()) > 0);
    await writeFile(resolve(output, file + ".json"), JSON.stringify(report, null, 2));
    console.log(mode, report.tally.dps, "DPS", report.standIns);
    return report;
  }
  const scripted = await complete("autopilot", "report");
  await shot("results");
  await page.getByRole("button", { name: "Setup" }).click();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await page.locator(".hud").waitFor();
  const before = await advance(2);
  assert.equal(before.phase, "prepull");
  assert.equal(before.damage, 0);
  assert.equal(before.t, 0);
  for (const [code, axis, direction] of [
    ["KeyQ", "turn", -1], ["KeyE", "turn", 1], ["KeyA", "strafe", -1], ["KeyD", "strafe", 1],
  ]) {
    await page.keyboard.down(code);
    const held = await advance(1 / 60);
    assert.equal(held.controls[axis], direction);
    await page.keyboard.up(code);
    assert.equal((await advance(0)).controls[axis], 0);
  }
  await page.keyboard.down("KeyW");
  const firstStep = await advance(1 / 60);
  assert.ok(firstStep.distance < before.distance);
  await page.keyboard.press("KeyX");
  const contact = await advance(1.5);
  await page.keyboard.up("KeyW");
  assert.equal(contact.phase, "fight");
  assert.ok(contact.inMelee);
  await page.keyboard.press("Shift+Digit1");
  await page.keyboard.press("5");
  await page.mouse.wheel(0, -100);
  await page
    .locator(".log")
    .getByText(/Heroic Strike/)
    .first()
    .waitFor();
  await page.evaluate(() => {
    const api = window.__trainer;
    api.fastForward(3);
    api.pressKey("3");
    api.pressKey("3");
    api.fastForward(3);
    api.pressKey("4");
    api.pressKey("5");
  });
  await shot("manual-fight");
  const manual = await complete("manual", "manual");
  assert.deepEqual(manual.config, scripted.config);
  assert.deepEqual(manual.expectation.dps, scripted.expectation.dps);
  assert.ok(manual.timeline.movement.some((m) => m.input.forward > 0));
  assert.ok(manual.presses.some((x) => /bloodthirst/i.test(x.command)));
  assert.ok(manual.presses.some((x) => /heroic[ _]?strike/i.test(x.command)));
  await shot("manual-results");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
