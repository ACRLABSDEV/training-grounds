import type { Profile } from "../../../contracts/profile";
import type { Stance } from "../../../contracts/engine";
import type { LookInput } from "../../../contracts/scene";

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

const physical: Record<string, string> = {
  Minus: "-", Equal: "=", Backquote: "`", Space: "SPACE", NumLock: "NUMLOCK", Escape: "ESCAPE",
};
for (const digit of "0123456789") physical["Digit" + digit] = digit;
for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") physical["Key" + letter] = letter;

function baseKey(code: string) {
  return physical[code] ?? (/^F\d{1,2}$/.test(code) ? code : undefined);
}

export function keyName(e: Modifiers & Pick<KeyboardEvent, "code" | "repeat">) {
  if (e.repeat) return null;
  const key = baseKey(e.code);
  return key ? modified(e, key) : null;
}

export function wheelName(e: Modifiers & Pick<WheelEvent, "deltaX" | "deltaY">) {
  const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0);
  return delta ? modified(e, delta < 0 ? "MOUSEWHEELUP" : "MOUSEWHEELDOWN") : null;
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

export interface PhysicalInput {
  before(time: number, drag?: boolean): void;
  bound(key: string): boolean;
  movement?(key: string): boolean;
  release(key: string): void;
  mouse(input: LookInput): void;
  cursor?(x: number, y: number): void;
  click?(button: 0 | 2): void;
  cancel(): void;
}

function editing(e: Event) {
  return (e.target as Element | null)?.closest?.("input,textarea,select,[contenteditable]");
}

export function capture(
  active: () => boolean,
  press: (name: string) => void,
  target: Window = window,
  input?: PhysicalInput | (() => void),
) {
  const controls = typeof input === "object" ? input : undefined;
  const doc = target.document;
  let left = false;
  let right = false;
  let click: 0 | 2 | undefined;
  let lock: Element | null = null;
  let locked = false;
  function before(e: Event, drag = false) {
    if (e.isTrusted) controls?.before(e.timeStamp, drag);
    return active();
  }
  function unlock() {
    if (lock && doc?.pointerLockElement === lock) doc.exitPointerLock();
    locked = false;
  }
  function clear() {
    left = right = false;
    click = undefined;
    unlock();
  }
  function cancel(e: Event) {
    clear();
    if (!active() || !before(e)) return;
    if (typeof input === "function") input();
    else controls?.cancel();
  }
  function drag(dx = 0, dy = 0) {
    controls?.mouse({ left, right, dx, dy });
    if (!left && !right) unlock();
  }
  doc?.addEventListener("pointerlockchange", () => {
    if (lock && doc.pointerLockElement === lock) {
      locked = true;
      if (!active() || (!left && !right)) unlock();
    } else if (locked) {
      locked = false;
      left = right = false;
      click = undefined;
      if (active()) drag();
    }
  });
  doc?.addEventListener("visibilitychange", (e) => {
    if (doc.hidden) cancel(e);
  });
  target.addEventListener("blur", cancel);
  target.addEventListener("pagehide", cancel);
  target.addEventListener("pointercancel", (e) => {
    if (!left && !right) return;
    left = right = false;
    click = undefined;
    if (active() && before(e)) drag();
  });
  target.addEventListener("keyup", (e) => {
    const key = baseKey(e.code);
    if (!active() || !key || !before(e)) return;
    if (key === "W" && typeof input === "function") input();
    else controls?.release(key);
  }, true);
  target.addEventListener("keydown", (e) => {
    if (!active() || e.isComposing) return;
    const surface = e.target as Element | null;
    const key = keyName(e);
    const panel = surface?.closest?.<HTMLElement>(".trainer-sound[role=dialog]");
    if (editing(e)) {
      if (!panel || !key || !controls?.movement?.(key) || e.ctrlKey || e.metaKey || e.altKey) return;
      panel.focus({ preventScroll: true });
    }
    if (e.code === "Space" || e.code === "Escape") {
      if (surface?.closest?.("button:not(.action),a,[role=button],[role=switch],[role=slider]")) return;
      if (e.code === "Escape" && (left || right || doc?.pointerLockElement ||
          doc?.querySelector?.('[role="dialog"],[role="listbox"],[aria-modal="true"]'))) return;
    }
    if (key || e.repeat && baseKey(e.code)) e.preventDefault();
    if (!key || !before(e)) return;
    if (panel) e.stopPropagation();
    press(key);
  }, true);
  target.addEventListener(
    "wheel",
    (e) => {
      if (!active() || editing(e)) return;
      const key = wheelName(e);
      if (!key) return;
      e.preventDefault();
      if (before(e)) press(key);
    },
    { passive: false },
  );
  target.addEventListener("mousedown", (e) => {
    if (!active() || editing(e)) return;
    if (left || right) click = undefined;
    else controls?.cursor?.(e.clientX, e.clientY);
    const key = modified(e, "BUTTON" + ([1, 3, 2][e.button] ?? e.button + 1));
    if (e.button === 1 || controls?.bound(key)) {
      e.preventDefault();
      if (before(e)) press(key);
      return;
    }
    if (!controls || (e.button !== 0 && e.button !== 2)) return;
    const surface = e.target as Element | null;
    if (!left && !right && surface?.closest?.("button,a,[role=button]")) return;
    e.preventDefault();
    if (!before(e)) return;
    if (!left && !right) click = e.button;
    if (!left && !right && e.isTrusted && surface?.requestPointerLock) {
      lock = surface;
      surface.requestPointerLock()?.catch(() => {});
    }
    if (e.button === 0) left = true;
    else right = true;
    drag();
  });
  target.addEventListener("mouseup", (e) => {
    if (!active() || !before(e)) return;
    controls?.release("BUTTON" + ([1, 3, 2][e.button] ?? e.button + 1));
    if (e.button === 0 && left) left = false;
    else if (e.button === 2 && right) right = false;
    else return;
    drag();
    if (click === e.button) controls?.click?.(click);
    click = undefined;
  });
  target.addEventListener("mousemove", (e) => {
    if (!active()) return;
    if (!left && !right) return controls?.cursor?.(e.clientX, e.clientY);
    if (!before(e, true)) return;
    if (e.movementX || e.movementY) click = undefined;
    if (e.isTrusted && !(e.buttons & 3)) {
      left = right = false;
      click = undefined;
      drag();
    } else drag(e.movementX, e.movementY);
  });
  target.addEventListener("contextmenu", (e) => {
    if (active() && !editing(e)) e.preventDefault();
  });
  return clear;
}
