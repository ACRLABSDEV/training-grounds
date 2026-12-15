import { createServer } from "node:http";
import { readFile, realpath, mkdir } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import { createRequire } from "node:module";

if (!process.argv[3]) throw Error("Usage: node drive.mjs app steps.json [videoDir]");
const appDir = resolve(process.argv[2]);
const steps = JSON.parse(await readFile(resolve(process.argv[3]), "utf8"));
if (!Array.isArray(steps)) throw Error("Steps must be a JSON array");
const frozen = process.env.GAUNTLET_DIST ?? resolve(appDir, "../gauntlet/current_dist");
const root = await realpath(frozen).catch(() => { throw Error("GAUNTLET_DIST does not exist: " + frozen); });
const html = await readFile(resolve(root, "index.html"), "utf8").catch(() => "");
if (!/<script\b[^>]*\bsrc=["'][^"']+\.m?js(?:\?[^"']*)?["']/i.test(html)) {
  throw Error("GAUNTLET_DIST must contain a compiled index.html with a JavaScript bundle: " + root);
}
const require = createRequire(appDir + "/package.json");
const { chromium } = require("playwright-core");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".glb": "model/gltf-binary" };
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

function view() {
  const s = window.__trainer.state();
  const ready = Object.fromEntries(Object.entries(s.commands ?? {}).map(([id, c]) => [id, c.usable ? "ready" : c.reason + (c.cooldown.remaining > 0 ? " " + c.cooldown.remaining.toFixed(1) + "s" : "")]));
  return {
    t: Number(s.t?.toFixed(2)),
    elapsed: s.elapsed ?? s.snapshot?.elapsed,
    phase: s.phase,
    stance: s.stance,
    rage: Number(s.rage?.toFixed(1)),
    gcd: Number(s.gcd?.remaining.toFixed(2)),
    heroicStrikeQueued: s.heroicStrikeQueued,
    overpowerWindow: Number(s.overpowerWindow?.toFixed(2)),
    inExecute: s.inExecute,
    onScreenLog: [...document.querySelectorAll(".log > *")].map((e) => e.textContent),
    commands: ready,
    standIns: s.standIns,
  };
}

async function start(page, step) {
  const { mode = "manual", seed = 1, frozen, skipPrepull = false } = step;
  if (typeof skipPrepull !== "boolean" || frozen !== undefined && typeof frozen !== "boolean") {
    throw Error("start.frozen and start.skipPrepull must be booleans");
  }
  const setup = await page.evaluate(({ mode, seed, frozen, skipPrepull }) => {
    const api = window.__trainer;
    const exact = typeof api.step === "function";
    const resume = skipPrepull && exact && !(frozen ?? api.scene?.().frozen);
    if (skipPrepull && exact) api.freeze(true);
    else if (frozen !== undefined) api.freeze(frozen);
    api.start(mode, seed);
    if (!skipPrepull) return;
    if (!exact) api.fastForward(0.02);
    const state = api.state();
    return { exact, resume, manual: mode === "manual" && !state.autoPrepull && state.phase === "prepull" };
  }, { mode, seed, frozen, skipPrepull });
  if (!skipPrepull) return;
  const keys = setup.exact && setup.manual ? ["KeyX", "Digit2"] : [];
  for (const key of keys) await page.keyboard.press(key);
  const result = await page.evaluate(({ exact, resume }) => {
    const api = window.__trainer;
    let ticks = 0;
    while (exact && api.state().phase !== "fight" && ticks < 600) {
      api.step(1 / 60);
      ticks++;
    }
    const { phase, elapsed, t } = api.state();
    if (resume) api.freeze(false);
    return { phase, elapsed, t, ticks };
  }, setup);
  const skip = { clock: setup.exact ? "step" : "fastForward", keys, ...result };
  if (result.phase !== "fight") throw Error("skipPrepull could not pull: " + JSON.stringify(skip));
  return skip;
}

async function wheel(page, { dx = 0, dy = 0 }) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) throw Error("Expected nonzero wheel dx or dy");
  const listener = await page.evaluateHandle(() => ({
    delivered: new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 5000);
      window.addEventListener("wheel", (event) => {
        clearTimeout(timer);
        resolve(event.isTrusted);
      }, { once: true, capture: true, passive: true });
    }),
  }));
  try {
    await page.mouse.wheel(dx, dy);
    if (!await listener.evaluate((handle) => handle.delivered)) throw Error("Trusted wheel event did not reach the page");
  } finally {
    await listener.dispose();
  }
}

function advance({ clock, dt, first, last, sample }) {
  const api = window.__trainer;
  const read = sample && new Function("state", "scene", "frame", "dt", '"use strict"; return (\n' + sample + '\n)');
  const rows = [];
  for (let frame = first; frame <= last; frame++) {
    if (api[clock](dt)?.then) throw Error("Frame stepping must be synchronous");
    const state = api.state();
    const scene = read && api.scene?.();
    const value = read ? read(state, scene, frame, dt) : undefined;
    if (value?.then) throw Error("frames.sample must be synchronous");
    rows.push({
      t: state?.t ?? state?.snapshot?.t ?? null,
      elapsed: state?.elapsed ?? state?.snapshot?.elapsed ?? null,
      phase: state?.phase ?? null,
      time: scene?.time ?? null,
      value: value && typeof value === "object" ? structuredClone(value) : value,
    });
  }
  return rows;
}

async function frames(page, step, exact) {
  const { count, dt, sample, stride = 1, prefix = "f", quality = 90, clip } = step;
  if (!Number.isSafeInteger(count) || count <= 0 || !Number.isFinite(dt) || dt < 0) throw Error("frames needs a positive integer count and nonnegative dt in seconds");
  if (!Number.isSafeInteger(stride) || stride < 0) throw Error("frames.stride must be a nonnegative integer");
  if (sample !== undefined && (typeof sample !== "string" || !sample.trim())) throw Error("frames.sample must be a JavaScript expression");
  if (stride && !step.dir) throw Error("frames needs a directory or stride:0");
  const clock = await page.evaluate((required) => {
    const api = window.__trainer;
    if (typeof api?.freeze !== "function") throw Error("Build has no __trainer.freeze");
    const exact = typeof api.step === "function";
    if (!exact && (required || typeof api.fastForward !== "function")) throw Error("Build has no __trainer.step");
    api.freeze(true);
    return exact ? "step" : "fastForward";
  }, exact || step.exact === true);
  const dir = stride ? resolve(step.dir) : null;
  if (dir) await mkdir(dir, { recursive: true });
  const output = { step, frames: count, clock, fightTimes: [], elapsedTimes: [], phases: [], screenshots: [] };
  if (sample) Object.assign(output, { samples: [], sceneTimes: [] });
  for (let first = 1; first <= count;) {
    const last = Math.min(count, first + 59, stride ? Math.ceil(first / stride) * stride : count);
    const rows = await page.evaluate(advance, { clock, dt, first, last, sample });
    for (const row of rows) {
      output.fightTimes.push(row.t);
      output.elapsedTimes.push(row.elapsed);
      output.phases.push(row.phase);
      if (sample) {
        output.samples.push(row.value);
        output.sceneTimes.push(row.time);
      }
    }
    if (stride && last % stride === 0) {
      if (clock === "fastForward") await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const path = resolve(dir, prefix + "_" + String(last).padStart(4, "0") + ".jpg");
      await page.screenshot({ path, type: "jpeg", quality, clip });
      output.screenshots.push(last);
    }
    first = last + 1;
  }
  return output;
}

async function run(page) {
  let opened = false;
  let exact = false;
  const print = (row) => console.log(JSON.stringify(row));
  for (const [index, step] of steps.entries()) {
    try {
      let skip;
      if (step.do === "open") {
        exact = step.exact === true;
        const result = await page.goto("http://127.0.0.1:" + server.address().port + "/" + (step.query ?? "?duration=120"));
        if (!result?.ok()) throw Error("Build returned HTTP " + result?.status());
        await page.evaluate(async (exact) => {
          const api = window.__trainer;
          if (!api?.ready) throw Error("Build has no __trainer.ready");
          await api.ready;
          if (typeof api.state !== "function") throw Error("Build has no __trainer.state");
          if (exact) {
            if (typeof api.step !== "function") throw Error("Build has no __trainer.step");
            api.freeze(true);
          }
        }, exact);
        opened = true;
        if (!exact) await page.waitForTimeout(800);
      } else if (step.do === "wait") {
        await page.waitForTimeout(step.ms);
        continue;
      } else if (step.do === "viewport") {
        await page.setViewportSize({ width: step.w, height: step.h });
        if (!opened) continue;
        await page.waitForTimeout(400);
      } else if (!opened) {
        throw Error("Open the product first");
      } else if (step.do === "start") {
        skip = await start(page, step);
      } else if (step.do === "freeze") {
        if (typeof step.value !== "boolean") throw Error("freeze.value must be a boolean");
        await page.evaluate((on) => window.__trainer.freeze(on), step.value);
      } else if (step.do === "ff") {
        await page.evaluate((s) => window.__trainer.fastForward(s), step.s);
      } else if (step.do === "key") {
        await page.evaluate((k) => window.__trainer.pressKey(k), step.k ?? step.key);
      } else if (step.do === "realkey") {
        await page.keyboard.press(step.k);
      } else if (step.do === "keydown" || step.do === "keyup") {
        if (step.do === "keydown") await page.keyboard.down(step.k);
        else await page.keyboard.up(step.k);
        continue;
      } else if (step.do === "click" || step.do === "mouse" && step.action === "click") {
        const button = step.button ?? "left";
        if (step.selector) await page.locator(step.selector).click({ button });
        else await page.mouse.click(step.x, step.y, { button });
      } else if (step.do === "mouse") {
        if (step.action === "move") await page.mouse.move(step.x, step.y, { steps: step.steps ?? 1 });
        else if (step.action === "down") await page.mouse.down({ button: step.button ?? "left" });
        else if (step.action === "up") await page.mouse.up({ button: step.button ?? "left" });
        else if (step.action === "wheel") await wheel(page, step);
        else throw Error("Unknown mouse action: " + step.action);
        continue;
      } else if (step.do === "frames") {
        print(await frames(page, step, exact));
        continue;
      } else if (step.do === "shot") {
        if (!exact) await page.waitForTimeout(300);
        await page.screenshot({ path: resolve(step.path), clip: step.clip });
      } else if (step.do === "report") {
        print({ step, report: await page.evaluate(() => window.__trainer.report()) });
        continue;
      } else if (step.do === "eval") {
        print({ step, value: await page.evaluate(step.js) });
        continue;
      } else {
        throw Error("Unknown step: " + step.do);
      }
      if (step.quiet && !skip) continue;
      if (!exact && !step.quiet) await page.waitForTimeout(60);
      print({ step, skip, after: step.quiet ? undefined : await page.evaluate(view), dist: step.do === "open" ? root : undefined });
    } catch (error) {
      throw Error("Step " + (index + 1) + " (" + step?.do + ") on " + root + ": " + error.message, { cause: error });
    }
  }
}

server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] });
  const videoDir = process.argv[4] ? resolve(process.argv[4]) : null;
  const size = videoDir ? { width: 1728, height: 1117 } : { width: 1600, height: 900 };
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(videoDir ? { recordVideo: { dir: videoDir, size } } : {}) });
  const page = await context.newPage();
  try {
    await run(page);
  } finally {
    const video = page.video();
    await context.close();
    if (video) console.log(JSON.stringify({ video: await video.path() }));
  }
} finally {
  server.close();
  await browser?.close();
}
