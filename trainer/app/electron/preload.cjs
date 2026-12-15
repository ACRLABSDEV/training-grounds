const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("trainerManualControls", (enabled) => {
  ipcRenderer.send("trainer:manual-controls", enabled === true);
});
