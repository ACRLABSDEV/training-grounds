function routeShortcuts(contents) {
  let playing = false;
  function setPlaying(enabled) {
    playing = enabled;
    if (!playing) contents.setIgnoreMenuShortcuts(false);
  }
  contents.ipc.on("trainer:manual-controls", (event, enabled) => {
    if (event.senderFrame === contents.mainFrame) setPlaying(enabled === true);
  });
  contents.on("did-start-loading", () => setPlaying(false));
  contents.on("render-process-gone", () => setPlaying(false));
  contents.on("before-input-event", (_, input) => {
    if (!playing) return;
    const quit = input.code === "KeyQ" && (input.meta || input.control);
    contents.setIgnoreMenuShortcuts(quit && input.type === "keyDown");
  });
}

module.exports = { routeShortcuts };
