import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import { createRequire } from "node:module";

const appDir = resolve(process.argv[2]);
const outDir = resolve(process.argv[3]);
const duration = Number(process.argv[4] ?? 60);
const require = createRequire(appDir + "/package.json");
const { chromium } = require("playwright-core");

const root = resolve(appDir, "dist");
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
await once(server, "listening");
await mkdir(outDir, { recursive: true });

const notes = { consoleErrors: [], pageErrors: [], failedRequests: [], steps: [] };
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on("console", (m) => m.type() === "error" && notes.consoleErrors.push(m.text().slice(0, 400)));
page.on("pageerror", (e) => notes.pageErrors.push(String(e.message).slice(0, 400)));
page.on("requestfailed", (r) => notes.failedRequests.push(r.url()));
page.on("response", (r) => r.status() >= 400 && notes.failedRequests.push(r.status() + " " + r.url()));

const shot = async (name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(outDir, name + ".png") });
  notes.steps.push(name);
};
const visible = (selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    return { width: r.width, height: r.height, display: c.display, visibility: c.visibility, opacity: c.opacity, position: c.position };
  }, selector);

try {
  await page.goto("http://127.0.0.1:" + server.address().port + "/?duration=" + duration);
  await page.evaluate(() => window.__trainer.ready);
  await page.waitForTimeout(1500);
  notes.standIns = await page.evaluate(() => window.__trainer.state().standIns);
  notes.webgl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    const info = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return gl ? (info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "webgl2") : null;
  });
  await shot("01_start");

  await page.evaluate(() => {
    window.__trainer.start("manual", 7);
    window.__trainer.fastForward(0.05);
  });
  await page.waitForTimeout(400);
  notes.hudBox = await visible(".hud");
  notes.stateKeys = await page.evaluate(() => Object.keys(window.__trainer.state()));
  await shot("02_fight_opening");

  const plan = [
    [0.3, "1"], [0.4, "X"], [1.2, "4"], [1.6, "5"], [1.5, "MOUSEWHEELUP"], [0.1, "4"],
    [1.5, "5"], [1.5, "3"], [0.3, "3"], [1.5, "META-3"], [0.3, "4"], [1.6, "5"],
    [0.2, "SHIFT-1"], [0.3, "0"], [0.4, "-"], [1.4, "4"], [1.5, "5"], [0.5, "MOUSEWHEELUP"],
  ];
  const pressLog = [];
  let midShot = false;
  let elapsed = 0;
  let i = 0;
  while (elapsed < duration * 0.78) {
    const [wait, key] = plan[i % plan.length];
    i += 1;
    await page.evaluate(([w, k]) => {
      window.__trainer.fastForward(w);
      window.__trainer.pressKey(k);
    }, [wait, key]);
    elapsed += wait;
    pressLog.push({ t: Number(elapsed.toFixed(2)), key });
    if (!midShot && elapsed > 9) {
      midShot = true;
      await shot("03_fight_mid");
    }
  }
  await page.evaluate((w) => window.__trainer.fastForward(w), duration * 0.86 - elapsed);
  await page.evaluate(() => window.__trainer.pressKey("7"));
  await shot("04_fight_execute_phase");
  notes.midState = await page.evaluate(() => {
    const s = window.__trainer.state();
    return JSON.parse(JSON.stringify(s, (k, v) => (typeof v === "function" ? undefined : v)));
  });
  await page.evaluate((w) => window.__trainer.fastForward(w), duration);
  await page.waitForTimeout(1500);
  await shot("05_results_manual");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const scroller = await page.evaluate(() => {
    const el = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== "visible" && e !== document.documentElement);
    if (el) el.scrollTop = el.scrollHeight;
    return Boolean(el);
  });
  if (scroller) await shot("06_results_manual_lower");
  const manual = await page.evaluate(() => window.__trainer.report());
  await writeFile(resolve(outDir, "report_manual.json"), JSON.stringify(manual, null, 1));
  await writeFile(resolve(outDir, "presses_manual.json"), JSON.stringify(pressLog, null, 1));

  await page.reload();
  await page.evaluate(() => window.__trainer.ready);
  await page.waitForTimeout(1200);
  await page.evaluate((d) => {
    window.__trainer.start("autopilot", 42);
    window.__trainer.fastForward(d * 0.4);
  }, duration);
  await shot("07_autopilot_mid");
  await page.evaluate((d) => window.__trainer.fastForward(d), duration);
  await page.waitForTimeout(1500);
  await shot("08_results_autopilot");
  const auto = await page.evaluate(() => window.__trainer.report());
  await writeFile(resolve(outDir, "report_autopilot.json"), JSON.stringify(auto, null, 1));
} catch (error) {
  notes.captureError = String(error && error.message ? error.message : error).slice(0, 600);
  await page.screenshot({ path: resolve(outDir, "99_at_failure.png") }).catch(() => {});
} finally {
  await writeFile(resolve(outDir, "capture_notes.json"), JSON.stringify(notes, null, 1));
  await browser.close();
  server.close();
}
console.log(JSON.stringify({ steps: notes.steps, standIns: notes.standIns, webgl: notes.webgl, hudBox: notes.hudBox, consoleErrors: notes.consoleErrors.length, pageErrors: notes.pageErrors.slice(0, 3), failed: notes.failedRequests.slice(0, 5), captureError: notes.captureError }, null, 1));
