const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { createHash } = require("node:crypto");
const { compileFunction } = require("node:vm");
const assert = require("node:assert/strict");

const root = process.cwd();
const proof = { passed: false, at: "entry", files: [], denied: [], permissions: [], manual: [], beforeInput: [] };
let app;
let stopping = false;

function finish(error) {
  if (stopping) return;
  stopping = true;
  if (error) proof.failure = String(error.message ?? error).replaceAll(root, "<private>").slice(0, 500);
  else proof.passed = true;
  try {
    if (process.env.DESKTOP_PROBE === root) fs.writeFileSync(path.join(root, "evidence.json"), JSON.stringify(proof));
  } finally {
    const code = error ? 1 : 0;
    if (app) app.exit(code);
    else process.exit(code);
  }
}

process.on("uncaughtException", finish);
process.on("unhandledRejection", finish);
setTimeout(() => finish(Error("renderer watchdog")), 128000);

function run() {
  assert.equal(process.env.DESKTOP_PROBE, root);
  assert.equal(path.dirname(root), path.resolve(__dirname, "../../rounds/r5/desktop"));
  assert.match(path.basename(root), /^p-[\w-]+$/);
  const electron = require("electron");
  app = electron.app;
  app.setActivationPolicy("prohibited");
  assert.equal(app.isReady(), false);
  assert.equal(process.platform, "darwin");
  const meta = JSON.parse(fs.readFileSync(path.join(root, "verified.json")));
  assert.equal(process.versions.electron, meta.electron);
  proof.at = "private paths";
  for (const name of ["home", "appData", "userData", "sessionData", "temp", "logs", "crashDumps"]) {
    const dir = path.join(root, name);
    app.setPath(name, dir);
    assert.equal(path.resolve(app.getPath(name)), dir);
  }
  for (const name of ["remote-debugging-port", "remote-debugging-pipe", "inspect", "no-sandbox"]) {
    assert.equal(app.commandLine.hasSwitch(name), false, name);
  }
  assert.ok(app.commandLine.hasSwitch("mute-audio"));
  app.enableSandbox();
  const launcher = path.join(root, "app/electron");
  const dist = path.join(root, "app/dist");
  const main = path.join(launcher, "main.cjs");
  const { WebContentsView, session, net, protocol, BaseWindow } = electron;
  const views = [];
  const checkedFile = (url) => {
    const file = fileURLToPath(url);
    assert.ok(file.startsWith(dist + path.sep));
    assert.equal(fs.realpathSync(file), file);
    return file;
  };
  const offline = {
    fetch(url) {
      const file = checkedFile(url);
      proof.files.push(path.relative(dist, file));
      return net.fetch(url);
    },
  };
  const menu = {
    buildFromTemplate: (rows) => rows,
    setApplicationMenu(rows) {
      proof.menuTemplate = rows.flatMap((row) => row.submenu.map((item) => item.accelerator));
    },
  };
  const guard = () => {
    assert.equal(BaseWindow.getAllWindows().length, 0, "native window created");
    const current = session.defaultSession;
    current.enableNetworkEmulation({ offline: true });
    current.setPermissionCheckHandler(() => false);
    current.setPermissionRequestHandler((_, permission, decide) => {
      proof.permissions.push(permission);
      decide(false);
    });
    current.setDevicePermissionHandler(() => false);
    current.on("will-download", (event) => event.preventDefault());
    current.webRequest.onBeforeRequest((details, respond) => {
      let permit = false;
      const url = new URL(details.url);
      if (url.protocol === "trainer:") permit = url.host === "local";
      else if (url.protocol === "file:") permit = Boolean(checkedFile(url));
      else if (["blob:", "data:", "about:"].includes(url.protocol)) permit = true;
      if (!permit) proof.denied.push(url.protocol);
      respond({ cancel: !permit });
    });
    proof.guard = { ports: false, offline: true, permissionPolicy: "deny", activation: "prohibited" };
  };
  app.once("ready", guard);
  app.on("browser-window-created", () => finish(Error("unexpected BrowserWindow")));
  app.on("web-contents-created", (_, contents) => {
    contents.setAudioMuted(true);
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.on("preload-error", () => finish(Error("preload failed")));
    contents.on("render-process-gone", (_, details) => finish(Error("renderer exited " + details.reason)));
  });
  class Detached {
    static getAllWindows() {
      return views;
    }
    constructor({ width, height, webPreferences }) {
      proof.at = "detached WebContentsView";
      assert.ok(proof.guard);
      assert.equal(views.length, 0);
      assert.equal(webPreferences.sandbox, true);
      assert.equal(webPreferences.contextIsolation, true);
      assert.equal(webPreferences.nodeIntegration, false);
      assert.equal(webPreferences.preload, path.join(launcher, "preload.cjs"));
      this.view = new WebContentsView({
        webPreferences: { ...webPreferences, backgroundThrottling: false, offscreen: true },
      });
      views.push(this);
      this.view.setBounds({ x: 0, y: 0, width, height });
      this.webContents = this.view.webContents;
      const wc = this.webContents;
      assert.equal(electron.BrowserWindow.fromWebContents(wc), null);
      assert.ok(wc.isAudioMuted());
      proof.renderer = {
        width, height, offscreen: wc.isOffscreen(), detached: true,
        electron: process.versions.electron, chrome: process.versions.chrome, muted: wc.isAudioMuted(),
      };
      wc.ipc.on("trainer:manual-controls", (event, enabled) => {
        proof.manual.push({ enabled, main: event.senderFrame === wc.mainFrame });
      });
      wc.on("before-input-event", (_, input) => {
        if (input.type === "keyDown") proof.beforeInput.push([input.code, input.meta, input.alt]);
      });
    }
    async loadURL(url) {
      proof.at = "trainer protocol";
      assert.equal(url, "trainer://local/index.html");
      const wc = this.webContents;
      const errors = proof.errors = [];
      wc.on("console-message", (details) => {
        if (details.level === "error") errors.push(details.message.replaceAll(root, "<private>").slice(0, 180));
      });
      await wc.loadURL(url);
      assert.equal(wc.getURL(), url);
      wc.debugger.attach("1.3");
      const send = (name, args) => wc.debugger.sendCommand(name, args);
      await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
      await require("./session.cjs").exercise(send, proof);
      proof.at = "exit checks";
      assert.ok(wc.isAudioMuted());
      assert.equal(electron.BrowserWindow.fromWebContents(wc), null);
      proof.nativeWindows = BaseWindow.getAllWindows().length;
      assert.equal(proof.nativeWindows, 0);
      assert.deepEqual(proof.denied, []);
      assert.deepEqual(proof.permissions, []);
      assert.deepEqual(errors, []);
      for (const asset of ["index.html", "engine/forever_trainer_engine_bg.wasm", "profile/profile.json", "assets/manifest.json"]) {
        assert.ok(proof.files.includes(asset), asset);
      }
      assert.ok(proof.manual.some((row) => row.main && row.enabled === true));
      assert.deepEqual(proof.manual.at(-1), { enabled: false, main: true });
      wc.debugger.detach();
      proof.at = "complete";
      finish();
    }
  }
  proof.at = "frozen launcher";
  for (const [name, hash] of Object.entries(meta.launcher)) {
    assert.equal(createHash("sha256").update(fs.readFileSync(path.join(launcher, name))).digest("hex"), hash);
  }
  const modules = new Map([
    ["electron", { app, protocol, net: offline, BrowserWindow: Detached, Menu: menu }],
    ["node:path", path],
    ["node:url", require("node:url")],
    ["./shortcuts.cjs", require(path.join(launcher, "shortcuts.cjs"))],
  ]);
  compileFunction(fs.readFileSync(main, "utf8"), ["require", "__dirname"], { filename: main })((name) => {
    assert.ok(modules.has(name), "unexpected launcher module");
    return modules.get(name);
  }, launcher);
}

try {
  run();
} catch (error) {
  finish(error);
}
