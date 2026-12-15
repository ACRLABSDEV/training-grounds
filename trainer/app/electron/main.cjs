const { app, BrowserWindow, Menu, net, protocol } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { routeShortcuts } = require("./shortcuts.cjs");

app.commandLine.appendSwitch("force_high_performance_gpu");

protocol.registerSchemesAsPrivileged([
  { scheme: "trainer", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function openWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#101418",
    webPreferences: {
      backgroundThrottling: false,
      sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, "preload.cjs"),
    },
  });
  routeShortcuts(win.webContents);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadURL(process.env.TRAINER_DEV_URL || "trainer://local/index.html");
}

app.whenReady().then(() => {
  const root = path.resolve(__dirname, "../dist");
  protocol.handle("trainer", (request) => {
    const url = new URL(request.url);
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
    if (url.host !== "local" || !file.startsWith(root + path.sep))
      return new Response(null, { status: 403 });
    return net.fetch(pathToFileURL(file).href).catch(() => new Response(null, { status: 404 }));
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Fury",
        submenu: [
          { label: "Reload", accelerator: "CmdOrCtrl+Shift+R", click: (_, win) => win?.reload() },
          { role: "quit", accelerator: "CmdOrCtrl+Q" },
        ],
      },
    ]),
  );
  openWindow();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) openWindow();
  });
});
app.on("window-all-closed", () => app.quit());
