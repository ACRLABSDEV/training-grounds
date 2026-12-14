import type { Profile } from "../../../contracts/profile";
import type { Stance } from "../../../contracts/engine";

type Modifiers = Pick<KeyboardEvent, "altKey" | "ctrlKey" | "shiftKey" | "metaKey">;
function modified(e: Modifiers, key: string) {
  return (
    (e.altKey ? "ALT-" : "") +
    (e.ctrlKey ? "CTRL-" : "") +
    (e.shiftKey ? "SHIFT-" : "") +
    (e.metaKey ? "META-" : "") +
    key
  );
}

export function keyName(e: Modifiers & Pick<KeyboardEvent, "code" | "repeat">) {
  if (e.repeat) return null;
  const key =
    ({ Minus: "-", Equal: "=", Backquote: "`" } as Record<string, string>)[e.code] ??
    /^(?:Digit(\d)|Key([A-Z]))$/.exec(e.code)?.slice(1).find(Boolean);
  return key ? modified(e, key) : null;
}

export function slotNumber(command: string, pages: Profile["stancePages"], stance: Stance) {
  const match = /^(?:ACTION|MULTIACTIONBAR([1-7]))BUTTON([1-9]|1[012])$/.exec(command);
  if (!match) return null;
  const first = match[1] ? [0, 61, 49, 25, 37, 145, 157, 169][Number(match[1])] : pages[stance];
  return first + Number(match[2]) - 1;
}

export function shortKey(key: string) {
  return key
    .replace("ALT-", "⌥")
    .replace("CTRL-", "⌃")
    .replace("SHIFT-", "⇧")
    .replace("META-", "⌘")
    .replace("MOUSEWHEELUP", "↑")
    .replace("MOUSEWHEELDOWN", "↓")
    .replace("BUTTON3", "M3");
}

export function capture(
  active: () => boolean,
  press: (name: string) => void,
  target: Window = window,
  releaseForward?: () => void,
) {
  target.addEventListener("keyup", (e) => {
    if (active() && e.code === "KeyW") releaseForward?.();
  });
  target.addEventListener("blur", () => releaseForward?.());
  target.addEventListener("keydown", (e) => {
    if (!active()) return;
    const key = keyName(e);
    if (key) press(key);
    if (key || e.repeat) e.preventDefault();
  });
  target.addEventListener(
    "wheel",
    (e) => {
      if (!active() || !e.deltaY) return;
      e.preventDefault();
      press(modified(e, e.deltaY < 0 ? "MOUSEWHEELUP" : "MOUSEWHEELDOWN"));
    },
    { passive: false },
  );
  target.addEventListener("mousedown", (e) => {
    if (active() && e.button === 1) {
      e.preventDefault();
      press(modified(e, "BUTTON3"));
    }
  });
}
