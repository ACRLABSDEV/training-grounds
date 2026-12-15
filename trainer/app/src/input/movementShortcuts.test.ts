import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { expect, it, vi } from "vitest";

const { routeShortcuts } = createRequire(import.meta.url)("../../electron/shortcuts.cjs");

it("reserves Cmd/Ctrl Q for turning only in manual play, without consuming page key events", () => {
  const contents = Object.assign(new EventEmitter(), {
    ipc: new EventEmitter(),
    mainFrame: {},
    setIgnoreMenuShortcuts: vi.fn(),
  });
  routeShortcuts(contents);
  const event = { preventDefault: vi.fn() };
  const key = (code: string, mods: object = {}, type = "keyDown") =>
    contents.emit("before-input-event", event, { code, type, ...mods });
  const mode = (enabled: unknown, senderFrame = contents.mainFrame) =>
    contents.ipc.emit("trainer:manual-controls", { senderFrame }, enabled);
  mode(true, {});
  key("KeyQ", { meta: true });
  expect(contents.setIgnoreMenuShortcuts).not.toHaveBeenCalled();
  for (const mods of [{ meta: true }, { control: true }]) {
    mode(true);
    key("KeyQ", mods);
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(true);
    key("KeyQ", mods, "keyUp");
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(false);
    key("KeyQ", mods);
    key("KeyR", { ...mods, shift: true });
    expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(false);
    for (const end of [() => mode(false), () => mode("true"), () => contents.emit("did-start-loading"),
      () => contents.emit("render-process-gone")]) {
      mode(true);
      key("KeyQ", mods);
      end();
      key("KeyQ", mods);
      expect(contents.setIgnoreMenuShortcuts).toHaveBeenLastCalledWith(false);
    }
  }
  expect(event.preventDefault).not.toHaveBeenCalled();
});
