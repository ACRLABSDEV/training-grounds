const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { setTimeout: pause } = require("node:timers/promises");
const { app, BaseWindow, session } = require("electron");
const { home, headers, policy } = require("./network.cjs");

const root = process.cwd();
const meta = JSON.parse(fs.readFileSync(path.join(root, "verified.json")));
const mode = meta.scenario;
const pacing = path.resolve(__dirname, "../pacing");
const { width, height, scale } = meta.display;
const status = {
  passed: false, at: "bootstrap", mode, windowsCreated: 0, views: 0, blocked: [],
  navigations: 0, requests: {}, ipc: [], muted: false, sandboxed: false,
  electron: process.versions.electron, chromium: process.versions.chrome,
};
let finished = false;
let active = false;
let startMs;
let target;
let saved;
let measured;
let screen;

function persist() {
  fs.writeFileSync(path.join(root, "native.json"), JSON.stringify(status));
}

function finish(error) {
  if (finished) return;
  finished = true;
  if (error) status.failure = String(error.message ?? error).replaceAll(root, "<private>").slice(0, 400);
  else status.passed = true;
  try {
    persist();
  } finally {
    app.exit(error ? 1 : 0);
  }
}

const fail = (error) => finish(error || Error("benchmark failed"));
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
process.on("SIGTERM", () => fail(Error("reservation ended")));
process.on("SIGINT", () => fail(Error("interrupted")));

function verify(file, hash) {
  assert.equal(fs.realpathSync(file), file);
  assert.equal(createHash("sha256").update(fs.readFileSync(file)).digest("hex"), hash);
}

function reject(reason) {
  status.blocked.push(reason);
  fail(Error(reason));
}

function isolation() {
  const rules = policy(path.join(root, "app/dist"), meta.inventory);
  const known = new WeakSet();
  function guard(current) {
    if (known.has(current)) return;
    known.add(current);
    current.enableNetworkEmulation({ offline: true });
    current.setSpellCheckerEnabled(false);
    current.setPermissionCheckHandler(() => false);
    current.setDevicePermissionHandler(() => false);
    current.setPermissionRequestHandler((_, permission, respond) => {
      respond(false);
      reject("permission " + permission);
    });
    current.setDisplayMediaRequestHandler((_, respond) => {
      respond(null);
      reject("display media");
    });
    current.on("will-download", (event) => {
      event.preventDefault();
      reject("download");
    });
    current.webRequest.onBeforeRequest((details, respond) => {
      const kind = rules.classify(details);
      respond({ cancel: kind === null });
      if (!kind) return reject("blocked " + details.resourceType + " request");
      status.requests[kind] = (status.requests[kind] ?? 0) + 1;
    });
    current.webRequest.onHeadersReceived((details, respond) => {
      if (rules.index.has(details.url)) respond({ responseHeaders: { ...details.responseHeaders, ...headers } });
      else respond({});
    });
  }
  app.on("session-created", guard);
  app.once("ready", () => {
    screen = require("electron").screen;
    guard(session.defaultSession);
    if (meta.diagnostic) {
      assert.equal(mode, "smoke");
      const filePath = path.join(root, "diagnostic.cjs");
      verify(filePath, meta.diagnostic.preload);
      session.defaultSession.registerPreloadScript({ type: "frame", filePath, matches: [home] });
    }
  });
  app.on("web-contents-created", (_, wc) => {
    guard(wc.session);
    assert.equal(wc.session, session.defaultSession);
    assert.equal(++status.views, 1);
    assert.ok(["", "about:blank"].includes(wc.getURL()));
    assert.equal(wc.isOffscreen(), false);
    wc.setAudioMuted(true);
    status.muted = wc.isAudioMuted();
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const name of ["will-frame-navigate", "will-redirect", "will-attach-webview"]) {
      wc.on(name, (event) => {
        event.preventDefault();
        reject(name);
      });
    }
    wc.on("preload-error", () => fail(Error("preload failed")));
    wc.on("render-process-gone", (_, d) => fail(Error("renderer " + d.reason)));
    wc.on("did-fail-load", (_, code) => fail(Error("load failed " + code)));
    wc.on("did-start-navigation", (d) => {
      assert.equal(++status.navigations, 1);
      assert.equal(d.url, home);
      assert.ok(d.isMainFrame);
    });
    wc.ipc.on("trainer:manual-controls", (event, enabled) => {
      assert.equal(event.senderFrame, wc.mainFrame);
      status.ipc.push({ enabled, ms: performance.now() - startMs });
    });
  });
}

function dimensions() {
  const display = screen.getDisplayMatching(target.getBounds());
  return {
    display: { size: display.size, scale: display.scaleFactor, hz: display.displayFrequency, internal: display.internal },
    window: target.getSize(), content: target.getContentSize(), fullscreen: target.isSimpleFullScreen(),
    visible: target.isVisible(), focused: target.isFocused(), zoom: target.webContents.getZoomFactor(),
  };
}

function viewport() {
  const canvas = document.querySelector("#scene canvas");
  const rect = canvas?.getBoundingClientRect();
  const gl = canvas?.getContext("webgl2");
  return {
    size: [innerWidth, innerHeight], dpr: devicePixelRatio, focus: document.hasFocus(),
    visibility: document.visibilityState, css: [rect?.width, rect?.height],
    canvas: [canvas?.width, canvas?.height], buffer: [gl?.drawingBufferWidth, gl?.drawingBufferHeight],
  };
}

async function inspect(name) {
  const value = await target.webContents.executeJavaScript(
    "(async () => {await window.__trainer.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return (" + viewport + ")()})()",
  );
  status[name] = value;
  assert.deepEqual(value.size, [width, height]);
  assert.equal(value.dpr, scale);
  assert.deepEqual(value.css, [width, height]);
  assert.deepEqual(value.canvas, [width * scale, height * scale]);
  assert.deepEqual(value.buffer, value.canvas);
  assert.ok(value.focus && value.visibility === "visible");
}

function processData() {
  const metrics = app.getAppMetrics();
  const renderer = metrics.find((row) => row.pid === target.webContents.getOSProcessId());
  status.sandboxed = renderer?.sandboxed === true;
  assert.ok(status.sandboxed, "native renderer sandbox unconfirmed");
  return metrics.map((row) => ({
    type: row.type, cpuPercent: row.cpu.percentCPUUsage, cpuSeconds: row.cpu.cumulativeCPUUsage,
    memoryKB: row.memory.workingSetSize, sandboxed: row.sandboxed,
  }));
}

function save(value) {
  assert.ok(!saved && !finished);
  assert.equal(value.mode, mode);
  assert.equal(typeof value.passed, "boolean");
  saved = value;
  fs.writeFileSync(path.join(root, "benchmark.json"), JSON.stringify(value));
}

async function done() {
  status.at = "exit checks";
  if (meta.diagnostic) {
    const report = await target.webContents.executeJavaScript("window.__renderProbe.end()");
    assert.ok(report?.contextAt >= 0 && report.frames?.length > 0, "render probe missed WebGL");
    fs.writeFileSync(path.join(root, "diagnostic.json"), JSON.stringify(report));
  }
  await measured;
  await inspect("endViewport");
  status.verifiedDimensions = true;
  status.end = dimensions();
  status.after = processData();
  status.nativeWindows = BaseWindow.getAllWindows().length;
  assert.equal(status.nativeWindows, 1);
  assert.ok(status.end.fullscreen && status.end.focused && status.end.visible);
  assert.equal(target.webContents.getURL(), home);
  assert.ok(status.muted && target.webContents.isAudioMuted());
  assert.ok(status.navigations === 1 && status.views === 1 && status.blocked.length === 0);
  assert.ok(Object.keys(status.requests).length > 0, "request guard saw no requests");
  assert.ok(saved?.passed, "benchmark did not pass");
  status.at = "complete";
  finish();
}

async function begin() {
  status.at = "fullscreen";
  status.loadedMs = performance.now() - startMs;
  status.initial = dimensions();
  assert.deepEqual(status.initial.display.size, { width, height });
  assert.equal(status.initial.display.scale, scale);
  app.focus({ steal: true });
  target.focus();
  target.setSimpleFullScreen(true);
  for (let attempt = 0; attempt < 160; attempt++) {
    const d = status.start = dimensions();
    if (d.visible && d.focused && d.fullscreen && d.content[0] === width && d.content[1] === height) break;
    await pause(25);
  }
  assert.ok(status.start.visible && status.start.focused && status.start.fullscreen, "window failed to enter focused fullscreen");
  assert.deepEqual(status.start.content, [width, height]);
  assert.equal(status.start.zoom, 1);
  active = true;
  status.at = "observer";
  status.before = processData();
  status.gpu = app.getGPUFeatureStatus();
  status.nativeWindows = BaseWindow.getAllWindows().length;
  assert.equal(status.nativeWindows, 1);
  persist();
  measured = inspect("startViewport").catch(fail);
  const { run } = require(path.join(pacing, "benchmark.cjs"));
  await run({ app, target, root, screen, save, fail, done, startMs, mode });
  if (!finished) fail(Error("benchmark returned without completion"));
}

function launch() {
  assert.equal(process.platform, "darwin");
  assert.equal(root, process.env.DESKTOP_PROBE);
  assert.equal(path.dirname(root), path.resolve(__dirname, "../../rounds/r5/desktop"));
  assert.match(path.basename(root), /^p-[\w-]+$/);
  assert.equal(process.env.GAUNTLET_RESERVED, "1");
  assert.equal(meta.mode, "foreground-offline");
  assert.equal(meta.sha256, "853c7f8b1493910a459f917fa6cc1e73cc0c4bcc5cf07eed5e6b930c776aec06");
  assert.ok(meta.observer && ["smoke", "full"].includes(mode));
  assert.deepEqual([width, height, scale], [1728, 1117, 2]);
  assert.equal(process.versions.electron, meta.electron);
  assert.equal(app.isReady(), false);
  for (const name of ["home", "appData", "userData", "sessionData", "temp", "logs", "crashDumps"]) {
    const dir = path.join(root, name);
    app.setPath(name, dir);
    assert.equal(path.resolve(app.getPath(name)), dir);
  }
  for (const key of meta.requiredSwitches) assert.ok(app.commandLine.hasSwitch(key), key);
  for (const key of ["no-sandbox", "disable-web-security", "headless", "disable-gpu", "disable-gpu-sandbox",
    "force-device-scale-factor", "remote-debugging-port", "remote-debugging-pipe", "inspect", "mute-audio"]) {
    assert.equal(app.commandLine.hasSwitch(key), false, key);
  }
  assert.equal(app.commandLine.getSwitchValue("host-resolver-rules"), "MAP * ~NOTFOUND");
  app.enableSandbox();
  isolation();
  const folder = path.join(root, "app/electron");
  for (const [name, hash] of Object.entries(meta.launcher)) verify(path.join(folder, name), hash);
  for (const name of ["benchmark.cjs", "metrics.cjs", "observer.cjs", "route.cjs"]) {
    verify(path.join(pacing, name), meta.probe[name]);
  }
  app.on("browser-window-created", (_, win) => {
    assert.equal(++status.windowsCreated, 1);
    target = win;
    win.on("blur", () => { if (active) fail(Error("focus lost")); });
    win.on("closed", () => fail(Error("trainer closed")));
    win.webContents.once("did-finish-load", () => begin().catch(fail));
  });
  status.at = "archived launcher";
  setTimeout(() => fail(Error("benchmark watchdog")), 1000 * meta.timeout);
  startMs = performance.now();
  require(path.join(folder, "main.cjs"));
}

try {
  launch();
} catch (error) {
  fail(error);
}
