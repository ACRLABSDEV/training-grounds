const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { compileFunction } = require("node:vm");
const { EventEmitter } = require("node:events");
const { createHash } = require("node:crypto");

async function check() {
  const base = process.cwd();
  assert.equal(base, process.env.DESKTOP_PROBE);
  assert.equal(process.env.TRAINER_DEV_URL, undefined);
  assert.equal(process.versions.electron, undefined);
  const launcher = path.join(base, "app/electron");
  const dist = path.join(base, "app/dist");
  const pin = JSON.parse(fs.readFileSync(path.join(base, "verified.json")));
  const record = fs.readFileSync(path.join(__dirname, "../../rounds/r5", pin.freeze, "freeze.json"));
  const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
  assert.equal(digest(record), pin.sha256);
  const { outputs } = JSON.parse(record);
  const app = new EventEmitter();
  const wc = Object.assign(new EventEmitter(), { mainFrame: {}, ipc: new EventEmitter() });
  const observation = { runtime: "Node with in-process Electron API stand-ins", routed: [], shortcuts: [] };
  let windowOptions, url, openHandler, handler, scheme, menu, send, ignored;
  wc.setWindowOpenHandler = (callback) => { openHandler = callback; };
  wc.setIgnoreMenuShortcuts = (value) => { ignored = value; };
  app.whenReady = async () => {};
  const api = {
    app,
    BrowserWindow: class {
      constructor(options) {
        windowOptions = options;
        this.webContents = wc;
      }
      loadURL(value) { url = value; }
    },
    Menu: {
      buildFromTemplate: (rows) => rows,
      setApplicationMenu(rows) { menu = rows; },
    },
    net: {
      async fetch(url) {
        const name = fileURLToPath(url);
        assert.ok(name.startsWith(dist + path.sep));
        return new Response(await fs.promises.readFile(name));
      },
    },
    protocol: {
      registerSchemesAsPrivileged(rows) { scheme = rows; },
      handle(name, callback) { assert.equal(name, "trainer"); handler = callback; },
    },
    contextBridge: {
      exposeInMainWorld(name, callback) { assert.equal(name, "trainerManualControls"); send = callback; },
    },
    ipcRenderer: {
      send(channel, value) {
        assert.equal(channel, "trainer:manual-controls");
        assert.equal(typeof value, "boolean");
        wc.ipc.emit(channel, { senderFrame: wc.mainFrame }, value);
      },
    },
  };
  const modules = new Map([
    ["electron", api], ["node:path", path], ["node:url", require("node:url")],
    ["./shortcuts.cjs", require(path.join(launcher, "shortcuts.cjs"))],
  ]);
  for (const name of ["main.cjs", "preload.cjs"]) {
    const file = path.join(launcher, name);
    const source = fs.readFileSync(file, "utf8");
    assert.equal(digest(source), pin.launcher[name]);
    compileFunction(source, ["require", "__dirname"], { filename: file })((dep) => {
      assert.ok(modules.has(dep));
      return modules.get(dep);
    }, launcher);
    await Promise.resolve();
  }
  assert.equal(url, "trainer://local/index.html");
  assert.deepEqual(scheme, [{ scheme: "trainer", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
  assert.deepEqual(windowOptions.webPreferences, {
    sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(launcher, "preload.cjs"),
  });
  assert.deepEqual(openHandler(), { action: "deny" });
  const menuKeys = observation.menuKeys = menu.flatMap((row) => row.submenu.map((item) => item.accelerator));
  assert.deepEqual(menuKeys, ["CmdOrCtrl+Shift+R", "CmdOrCtrl+Q"]);
  async function route(name) {
    const res = await handler({ url: "trainer://local/" + name });
    assert.equal(res.status, 200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.equal(digest(bytes), outputs["dist/" + name]);
    observation.routed.push({ name, bytes: bytes.length });
    return bytes;
  }
  const index = new TextDecoder().decode(await route("index.html"));
  const js = /<script[^>]+src="(?:\.?\/)?([^"]+\.js)"/.exec(index)[1];
  await route(js);
  const profile = JSON.parse(new TextDecoder().decode(await route("profile/profile.json")));
  assert.equal(profile.capturedAt, pin.profileCapturedAt);
  assert.deepEqual(["1", "2", "3"].map((n) => profile.binds.find((row) => row.key === "META-" + n).command),
    ["MULTIACTIONBAR2BUTTON1", "MULTIACTIONBAR2BUTTON2", "MULTIACTIONBAR2BUTTON3"]);
  assert.deepEqual(["49", "50", "51"].map((i) => profile.slots[i].name), ["Battle Stance", "DefShield", "ZerkDual"]);
  await route("assets/manifest.json");
  await route("engine/forever_trainer_engine.js");
  assert.ok(WebAssembly.validate(await route("engine/forever_trainer_engine_bg.wasm")));
  assert.equal((await handler({ url: "trainer://local/unavailable.html" })).status, 404);
  assert.equal((await handler({ url: "trainer://other/index.html" })).status, 403);
  function key(label, code, flag, expected, type = "keyDown") {
    ignored = null;
    wc.emit("before-input-event", {}, { type, code, [flag]: true });
    assert.equal(ignored, expected, label);
    observation.shortcuts.push({ label, ignoreMenu: ignored });
  }
  key("before manual play", "KeyQ", "meta", null);
  wc.ipc.emit("trainer:manual-controls", { senderFrame: {} }, true);
  key("different frame", "KeyQ", "meta", null);
  send("true");
  key("nonboolean ignored", "KeyQ", "meta", null);
  send(true);
  for (const digit of ["1", "2", "3"]) key("Command+" + digit, "Digit" + digit, "meta", false);
  key("Command+Q down", "KeyQ", "meta", true);
  key("Command+Q up", "KeyQ", "meta", false, "keyUp");
  key("Control+Q down", "KeyQ", "control", true);
  key("Command+R", "KeyR", "meta", false);
  send(false);
  assert.equal(ignored, false);
  key("after manual play", "KeyQ", "meta", null);
  for (const event of ["did-start-loading", "render-process-gone"]) {
    send(true);
    key("armed", "KeyQ", "meta", true);
    wc.emit(event);
    assert.equal(ignored, false);
    key(event, "KeyQ", "meta", null);
  }
  console.log(JSON.stringify(observation));
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
