import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, realpathSync, mkdirSync } from "node:fs";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import { createRequire } from "node:module";

const appDir = resolve(process.argv[2]);
const steps = JSON.parse(await readFile(resolve(process.argv[3]), "utf8"));
const require = createRequire(appDir + "/package.json");
const { chromium } = require("playwright-core");

const frozen = process.env.GAUNTLET_DIST ?? resolve(appDir, "../gauntlet/current_dist");
const root = existsSync(frozen) ? realpathSync(frozen) : resolve(appDir, "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".glb": "model/gltf-binary" };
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
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] });
const videoDir = process.argv[4] ? resolve(process.argv[4]) : null;
const size = videoDir ? { width: 1728, height: 1117 } : { width: 1600, height: 900 };
const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(videoDir ? { recordVideo: { dir: videoDir, size } } : {}) });
const page = await context.newPage();
const view = () =>
  page.evaluate(() => {
    const s = window.__trainer.state();
    const ready = Object.fromEntries(Object.entries(s.commands ?? {}).map(([id, c]) => [id, c.usable ? "ready" : c.reason + (c.cooldown.remaining > 0 ? " " + c.cooldown.remaining.toFixed(1) + "s" : "")]));
    return {
      t: Number(s.t?.toFixed(2)),
      phase: s.phase,
      stance: s.stance,
      rage: Number(s.rage?.toFixed(1)),
      gcd: Number(s.gcd?.remaining.toFixed(2)),
      heroicStrikeQueued: s.heroicStrikeQueued,
      overpowerWindow: Number(s.overpowerWindow?.toFixed(2)),
      inExecute: s.inExecute,
      onScreenLog: [...document.querySelectorAll(".log > *")].map((e) => e.textContent),
      commands: ready,
    };
  });
try {
  for (const step of steps) {
    if (step.do === "open") {
      await page.goto("http://127.0.0.1:" + server.address().port + "/" + (step.query ?? "?duration=120"));
      await page.evaluate(() => window.__trainer.ready);
      await page.waitForTimeout(800);
    } else if (step.do === "wait") {
      await page.waitForTimeout(step.ms);
      continue;
    } else if (step.do === "viewport") {
      await page.setViewportSize({ width: step.w, height: step.h });
      await page.waitForTimeout(400);
    } else if (step.do === "start") {
      await page.evaluate(([m, s]) => window.__trainer.start(m, s), [step.mode ?? "manual", step.seed ?? 1]);
      if (step.skipPrepull) {
        for (let i = 0; i < 20; i++) {
          await page.evaluate(() => window.__trainer.fastForward(0.02));
          if (await page.evaluate(() => window.__trainer.state()?.phase === "fight")) break;
          await page.waitForTimeout(50);
        }
      }
    } else if (step.do === "ff") {
      await page.evaluate((s) => window.__trainer.fastForward(s), step.s);
    } else if (step.do === "key") {
      await page.evaluate((k) => window.__trainer.pressKey(k), step.k);
    } else if (step.do === "realkey") {
      await page.keyboard.press(step.k);
    } else if (step.do === "keydown") {
      await page.keyboard.down(step.k);
      continue;
    } else if (step.do === "keyup") {
      await page.keyboard.up(step.k);
      continue;
    } else if (step.do === "mouse") {
      if (step.action === "move") await page.mouse.move(step.x, step.y, { steps: step.steps ?? 1 });
      else if (step.action === "down") await page.mouse.down({ button: step.button ?? "left" });
      else if (step.action === "up") await page.mouse.up({ button: step.button ?? "left" });
      else if (step.action === "wheel") await page.mouse.wheel(0, step.dy);
      continue;
    } else if (step.do === "frames") {
      const dir = resolve(step.dir);
      mkdirSync(dir, { recursive: true });
      await page.evaluate(() => window.__trainer.freeze(true));
      const times = [];
      for (let i = 0; i < step.count; i++) {
        await page.evaluate((dt) => window.__trainer.fastForward(dt), step.dt);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        times.push(await page.evaluate(() => window.__trainer.state()?.t ?? null));
        await page.screenshot({ path: resolve(dir, (step.prefix ?? "f") + "_" + String(i + 1).padStart(4, "0") + ".jpg"), type: "jpeg", quality: step.quality ?? 90, ...(step.clip ? { clip: step.clip } : {}) });
      }
      console.log(JSON.stringify({ step, frames: step.count, fightTimes: times }));
      continue;
    } else if (step.do === "shot") {
      await page.waitForTimeout(300);
      await page.screenshot({ path: resolve(step.path) });
    } else if (step.do === "report") {
      console.log(JSON.stringify({ step, report: await page.evaluate(() => window.__trainer.report()) }));
      continue;
    } else if (step.do === "eval") {
      console.log(JSON.stringify({ step, value: await page.evaluate(step.js) }));
      continue;
    }
    if (step.quiet) continue;
    await page.waitForTimeout(60);
    console.log(JSON.stringify({ step, after: await view() }));
  }
} finally {
  const video = page.video();
  await context.close();
  if (video) console.log(JSON.stringify({ video: await video.path() }));
  await browser.close();
  server.close();
}
