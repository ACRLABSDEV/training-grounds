import { readFileSync } from "node:fs";
import { Group, Scene } from "three";
import { beforeAll, expect, it } from "vitest";
import type { CombatEvent, Snapshot, TrainerEngine } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import type { CameraSetup, Stage } from "../../../contracts/scene";
import { createPractice, useFrame } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { camera } from "../scene/camera";
import { sceneWorld } from "../scene/travel";
import { atPull, enginePackage as pkg } from "./movementFixture";

const imported: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
let engine: TrainerEngine;
beforeAll(async () => {
  const wasm = await import(pkg + ".js");
  wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
  engine = wrap(wasm);
});

function practice(pick?: Stage["pick"], backend = engine, profile = imported) {
  const surface = new EventTarget();
  const hero = new Group();
  const view = camera({
    controlled: true, scene: new Scene(), canvas: {},
    warrior: { root: hero }, target: { root: new Group() }, environment: { yard: new Group() },
  } as unknown as CameraSetup);
  const events: CombatEvent[] = [];
  const frames: number[] = [];
  const selections: ("target" | null)[] = [];
  const scene = {
    standIn: true, noGL: true, frozen: true, pick,
    select(id: "target" | null) { selections.push(id); },
    show(event: CombatEvent) { events.push(event); },
    step(dt: number, snapshot: Snapshot | null) {
      const time = snapshot!.elapsed!;
      frames.push(time);
      const world = sceneWorld(snapshot);
      hero.position.copy(world.player.position);
      view.update({ dt, time, world, snapshot, events: [], frozen: true, hudVisible: true });
    },
    frame() { throw Error("Frozen RAF should not draw"); },
    zoom: view.zoom, home: view.home, look: view.look, resetCamera: view.resetCamera, sample: view.sample,
  };
  const app = createPractice(backend, structuredClone(profile), false, scene, "?duration=20");
  app.attach(surface as Window);
  app.start("manual", 43);
  const player = () => app.state().actors!.find((a) => a.id === "player")!;
  const input = (type: string, fields: object = {}) =>
    surface.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
  return {
    app, player, frames, input, events, selections, view: () => view.cameraState!(),
    down: (code: string, mods: object = {}) => input("keydown", { code, ...mods }),
    up: (code: string, mods: object = {}) => input("keyup", { code, ...mods }),
  };
}

it("steps only actual elapsed time, including first movement frame, then keeps control through contact, casts, withdrawal and return", () => {
  const { app, player, frames, input, events, down, up } = practice();
  app.frame(performance.now() + 30_000);
  expect(frames).toEqual([0]);
  app.fastForward(2);
  expect(app.state()).toMatchObject({ elapsed: 2, t: 0, phase: "prepull", rage: 0, distance: 15, damage: 0 });
  expect(events.filter((e) => e.kind === "cast")).toHaveLength(0);
  down("KeyW");
  app.step(1 / 60);
  expect(player().position.z).toBeCloseTo(14.8833333, 6);
  expect(frames.at(-1)).toBeCloseTo(2 + 1 / 60, 9);
  down("KeyX");
  app.step(1.5 - 1 / 60);
  expect(app.state()).toMatchObject({ phase: "fight", moving: true, inMelee: true });
  expect(app.state().distance).toBeCloseTo(4.5, 6);
  expect(events.find((e) => e.kind === "damage")).toMatchObject({ t: 0, hand: "main" });
  down("Digit1", { shiftKey: true });
  for (const deltaY of [-1, -4, -1]) input("wheel", { deltaY });
  expect(app.state()).toMatchObject({ heroicStrikeQueued: true, controls: { forward: 1 } });
  expect(useFrame.getState().press).toMatchObject({ key: "MOUSEWHEELUP", slot: 145 });
  app.step(0.1);
  up("KeyW", { shiftKey: true });
  expect(player().position.z).toBeCloseTo(3.8, 6);
  down("KeyS");
  app.step(1);
  up("KeyS");
  expect(app.state().distance).toBeCloseTo(8.3);
  down("Digit8");
  expect(useFrame.getState().refusal).toMatchObject({ command: "sunder_armor", reason: "out_of_range" });
  down("KeyW");
  app.step(0.6);
  input("blur");
  expect(app.state()).toMatchObject({ inMelee: true, moving: false, controls: { forward: 0 } });
  down("KeyE");
  app.step(1);
  up("KeyE");
  down("Digit8");
  expect(useFrame.getState().refusal).toMatchObject({ command: "sunder_armor", reason: "wrong_facing" });
  down("KeyQ");
  app.step(1);
  up("KeyQ");
  expect(app.state()).toMatchObject({ facingTarget: true, inMelee: true });
  app.step(20);
  const report = app.report()!;
  expect(report.timeline?.pullAt).toBeCloseTo(3.42857143, 4);
  expect(report.tally.seconds).toBe(20);
  expect(report.timeline?.outOfRange?.length).toBeGreaterThan(0);
  expect(report.timeline?.wrongFacing?.length).toBeGreaterThan(0);
  expect(report.timeline?.movement?.[0].t).toBeLessThan(0);
  expect(report.presses.filter((p) => p.command === "heroic_strike")).toHaveLength(3);
  expect(report.expectation).toMatchObject({ seed: 42, iterations: 5000 });
  app.back();
});

it("drives the real camera and fighter separately, steering both held buttons through a stance chord, zoom and a jump", () => {
  const { app, player, input, view, down, up } = practice();
  const home = view();
  input("mousedown", { button: 0 });
  input("mousemove", { movementX: 100, movementY: 30 });
  expect(view().heading).toBe(home.heading);
  app.step(1 / 120);
  expect(view().heading).toBeCloseTo(home.heading + 0.5);
  expect(view().pitch).toBeGreaterThan(home.pitch);
  expect(player().facing).toBe(0);
  input("mousedown", { button: 2 });
  expect(useFrame.getState().steering).toBe(true);
  expect(player().facing).toBeCloseTo(view().heading, 8);
  down("KeyE");
  down("Digit1", { metaKey: true });
  expect(app.state()).toMatchObject({ stance: "battle", controls: { forward: 1, strafe: 1, turn: 0 } });
  input("mousemove", { movementX: 30, movementY: 0 });
  input("wheel", { deltaY: -1, shiftKey: true });
  down("Space");
  app.step(0.2);
  expect(player().position.x).toBeGreaterThan(1);
  expect(player().position.z).toBeLessThan(15);
  expect(player().position.y).toBeGreaterThan(0.5);
  expect(player().facing).toBeCloseTo(view().heading, 8);
  expect(view().requested).toBeGreaterThan(home.requested);
  input("mouseup", { button: 0 });
  expect(app.state().controls).toMatchObject({ forward: 0, strafe: 1, turn: 0, right: true });
  input("mouseup", { button: 2 });
  expect(useFrame.getState().steering).toBe(false);
  expect(app.state().controls).toMatchObject({ forward: 0, strafe: 0, turn: 1, right: false });
  up("KeyE");
  app.step(0.8);
  const heading = player().facing;
  expect(player().position.y).toBe(0);
  expect(imported.binds.find((bind) => bind.key === "Z")?.command).toBe("NONE");
  const previousView = view();
  down("KeyZ");
  app.step(0);
  expect(view().heading).toBeCloseTo(previousView.heading);
  expect(view().requested).toBe(previousView.requested);
  expect(view().pitch).toBeCloseTo(previousView.pitch);
  expect(player().facing).toBe(heading);
  app.back();
});

it("offers the local camera reset only when Z has no saved binding or explicit clear", () => {
  const profile = { ...imported, binds: imported.binds.filter((bind) => bind.key !== "Z") };
  const { app, player, input, view, down } = practice(undefined, engine, profile);
  const initial = view();
  input("mousedown", { button: 2 });
  input("mousemove", { movementX: 60, movementY: 0 });
  input("mouseup", { button: 2 });
  input("mousedown", { button: 0 });
  input("mousemove", { movementX: 120, movementY: 25 });
  input("mouseup", { button: 0 });
  app.step(1 / 120);
  expect(view().heading).toBeCloseTo(0.9);
  expect(player().facing).toBeCloseTo(0.3);
  down("KeyZ");
  app.step(0);
  expect(view().heading).toBeCloseTo(0.3);
  expect(view().pitch).toBeCloseTo(initial.pitch);
  expect(player().facing).toBeCloseTo(0.3);
  app.back();
});

it("uses the released movement state after Charge and starts every retry with neutral controls", () => {
  const { app, player, down, up, events } = practice();
  down("Digit1", { metaKey: true });
  down("Digit2");
  app.step(0.25);
  expect(player().position.z).toBeCloseTo(9.75);
  down("KeyD");
  up("KeyD");
  app.step(0.25);
  expect(player().position.z).toBeCloseTo(4.5);
  expect(events.find((e) => e.kind === "damage")).toMatchObject({ t: 0.5, hand: "main" });
  app.step(0.15);
  expect(player().position.x).toBe(0);
  down("Backquote");
  app.step(0.1);
  expect(player().position.z).toBeCloseTo(3.8);
  app.start("manual", 9);
  app.step(0.5);
  expect(app.state()).toMatchObject({
    phase: "prepull", distance: 15, t: 0, elapsed: 0.5, damage: 0,
    controls: { forward: 0, strafe: 0, turn: 0, autorun: false },
  });
  expect(useFrame.getState().press).toBeUndefined();
  app.back();
});

it("realigns an off-axis Charge by landing, walks along the view and does not turn on a bare right press", () => {
  const { app, input, player, view, down, up } = practice();
  input("mousedown", { button: 2 });
  expect(player().facing).toBe(0);
  input("mousemove", { movementX: 60, movementY: 0 });
  input("mouseup", { button: 2 });
  expect(player().facing).toBeCloseTo(0.3, 7);
  app.step(1 / 120);
  expect(view().heading).toBeCloseTo(0.3, 7);
  down("Digit1", { metaKey: true });
  up("Digit1");
  down("Digit2");
  up("Digit2");
  for (let i = 0; i < 30; i++) app.step(1 / 60);
  const before = player();
  expect(before.position.z).toBeCloseTo(4.5, 7);
  expect(view().heading).toBeCloseTo(before.facing, 6);
  down("KeyW");
  app.step(0.1);
  up("KeyW");
  const after = player();
  const bearing = Math.atan2(after.position.x - before.position.x, before.position.z - after.position.z);
  expect(Math.abs(bearing - view().heading)).toBeLessThan(2 * Math.PI / 180);
  input("mousedown", { button: 2 });
  expect(player().facing).toBeCloseTo(after.facing, 9);
  input("mousemove", { movementX: 1, movementY: 0 });
  expect(player().facing).toBeCloseTo(after.facing + 0.005, 7);
  input("mouseup", { button: 2 });
  app.back();
});

it("keeps the selected script and untouched practice configuration fixed when retrying with a new seed", () => {
  const { app, down } = practice();
  const selected = structuredClone(app.config);
  const baseline = app.setup.expectation(selected);
  down("KeyX");
  down("Digit2");
  app.step(20);
  expect(app.report()!.seed).toBe(43);
  expect(app.report()!.config).toEqual(selected);
  expect(app.report()!.expectation.dps).toEqual(baseline.dps);
  app.start("manual", 97);
  down("KeyX");
  down("Digit2");
  app.step(20);
  expect(app.report()!.seed).toBe(97);
  expect(app.previousAttempt()).toBeUndefined();
  expect(app.report()!.expectation.dps).toEqual(baseline.dps);
  expect(app.report()!.config).toEqual(selected);
  app.back();
});

it("compares only the last complete manual retry, keeping that pair across a short rehearsal", () => {
  const { app } = practice();
  function finish(retreat = false) {
    app.pressKey("X");
    app.pressKey("2");
    app.step(1);
    if (retreat) app.pressKey("S");
    app.step(20);
    return app.report()!;
  }
  const first = finish();
  expect(app.previousAttempt()).toBeUndefined();
  app.start("manual", 43);
  expect(app.previousAttempt()).toBeUndefined();
  const second = finish(true);
  expect(second.tally.damage).toBeLessThan(first.tally.damage);
  const prior = app.previousAttempt()!;
  expect(prior).toEqual({ mode: "manual", seed: 43, config: first.config, tally: first.tally });
  expect(prior.tally).not.toBe(first.tally);
  expect(prior.config).not.toBe(first.config);

  expect(app.rehearse({
    timeline: second.timeline!, id: "move/2/4", at: 2, end: 4,
    kind: "contact", command: "move", name: "Return to melee", key: "W",
  })).toBe(true);
  expect(app.previousAttempt()).toBeUndefined();
  app.step(5);
  expect(app.report()).toBe(second);
  expect(app.previousAttempt()).toEqual(prior);

  app.start("manual", 43);
  finish();
  expect(app.previousAttempt()?.tally).toEqual(second.tally);
  app.start("manual", 43);
  app.pressKey("X");
  app.start("manual", 43);
  finish();
  expect(app.previousAttempt()).toBeUndefined();
  app.back();
  app.start("manual", 43);
  finish();
  expect(app.previousAttempt()).toBeUndefined();
  app.back();
});

it("excludes replays, intervening scripted pulls and changed settings from manual comparisons", () => {
  let replay = false;
  const { app } = practice(undefined, {
    ...engine,
    createSession(...args) {
      const session = engine.createSession(...args);
      return { ...session, finish: () => ({ ...session.finish(), replay }) };
    },
  });
  function finish() {
    app.pressKey("X");
    app.pressKey("2");
    app.step(20);
    expect(app.report()?.seed).toBe(43);
    expect(app.previousAttempt()).toBeUndefined();
  }
  finish();
  replay = true;
  app.start("manual", 43);
  finish();
  replay = false;
  app.start("manual", 43);
  finish();
  app.start("autopilot", 43);
  app.step(25);
  expect(app.report()?.mode).toBe("autopilot");
  expect(app.previousAttempt()).toBeUndefined();
  app.start("manual", 43);
  finish();
  const next = structuredClone(app.config);
  next.session.queueWindowMs = next.session.queueWindowMs === 200 ? 300 : 200;
  app.setup.apply(next);
  app.start("manual", 43);
  finish();
  expect(app.report()?.config.session.queueWindowMs).toBe(next.session.queueWindowMs);
  app.back();
});

it("retries the effective potion and replenishes the captured stock without changing a planning choice", () => {
  const { app } = practice();
  app.back();
  expect(app.returningFromResults).toBe(false);
  const planned = structuredClone(app.config);
  planned.consumables.ragePotion = "mighty";
  app.setup.apply(planned);
  const attempt = () => {
    app.start("manual", 7);
    expect(app.profile.remainingItems?.["Great Rage Potion"]).toBe(8);
    app.pressKey("SHIFT-1");
    expect(app.profile.remainingItems?.["Great Rage Potion"]).toBe(7);
    app.pressKey("X");
    app.pressKey("2");
    app.step(20);
    const result = app.report()!;
    expect(result.config.consumables.ragePotion).toBe("great");
    expect(result.tally.uses.find((item) => item.name === "Great Rage Potion")?.count).toBe(1);
    return result;
  };
  const first = attempt();
  const second = attempt();
  expect(second.tally).toEqual(first.tally);
  expect(second.expectation).toEqual(first.expectation);
  expect(app.previousAttempt()?.config).toEqual(first.config);
  expect(app.previousAttempt()?.tally).toEqual(first.tally);
  app.back();
  expect(app.returningFromResults).toBe(true);
  expect(app.previousAttempt()).toBeUndefined();
  expect(app.report()).toBeNull();
  expect(app.setup.current.draft.consumables.ragePotion).toBe("mighty");
  app.start("manual", 7);
  expect(app.returningFromResults).toBe(false);
  app.back();
});

it("refuses invalid step lengths and never advances a frozen frame through RAF", () => {
  const { app, frames } = practice();
  for (const dt of [NaN, -1, Infinity]) expect(() => app.step(dt)).toThrow(/non-negative/);
  app.frame(performance.now() + 900_000);
  expect(frames).toEqual([0]);
  app.step(0);
  expect(app.state()).toMatchObject({ phase: "prepull", elapsed: 0, damage: 0 });
  app.back();
});

it("keeps the frozen pose still through casts and movement edges until the next explicit frame", () => {
  const { app, frames, down, up } = practice();
  down("Digit1", { metaKey: true });
  up("Digit1");
  down("Digit2");
  up("Digit2");
  expect(frames).toEqual([0]);
  down("KeyW");
  up("KeyW");
  expect(frames).toHaveLength(1);
  expect(app.state().controls.forward).toBe(0);
  app.step(1 / 60);
  expect(frames).toEqual([0, 1 / 60]);
  app.back();
});

it("runs straight into contact on both buttons from the default camera without a mouse twitch", () => {
  for (const [first, second] of [[2, 0], [0, 2]]) {
    const { app, input, player } = practice();
    input("mousedown", { button: first });
    input("mousedown", { button: second });
    app.step(1.5);
    expect(player().facing).toBe(0);
    expect(player().position.z).toBeCloseTo(4.5);
    expect(app.state()).toMatchObject({ phase: "fight", inMelee: true });
    input("mouseup", { button: first });
    expect(app.state().moving).toBe(false);
    input("mouseup", { button: second });
    app.back();
  }
});

it.each(["W", "both buttons"])("walks through the practice post on %s and turns back immediately on right drag", (control) => {
  const { app, player, view, down, up, input } = practice();
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) app.step(1 / 60);
  };
  app.start("manual", 7);
  frames(10);
  down("Digit1", { metaKey: true });
  up("Digit1");
  frames(108);
  down("Digit2");
  up("Digit2");
  frames(30);
  expect(player().position.z).toBeCloseTo(4.5, 7);
  if (control === "W") down("KeyW");
  else {
    input("mousedown", { button: 0 });
    input("mousedown", { button: 2 });
  }
  frames(38);
  expect(player().position.z).toBeCloseTo(4.5 - 7 * 38 / 60, 7);
  expect(app.state()).toMatchObject({ inMelee: true, moving: true, facingTarget: true, inFront: false });
  frames(1);
  expect(player().position.z).toBeCloseTo(-0.05, 7);
  expect(app.state()).toMatchObject({ inMelee: true, moving: true, facingTarget: false, inFront: true });
  frames(21);
  expect(player().position.z).toBeCloseTo(-2.5, 7);
  if (control === "W") {
    up("KeyW");
    input("mousedown", { button: 2 });
  } else input("mouseup", { button: 0 });
  expect(player().facing).toBeCloseTo(0);
  down("Digit8");
  up("Digit8");
  expect(useFrame.getState().refusal).toMatchObject({ command: "sunder_armor", reason: "wrong_facing" });
  input("mousemove", { movementX: 628, movementY: 0 });
  expect(view().heading).toBeCloseTo(0, 6);
  frames(1);
  expect(view().heading).toBeCloseTo(3.14, 6);
  expect(player().facing).toBeCloseTo(view().heading, 7);
  expect(app.state()).toMatchObject({ facingTarget: true, moving: false });
  down("Digit8");
  expect(useFrame.getState().press?.result).toMatchObject({ command: "sunder_armor", outcome: "cast" });
  input("mousemove", { movementX: -628, movementY: 0 });
  for (const [key, offset] of [["KeyQ", -1.4], ["KeyE", 0]] as const) {
    down(key);
    frames(12);
    up(key);
    expect(player().position.x).toBeCloseTo(offset, 7);
    expect(player().position.z).toBeCloseTo(-2.5, 7);
  }
  input("blur");
  expect(useFrame.getState().steering).toBe(false);
  app.back();
});

it("distinguishes target clicks from drags and uses the captured Alt inputs without inventing enemy players", () => {
  const picks: number[][] = [];
  const { app, input, down, up } = practice((x, y) => {
    picks.push([x, y]);
    return { target: x === 151, actorId: x === 151 ? "target" : undefined };
  });
  const point = { clientX: 151, clientY: 67 };
  down("KeyW");
  down("Escape");
  expect(app.state().selected).toBe("target");
  up("KeyW");
  down("Escape");
  expect(app.state()).toMatchObject({ selected: null, autoAttacking: false });
  input("mousedown", { button: 0, ...point });
  input("mousemove", { movementX: 7, movementY: 0 });
  input("mouseup", { button: 0 });
  input("mousedown", { button: 2, ...point });
  input("mousedown", { button: 0, ...point });
  input("mouseup", { button: 0 });
  input("mouseup", { button: 2 });
  expect(app.state().selected).toBeNull();
  expect(picks).toHaveLength(0);
  input("mousedown", { button: 0, ...point });
  input("mouseup", { button: 0 });
  expect(picks).toEqual([[151, 67]]);
  expect(app.state()).toMatchObject({ selected: "target", autoAttacking: false });
  down("Escape");
  input("wheel", { deltaY: -1, altKey: true });
  expect(useFrame.getState().refusal?.detail).toBe("No enemy players in solo practice");
  expect(app.state().selected).toBeNull();
  input("mousedown", { button: 1, altKey: true });
  expect(useFrame.getState().refusal?.detail).toBe("No target selected");
  input("wheel", { deltaY: 1, altKey: true });
  expect(useFrame.getState().selected).toBe("target");
  input("mousedown", { button: 1, altKey: true });
  expect(useFrame.getState().refusal?.detail).toMatch(/no interaction/i);
  down("Escape");
  down("Digit5");
  expect(app.state()).toMatchObject({ selected: "target", autoAttacking: true });
  app.back();
});

it("projects the last unlocked mouse coordinates only on an enabled cursor cast", () => {
  const picks: number[][] = [];
  const { app, input, down } = practice((x, y) => {
    picks.push([x, y]);
    return { target: false, ground: { x: x / 100, y: 0, z: y / 100 } };
  });
  const config = structuredClone(app.config);
  config.consumables.dynamite = true;
  app.setup.apply(config);
  app.start("manual", 43);
  down("KeyX");
  down("Digit2");
  app.step(2);
  down("Digit3", { altKey: true });
  expect(useFrame.getState().refusal?.detail).toBe("Point at the ground in the yard");
  input("mousemove", { clientX: 130, clientY: 88 });
  input("mousedown", { button: 2, clientX: 120, clientY: 49 });
  input("mousemove", { clientX: 720, clientY: 640, movementX: 7, movementY: -5 });
  expect(picks).toHaveLength(0);
  down("Digit3", { altKey: true });
  expect(picks).toEqual([[120, 49]]);
  const ground = { x: 1.2, z: 0.49 };
  expect(useFrame.getState().press?.result).toMatchObject({ outcome: "cast", ground });
  input("mouseup", { button: 2 });
  app.step(18);
  expect(app.report()?.presses.find((press) => !!press.ground)).toMatchObject({
    outcome: "cast", ground,
    route: { key: "ALT-3", slot: 27, stance: "berserker", macro: "boom", source: "key" },
  });
  app.back();
});

it("keeps the visual target and saved Cross and Skull marks in sync without changing combat", () => {
  const { app, down, input, selections } = practice((x) => ({ target: x === 80 }));
  down("Digit0", { altKey: true });
  expect(useFrame.getState().marker).toBe(7);
  down("Escape");
  expect(app.state()).toMatchObject({ selected: null, marker: 7 });
  input("mousemove", { clientX: 20, clientY: 20 });
  down("Minus", { altKey: true });
  expect(useFrame.getState().refusal?.detail).toBe("No target selected");
  input("mousemove", { clientX: 80, clientY: 20 });
  down("Minus", { altKey: true });
  expect(useFrame.getState().log.at(-1)).toContain("Target mark · Skull");
  expect(app.state()).toMatchObject({ selected: null, marker: 8, autoAttacking: false, t: 0, damage: 0 });
  down("Digit5");
  expect(selections).toEqual([null, "target"]);
  app.start("manual", 43);
  expect(app.state()).toMatchObject({ selected: "target", marker: null });
  app.back();
});

it("keeps rejected buttons between the true engine presses that share their timestamp", () => {
  const { app } = practice();
  app.pressKey("X");
  app.pressKey("2");
  app.step(1);
  app.pressSlot(999);
  app.pressKey("G");
  app.pressSlot(998);
  app.pressKey("G");
  app.step(19);
  const report = app.report()!;
  expect(report.presses.map((p) => [p.t, p.command, !!p.clientOnly])).toEqual([
    [0, "intercept", false],
    [1, "Empty slot 999", true],
    [1, "berserker_rage", false],
    [1, "Empty slot 998", true],
    [1, "berserker_rage", false],
  ]);
  expect(report.deniedByReason.not_modeled).toBe(2);
  expect(report.timeline?.prepPresses?.[0].route).toMatchObject({ key: "X", slot: 151, sequence: 1 });
  expect(report.presses.map((p) => [p.route?.sequence, p.route?.key, p.route?.slot])).toEqual([
    [2, "2", 98], [3, undefined, 999], [4, "G", 150], [5, undefined, 998], [6, "G", 150],
  ]);
  app.back();
});

it("keeps yard refusals in press order without shifting combat times, history or queued routes", () => {
  const { app, down, input } = practice();
  app.start("manual", 7);
  app.step(0.35);
  down("Escape");
  down("Minus", { altKey: true });
  down("KeyX");
  down("Digit3", { altKey: true });
  input("wheel", { deltaY: 1, altKey: true });
  app.step(0.4);
  down("Digit2");
  app.step(2);
  down("Digit8");
  app.step(1.2);
  down("Digit4");
  app.pressSlot(999);
  down("Digit1", { metaKey: true });
  app.step(20);
  const report = app.report()!;
  const prep = report.timeline!.prepPresses!;
  expect(report.timeline!.pullAt).toBeCloseTo(0.75);
  expect(prep.map(p => [p.t, p.route?.sequence, p.historyId])).toEqual([
    [0.35, 1, 1], [0.35, 2, undefined], [0.35, 3, 3], [0.35, 4, undefined], [0.75, 5, 5],
  ]);
  expect(prep[1]).toMatchObject({
    outcome: "denied", reason: "unavailable", clientOnly: true, detail: "No target selected",
    route: { key: "ALT--", source: "key", step: 1, stance: "berserker" },
  });
  expect(prep[3]).toMatchObject({
    outcome: "denied", reason: "unavailable", clientOnly: true,
    route: { key: "ALT-3", slot: 27, macro: "boom", step: 1 },
  });
  expect(report.presses.map(p => [p.t, p.route?.sequence, p.historyId])).toEqual([
    [0, 5, 7], [2, 6, 9], [3.2, 7, 11], [3.2, 8, undefined], [3.2, 9, 13],
  ]);
  expect(report.timeline?.deniedAtRelease).toMatchObject([
    { historyId: 11, t: 3.5, command: "whirlwind", reason: "stance", route: report.presses[2].route },
  ]);
  expect(report.deniedByReason).toEqual({ stance: 1, not_modeled: 1 });
  app.back();
});

it("retains a client-only opener on a walk-in and clears it on the next attempt", () => {
  const { app, down, up, input } = practice();
  app.step(0.4);
  input("wheel", { altKey: true, deltaY: -1 });
  app.step(0.2);
  down("Digit4", { metaKey: true, shiftKey: true });
  down("KeyW");
  app.step(1.5);
  up("KeyW");
  app.step(20);
  const report = app.report()!;
  expect(report.timeline?.prepPresses).toMatchObject([
    { t: 0.4, clientOnly: true, detail: "No enemy players in solo practice",
      route: { source: "target", key: "ALT-MOUSEWHEELUP", sequence: 1, step: 1 } },
    { t: expect.closeTo(0.6), clientOnly: true, command: "/itemrack", reason: "not_modeled",
      route: { source: "key", key: "SHIFT-META-4", slot: 40, sequence: 2, step: 1 } },
  ]);
  expect(report.presses).toHaveLength(0);
  expect(report.deniedByReason).toEqual({});
  app.start("manual", 43);
  down("KeyX");
  down("Digit2");
  app.step(20);
  expect(app.report()?.timeline?.prepPresses).toMatchObject([{ command: "bloodrage", route: { sequence: 1 } }]);
  app.back();
});

it("keeps the first swing route through a wheel repeat until it actually lands", () => {
  const { app, down, up, input } = practice();
  down("Digit1", { shiftKey: true });
  app.pressSlot(145);
  const first = useFrame.getState().press!;
  expect(first).toMatchObject({ slot: 145, result: { command: "heroic_strike", outcome: "queued" } });
  input("wheel", { deltaY: -1 });
  expect(useFrame.getState().press?.sequence).not.toBe(first.sequence);
  down("KeyW");
  app.step(1.5);
  up("KeyW");
  expect(useFrame.getState().press).toMatchObject({
    sequence: first.sequence, slot: 145, result: { command: "heroic_strike", outcome: "cast" },
  });
  app.back();
});

it("saves physical chords, stance at activation and the macro route for each step without guessing a button bind", () => {
  const { app, down, up } = practice();
  down("KeyX");
  down("Digit2");
  app.step(2);
  down("Digit2", { metaKey: true });
  up("Digit2");
  app.step(1.5);
  down("KeyF");
  down("Digit7");
  app.pressSlot(87);
  down("Escape");
  app.step(20);
  const rows = app.report()!.presses;
  const shield = rows.filter((p) => p.route?.key === "META-2");
  expect(shield.map((p) => p.command)).toEqual(["defensive_stance", "equip_immovable_object"]);
  expect(shield.map((p) => p.route?.step)).toEqual([1, 2]);
  for (const press of shield)
    expect(press.route).toMatchObject({ slot: 50, source: "key", macro: "DefShield", stance: "berserker", sequence: 3 });
  expect(rows.find((p) => p.command === "shield_bash")?.route).toMatchObject({
    key: "F", slot: 149, macro: "Kick", stance: "defensive",
  });
  expect(rows.find((p) => p.command === "rend")?.route).toMatchObject({
    key: "7", slot: 91, macro: "Rend", stance: "defensive",
  });
  const click = rows.find((p) => p.command === "thunder_clap")?.route;
  expect(click).toMatchObject({ source: "slot", slot: 87, macro: "ThunderClap", stance: "defensive" });
  expect(click?.key).toBeUndefined();
  expect(rows.find((p) => p.command === "stop_attack")?.route).toMatchObject({ source: "target", key: "ESCAPE" });
  app.back();
});

it("keeps a later queue refusal on the original pressed page across a stance change", () => {
  const { app } = practice(undefined, atPull(engine));
  app.start("manual", 7);
  app.step(0.2);
  app.pressKey("8");
  app.step(1.2);
  app.pressKey("4");
  app.pressKey("META-1");
  app.step(0.35);
  expect(app.state().stance).toBe("battle");
  expect(useFrame.getState().refusal).toMatchObject({ command: "whirlwind", reason: "stance" });
  app.step(20);
  const report = app.report()!;
  const queued = report.presses.find((p) => p.command === "whirlwind")!;
  expect(queued).toMatchObject({ outcome: "queued", route: { key: "4", slot: 100, stance: "berserker" } });
  expect(report.timeline?.deniedAtRelease).toMatchObject([{ command: "whirlwind", reason: "stance", route: queued.route }]);
  app.back();
});

it("retains rapid cooldown retries in the report without crowding the accepted cast out of the visible log", () => {
  const { app } = practice();
  app.pressKey("X");
  app.pressKey("2");
  app.step(1);
  app.pressKey("G");
  const landed = useFrame.getState().log;
  expect(landed.at(-1)).toContain("Berserker Rage · cast");
  for (const delta of [0.058, 0.15, 0.15]) {
    app.step(delta);
    app.pressKey("G");
    expect(useFrame.getState().press).toMatchObject({ repeat: true, result: { outcome: "denied" } });
    expect(useFrame.getState().log).toEqual(landed);
  }
  app.step(0.1);
  app.pressKey("G");
  expect(useFrame.getState().log).not.toEqual(landed);
  app.step(19);
  expect(app.report()!.presses.filter((p) => p.command === "berserker_rage")).toHaveLength(5);
  expect(app.report()!.inputLog.filter((line) => line.includes("Berserker Rage ·"))).toHaveLength(5);
  app.back();
});

it("keeps the same steering path, pull and hits at two uneven display cadences", () => {
  const run = (frames: number[]) => {
    const { app, player, input, events } = practice();
    let cursor = 0;
    const travel = (seconds: number) => {
      while (seconds > 1e-10) {
        const dt = Math.min(seconds, frames[cursor++ % frames.length]);
        app.step(dt);
        seconds -= dt;
      }
    };
    app.pressKey("W");
    travel(0.38);
    app.pressKey("X");
    travel(1.2);
    app.releaseKey("W");
    app.pressKey("D");
    travel(0.14);
    app.releaseKey("D");
    input("mousedown", { button: 2 });
    input("mousemove", { movementX: 100, movementY: 0 });
    app.pressKey("Q");
    travel(0.2);
    app.releaseKey("Q");
    input("mouseup", { button: 2 });
    app.pressKey("SPACE");
    travel(1.5);
    const path = player();
    const pull = app.state().elapsed! - app.state().t!;
    const strikes = events.filter((event) => event.kind === "damage");
    app.back();
    return { path, pull, strikes };
  };
  const fine = run([1 / 120, 1 / 60]);
  const coarse = run([0.024, 0.090, 0.145]);
  expect(fine.path.position.x).toBeCloseTo(coarse.path.position.x, 6);
  expect(fine.path.position.z).toBeCloseTo(coarse.path.position.z, 6);
  expect(fine.path.facing).toBeCloseTo(coarse.path.facing, 6);
  expect(fine.pull).toBeCloseTo(coarse.pull, 6);
  expect(fine.strikes.length).toBeGreaterThan(1);
  expect(fine.strikes.map((s) => [s.amount, s.source])).toEqual(coarse.strikes.map((s) => [s.amount, s.source]));
});

it("preserves a five millisecond tap across a cast without advancing between frames", () => {
  const handlers = new Map<string, (event: Partial<KeyboardEvent>) => void>();
  const surface = { addEventListener: (type: string, handler: (event: Partial<KeyboardEvent>) => void) =>
    handlers.set(type, handler) };
  const frames: number[] = [];
  const app = createPractice(engine, structuredClone(imported), false, {
    standIn: true, noGL: true, frozen: false, show() {}, zoom() {}, home() {},
    frame(dt) { frames.push(dt); },
  }, "?duration=20");
  app.attach(surface as unknown as Window);
  app.start("manual", 43);
  const start = performance.now() + 1;
  app.frame(start);
  const initial = app.state().elapsed!;
  function dispatch(type: string, code: string, dt: number) {
    handlers.get(type)!({ code, timeStamp: start + dt, isTrusted: true, preventDefault() {} });
  }
  dispatch("keydown", "KeyW", 3);
  dispatch("keydown", "KeyX", 5);
  dispatch("keyup", "KeyW", 8);
  expect(app.state().elapsed).toBe(initial);
  expect(app.state().distance).toBe(15);
  expect(app.state().controls.forward).toBe(0);
  expect(frames).toHaveLength(1);
  app.frame(start + 240);
  expect(useFrame.getState().press?.elapsed).toBeCloseTo(initial, 8);
  expect(frames[1]).toBeCloseTo(0.24, 8);
  expect(app.state().elapsed).toBeCloseTo(initial + 0.24, 8);
  expect(app.state().distance).toBeCloseTo(15 - 7 * 0.005, 8);
  app.back();
});
