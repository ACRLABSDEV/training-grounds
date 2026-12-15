import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { MotionInput } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import type { LookInput } from "../../../contracts/scene";
import { capture } from "./binds";
import { movement, movementBinds } from "./movement";

const profile: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
const neutral = { forward: 0, strafe: 0, turn: 0 };
function hands(custom: Record<string, string> = {}) {
  const binds = structuredClone(profile.binds);
  for (const [key, command] of Object.entries(custom))
    binds.unshift({ key, command, slot: null, paged: false, origin: "bindings-file" });
  const moves: MotionInput[] = [];
  const drags: LookInput[] = [];
  const casts: string[] = [];
  const target = new EventTarget();
  let focused = "";
  const doc = Object.assign(new EventTarget(), { hidden: false, querySelector: () => focused === "dialog" });
  Object.assign(target, { document: doc, closest(selector: string) {
    return !!focused && selector.includes(focused) ? target : null;
  } });
  let yaw = 0;
  let active = true;
  const input = movement({ binds }, (next) => moves.push(next), (next) => {
    drags.push(next);
    yaw += next.dx * 0.005;
    return next.right ? yaw : undefined;
  });
  capture(() => active, (chord) => {
    if (!input.press(chord)) casts.push(chord);
  }, target as Window, {
    before() {},
    bound: (key) => binds.some((b) => b.key === key),
    release: input.release,
    mouse: input.mouse,
    cancel: input.reset,
  });
  const emit = (type: string, fields: object = {}) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
  return {
    emit, moves, drags, casts, state: input.state,
    focus(next: string) { focused = next; },
    down: (code: string, mods: object = {}) => emit("keydown", { code, ...mods }),
    up: (code: string, mods: object = {}) => emit("keyup", { code, ...mods }),
    hide() {
      doc.hidden = true;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    stop() { active = false; },
  };
}

it("keeps held movement when a modifier changes during a cast, ends it on physical keyup and jumps once per down", () => {
  const { down, up, state, moves, casts } = hands();
  expect(down("KeyW")).toBe(false);
  down("KeyA", { shiftKey: true });
  down("Digit1", { metaKey: true });
  down("Digit1", { metaKey: true, repeat: true });
  down("Digit2");
  down("Space");
  down("Space", { repeat: true });
  up("Digit2");
  expect(moves.filter((m) => m.jump)).toEqual([{ forward: 1, strafe: -1, turn: 0, jump: true }]);
  expect(casts).toEqual(["META-1", "2"]);
  expect(state()).toMatchObject({ forward: 1, strafe: -1, turn: 0 });
  up("KeyW", { metaKey: true });
  expect(moves.at(-1)).toEqual({ ...neutral, strafe: -1 });
  up("KeyA");
  expect(moves.at(-1)).toEqual(neutral);
});

it("uses the owner’s Q/E turn and A/D strafe with and without the right button", () => {
  const binds = movementBinds(profile);
  const { down, up, emit, state } = hands();
  for (const [key, direction] of [["Q", -1], ["E", 1], ["A", -1], ["D", 1]] as const) {
    expect(binds.find((bind) => bind.key === key)?.origin).toBe("owner-confirmed");
    const turns = key === "Q" || key === "E";
    down("Key" + key);
    expect(state()).toMatchObject({ strafe: turns ? 0 : direction, turn: turns ? direction : 0 });
    emit("mousedown", { button: 2 });
    expect(state()).toMatchObject({ strafe: direction, turn: 0 });
    emit("mouseup", { button: 2 });
    expect(state()).toMatchObject({ strafe: turns ? 0 : direction, turn: turns ? direction : 0 });
    up("Key" + key);
  }
});

it("gives saved binds and explicit clears priority over defaults, down to individual chords", () => {
  const actions = movementBinds(profile);
  expect(actions.find((entry) => entry.command === "TOGGLEAUTORUN")).toEqual({
    key: "\x60", command: "TOGGLEAUTORUN", origin: "saved",
  });
  expect(actions.find((entry) => entry.key === "W")?.origin).toBe("default");
  const { down, up, casts, state } = hands({
    Q: "ACTIONBUTTON5", A: "NONE", "SHIFT-W": "ACTIONBUTTON2", R: "MOVEFORWARD",
  });
  down("KeyQ");
  down("KeyA");
  down("KeyW", { shiftKey: true });
  expect(state()).toMatchObject(neutral);
  expect(casts).toEqual(["Q", "A", "SHIFT-W"]);
  down("KeyW");
  down("KeyR");
  up("KeyW");
  expect(state().forward).toBe(1);
  up("KeyR");
  expect(state().forward).toBe(0);
});

it("neutralizes opposing controls without losing the still-held key", () => {
  const { down, up, state } = hands();
  for (const key of "WSQEDA") down("Key" + key);
  expect(state()).toMatchObject(neutral);
  for (const key of "WEA") up("Key" + key);
  expect(state()).toMatchObject({ forward: -1, strafe: 1, turn: -1 });
  for (const key of "QSD") up("Key" + key);
  expect(state()).toMatchObject(neutral);
});

it("keeps gameplay across Sound popup focus and releases keys even when editing an input", () => {
  const { focus, down, up, state, casts, moves } = hands();
  focus("dialog");
  expect(down("KeyW")).toBe(false);
  expect(down("Escape")).toBe(true);
  down("Digit1", { metaKey: true });
  expect(casts).toEqual(["META-1"]);
  expect(state().forward).toBe(1);
  focus("input");
  expect(down("KeyQ")).toBe(true);
  expect(down("Digit2")).toBe(true);
  up("KeyW");
  expect(state()).toMatchObject(neutral);
  focus("button");
  expect(down("Space")).toBe(true);
  expect(moves.some((motion) => motion.jump)).toBe(false);
  up("Space");
  expect(down("KeyW")).toBe(false);
  expect(state().forward).toBe(1);
  up("KeyW");
  focus("");
  expect(down("Space")).toBe(false);
  expect(moves.filter((motion) => motion.jump)).toHaveLength(1);
  up("Space");
  down("KeyQ", { metaKey: true });
  expect(state()).toMatchObject({ ...neutral, turn: -1 });
  up("KeyQ");
  expect(state()).toMatchObject(neutral);
});

it("orbits, steers, strafes on a held turn, and runs on the second mouse edge in either order", () => {
  for (const [first, second] of [[0, 2], [2, 0]]) {
    const { emit, down, state, moves, drags } = hands();
    down("KeyE");
    emit("mousedown", { button: first });
    emit("mousemove", { movementX: 50, movementY: -8 });
    expect(moves.at(-1)?.facing).toBe(first === 0 ? undefined : 0.25);
    emit("mousedown", { button: second });
    expect(moves.at(-1)).toEqual({ forward: 1, strafe: 1, turn: 0, facing: 0.25 });
    emit("mousemove", { movementX: 150, movementY: 8 });
    expect(moves.at(-1)?.facing).toBe(1);
    emit("mouseup", { button: first });
    expect(state()).toMatchObject({ forward: 0, turn: first === 0 ? 0 : 1 });
    emit("mouseup", { button: second });
    expect(state()).toMatchObject({ ...neutral, turn: 1, left: false, right: false });
    expect(drags.at(-1)).toEqual({ dx: 0, dy: 0, left: false, right: false });
  }
});

it("keeps fine wheel gestures, zoom, Cmd and middle button actions distinct while steering", () => {
  const { emit, state, casts } = hands();
  emit("mousedown", { button: 2 });
  for (const deltaY of [-1, -4, -1, 1]) expect(emit("wheel", { deltaY })).toBe(false);
  emit("wheel", { deltaX: -1, deltaY: 0, shiftKey: true });
  emit("wheel", { deltaY: 16, shiftKey: true });
  emit("wheel", { deltaY: -1, metaKey: true });
  emit("mousedown", { button: 1, altKey: true });
  expect(emit("wheel", { deltaX: 1, deltaY: 0 })).toBe(true);
  expect(casts).toEqual([
    "MOUSEWHEELUP", "MOUSEWHEELUP", "MOUSEWHEELUP", "MOUSEWHEELDOWN",
    "SHIFT-MOUSEWHEELUP", "SHIFT-MOUSEWHEELDOWN", "META-MOUSEWHEELUP", "ALT-BUTTON3",
  ]);
  expect(state()).toMatchObject({ right: true, left: false });
});

it("cancels autorun on a directional override, focus loss and visibility loss with no stuck controls", () => {
  for (const reason of ["hide", "blur", "pagehide"]) {
    const { down, up, emit, state, moves, drags, hide, stop } = hands();
    down("Backquote");
    down("Backquote", { repeat: true });
    up("Backquote");
    down("KeyD");
    expect(state()).toMatchObject({ forward: 1, strafe: 1, autorun: true });
    down("KeyS");
    expect(state()).toMatchObject({ forward: -1, strafe: 1, autorun: false });
    up("KeyS");
    emit("mousedown", { button: 2 });
    down("Backquote");
    if (reason === "hide") hide();
    else emit(reason);
    expect(state()).toEqual({ ...neutral, autorun: false, left: false, right: false });
    expect(moves.at(-1)).toEqual(neutral);
    expect(drags.at(-1)).toMatchObject({ left: false, right: false });
    stop();
    expect(down("Space")).toBe(true);
    expect(emit("wheel", { deltaY: -1 })).toBe(true);
  }
});
