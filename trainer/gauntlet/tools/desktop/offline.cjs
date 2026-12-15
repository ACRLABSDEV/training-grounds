const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { app, BaseWindow, session } = require("electron");
const { home, headers, policy } = require("./network.cjs");

const root = process.cwd();
const status = {
  views: 0, guarded: false, sandboxed: false, activeBeforeLoad: false, requests: {}, blocked: [],
  policyHeaders: 0, navigations: 0, nativeWindows: 0, origin: home,
};
const track = () => fs.writeFileSync(path.join(root, "network.json"), JSON.stringify(status));
function block(reason) {
  status.blocked.push(reason);
  track();
}

function install() {
  assert.equal(root, process.env.DESKTOP_PROBE);
  assert.equal(path.dirname(root), path.resolve(__dirname, "../../rounds/r5/desktop"));
  assert.match(path.basename(root), /^p-[\w-]+$/);
  assert.equal(app.isReady(), false);
  const metadata = JSON.parse(fs.readFileSync(path.join(root, "verified.json")));
  assert.equal(metadata.mode, "detached-offline");
  for (const name of metadata.requiredSwitches) assert.ok(app.commandLine.hasSwitch(name), name);
  for (const name of ["no-sandbox", "disable-web-security", "disable-gpu-sandbox", "remote-debugging-port",
    "remote-debugging-pipe", "remote-debugging-address", "inspect", "inspect-brk", "inspect-port"]) {
    assert.equal(app.commandLine.hasSwitch(name), false, name);
  }
  assert.equal(app.commandLine.getSwitchValue("host-resolver-rules"), "MAP * ~NOTFOUND");
  const rules = policy(path.join(root, "app/dist"), metadata.inventory);
  const bound = new WeakSet();
  function guard(current) {
    current.enableNetworkEmulation({ offline: true });
    current.setPermissionCheckHandler(() => false);
    current.setPermissionRequestHandler((_, permission, decide) => {
      decide(false);
      block("permission " + permission);
    });
    current.setDevicePermissionHandler(() => false);
    current.setDisplayMediaRequestHandler((_, decide) => {
      decide(null);
      block("display media");
    });
    current.webRequest.onBeforeRequest((details, respond) => {
      const kind = rules.classify(details);
      if (kind === null) {
        respond({ cancel: true });
        block("request " + details.resourceType);
        return;
      }
      status.requests[kind] = (status.requests[kind] ?? 0) + 1;
      respond({ cancel: false });
    });
    current.webRequest.onHeadersReceived((details, respond) => {
      if (rules.index.has(details.url)) {
        status.policyHeaders++;
        respond({ responseHeaders: { ...details.responseHeaders, ...headers } });
      } else respond({});
    });
    if (!bound.has(current)) {
      bound.add(current);
      current.setSpellCheckerEnabled(false);
      current.on("will-download", (event) => {
        event.preventDefault();
        block("download");
      });
    }
  }
  app.on("session-created", guard);
  app.on("web-contents-created", (_, contents) => {
    guard(contents.session);
    status.views++;
    status.activeBeforeLoad = contents.getURL() === "" || contents.getURL() === "about:blank";
    assert.equal(status.views, 1);
    assert.ok(status.activeBeforeLoad);
    assert.equal(contents.session, session.defaultSession);
    assert.equal(BaseWindow.getAllWindows().length, 0);
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const name of ["will-frame-navigate", "will-redirect", "will-attach-webview"]) {
      contents.on(name, (event) => {
        event.preventDefault();
        block(name);
      });
    }
    contents.on("did-start-navigation", (details) => {
      status.navigations++;
      assert.equal(details.url, home);
      assert.equal(status.navigations, 1);
      assert.ok(details.isMainFrame);
      track();
    });
    contents.once("dom-ready", () => {
      const metric = app.getAppMetrics().find((item) => item.pid === contents.getOSProcessId());
      status.sandboxed = metric?.sandboxed === true;
      status.processType = metric?.type;
      status.nativeWindows = BaseWindow.getAllWindows().length;
      track();
      assert.ok(status.sandboxed, "renderer sandbox unconfirmed");
      assert.equal(status.nativeWindows, 0);
    });
    contents.ipc.on("trainer:manual-controls", () => track());
    track();
  });
  require("./renderer.cjs");
  app.once("ready", () => {
    guard(session.defaultSession);
    status.guarded = true;
    track();
  });
}

try {
  install();
} catch (err) {
  if (process.env.DESKTOP_PROBE === root) block(String(err.message).replaceAll(root, "<private>").slice(0, 200));
  app.exit(1);
}
