import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";

const root = resolve("dist");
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
  await mkdir("smoke", { recursive: true });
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
  const shot = (name) => page.screenshot({ path: "smoke/" + name + ".png" });
  await page.getByText("Start practice", { exact: false }).waitFor();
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
    api.start("autopilot", 42);
    api.fastForward(7);
  });
  await page.locator(".hud").waitFor();
  await shot("fight");
  async function complete(mode, file) {
    await page.evaluate(() => window.__trainer.fastForward(20));
    await page.getByRole("heading", { name: "Session results" }).waitFor();
    const report = await page.evaluate(() => window.__trainer.report());
    assert.equal(report.mode, mode);
    assert.equal(report.tally.seconds, 20);
    assert.ok(report.tally.damage > 0);
    assert.ok(report.expectation.dps.mean > 0);
    assert.ok((await page.locator("tbody tr").count()) > 0);
    await writeFile("smoke/" + file + ".json", JSON.stringify(report, null, 2));
    console.log(mode, report.tally.dps, "DPS", report.standIns);
    return report;
  }
  await complete("autopilot", "report");
  await shot("results");
  await page.getByRole("button", { name: "Setup" }).click();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await page.locator(".count").waitFor();
  await page.evaluate(() => window.__trainer.fastForward(2));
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
  assert.ok(manual.presses.some((x) => /bloodthirst/i.test(x.command)));
  assert.ok(manual.presses.some((x) => /heroic[ _]?strike/i.test(x.command)));
  await shot("manual-results");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
