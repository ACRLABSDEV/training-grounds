import { readFileSync } from "node:fs";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { Scene } from "three";
import type { TrainerEngine } from "../../contracts/engine";
import type { Profile } from "../../contracts/profile";
import { createPractice, useFrame } from "./controller";
import { wrap } from "./engine/wasmEngine";
import { frameCadence, renderScale } from "./frameCadence";
import { enginePackage } from "./input/movementFixture";
import { assemble } from "./scene/stage";
import { standins } from "./scene/standins";
import { sceneWorld } from "./scene/travel";

const origin = 10_000;
const profile: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
let engine: TrainerEngine;

beforeAll(async () => {
  const wasm = await import(enginePackage + ".js");
  wasm.initSync({ module: readFileSync(enginePackage + "_bg.wasm") });
  engine = wrap(wasm);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function session() {
  const element = () => ({ style: {}, dataset: {}, append() {}, setAttribute() {}, remove() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} });
  vi.stubGlobal("document", { createElementNS: element, createElement: element, getElementById: element });
  const stage = await assemble({
    canvas: {} as HTMLCanvasElement, renderer: null, scene: new Scene(),
    container: { clientWidth: 1728, clientHeight: 1117, append() {}, querySelectorAll: () => [] } as unknown as HTMLElement,
    assets: { standins, manifest: {}, rig: async () => undefined, model: async () => undefined },
  }, { gear: [], shield: false, twoHand: false });
  vi.spyOn(performance, "now").mockReturnValue(origin);
  const app = createPractice(engine, structuredClone(profile), false, stage, "?duration=20");
  const events = new Map<string, (event: object) => void>();
  app.attach({ addEventListener: (name: string, fn: (event: object) => void) => events.set(name, fn) } as unknown as Window);
  const send = (ms: number, type: string, data: object) =>
    events.get(type)!({ isTrusted: true, timeStamp: origin + ms, preventDefault() {}, ...data });
  const key = (ms: number, code: string, down = true) => send(ms, down ? "keydown" : "keyup", { code });
  const frame = (ms: number) => app.frame(origin + ms);
  const drag = (ms: number, movementX: number) => send(ms, "mousemove", { movementX, movementY: 0, buttons: 2 });
  app.start("manual", 43);
  return { app, stage, frame, send, key, drag };
}

it("keeps the highest scale that meets the display budget and waits for sustained headroom", () => {
  let now = 0;
  const sample = renderScale(2);
  const run = (hz: number, count: number, cost: number) => {
    let scale = 0;
    for (let i = 0; i < count; ++i) scale = sample(now += 1000 / hz, cost);
    return scale;
  };
  expect(run(60, 240, 11)).toBe(2);
  expect(run(120, 60, 11)).toBe(2);
  expect(run(120, 60, 11)).toBe(1.875);
  expect(run(120, 120, 9)).toBe(1.75);
  expect(run(120, 360, 8)).toBe(1.75);
  expect(run(120, 180, 5)).toBe(1.75);
  expect(run(120, 60, 5)).toBe(1.875);
  expect(run(120, 720, 15)).toBe(1.5);
  expect(run(60, 1200, 10)).toBe(2);
});

it("ignores isolated GPU spikes and does not supersample a standard display", () => {
  for (const ratio of [1, 1.5, 2, 3]) {
    const sample = renderScale(ratio);
    for (let i = 1; i <= 360; ++i) {
      const cost = ratio <= 1.5 || i % 20 === 0 ? 40 : 7;
      expect(sample(i * 1000 / 120, cost)).toBe(Math.min(2, ratio));
    }
  }
});

it("draws each elapsed interval once even with stale labels, unequal rates, dropped frames and an exact pause", () => {
  const time = vi.spyOn(performance, "now").mockReturnValue(origin);
  let frozen = false;
  let simulated = 0, presented = 0;
  const advances: number[] = [];
  const clock = frameCadence({
    frozen: () => frozen,
    advance: dt => { simulated += dt; advances.push(dt); },
    draw(dt) {
      presented += dt;
      expect(presented).toBeCloseTo(simulated, 10);
    },
  });
  clock.before(origin + 4);
  clock.before(origin + 4);
  clock.before(origin + 2);
  clock.frame(origin + 3);
  clock.before(Infinity);
  clock.frame(origin + 8);
  expect(advances).toEqual([0.003, 0.005]);
  for (const hz of [60, 90, 120, 144, 240]) {
    const start = presented;
    for (let i = 1; i <= hz; ++i) {
      const label = origin + start * 1000 + i * 1000 / hz;
      if (i % 3 === 1) clock.before(label + 0.75, true);
      if (i % 7 !== 2 || i === hz) clock.frame(label);
    }
    expect(presented).toBeCloseTo(start + 1, 9);
  }
  frozen = true;
  clock.before(origin + 85000);
  clock.frame(origin + 90000);
  time.mockReturnValue(origin + 90000);
  clock.step(0.25);
  clock.step(0);
  expect(presented).toBeCloseTo(5.258, 10);
  frozen = false;
  clock.frame(origin + 90001);
  expect(simulated).toBeCloseTo(5.259, 10);
});

it.each([1, 2, 3, 4, 5, 6])("follows a complete %i ms turn in one draw while respecting free orbit", async (ms) => {
  const { app, stage, frame, key, send } = await session();
  key(1, "KeyE");
  key(1 + ms, "KeyE", false);
  frame(1000 / 120);
  const scene = stage.hooks.scene();
  expect(scene.player.facing).toBeCloseTo(Math.PI * ms / 1000, 10);
  expect(scene.camera.heading).toBeCloseTo(scene.player.facing, 10);
  expect(scene.motion?.map(m => m.time)).toEqual([scene.time]);
  send(9, "mousedown", { button: 0 });
  send(9, "mousemove", { movementX: 60, movementY: 0, buttons: 1 });
  key(10, "KeyQ");
  key(10 + ms, "KeyQ", false);
  send(16, "mouseup", { button: 0 });
  frame(1000 / 60);
  const free = stage.hooks.scene();
  expect(free.player.facing).toBeCloseTo(0, 10);
  expect(free.camera.heading).toBeCloseTo(scene.camera.heading + 0.3, 10);
  app.back();
});

it("includes a key arriving after the frame timestamp but before the callback", async () => {
  const { app, stage, frame, key } = await session();
  key(9, "KeyE");
  vi.mocked(performance.now).mockReturnValue(origin + 10);
  frame(8);
  const scene = stage.hooks.scene();
  expect(scene.player.facing).toBeCloseTo(Math.PI * 0.001, 10);
  expect(scene.camera.heading).toBeCloseTo(scene.player.facing, 10);
  frame(16);
  expect(stage.hooks.scene().player.facing).toBeCloseTo(Math.PI * 0.007, 10);
  app.back();
});

it.each([0, 2])("continues button %i's drag with a short turn after releasing the mouse in the same frame", async button => {
  const { app, stage, frame, key, send, drag } = await session();
  send(1, "mousedown", { button });
  if (button === 2) drag(2, 100);
  else send(2, "mousemove", { movementX: 100, movementY: 0, buttons: 1 });
  send(3, "mouseup", { button });
  key(4, "KeyE");
  key(7, "KeyE", false);
  expect(stage.hooks.scene().player.facing).toBe(0);
  frame(8);
  const scene = stage.hooks.scene();
  expect(scene.player.facing).toBeCloseTo((button === 2 ? 0.5 : 0) + Math.PI * 0.003, 9);
  expect(scene.camera.heading).toBeCloseTo(0.5 + Math.PI * 0.003, 9);
  app.back();
});

it("starts a delayed held key at the last draw without charging the previous frame twice", async () => {
  const { app, frame, key } = await session();
  frame(50);
  key(12, "KeyW");
  frame(60);
  expect(app.state().distance).toBeCloseTo(15 - 7 * 0.010, 9);
  key(64, "KeyW", false);
  frame(70);
  expect(app.state().distance).toBeCloseTo(15 - 7 * 0.014, 9);
  expect(app.state().elapsed).toBeCloseTo(0.07, 9);
  app.back();
});

it("keeps a held axis within range when another key splits its frame at a fractional time", () => {
  vi.spyOn(performance, "now").mockReturnValue(0.1);
  const motion = vi.fn();
  const clock = frameCadence({ frozen: () => false, motion, advance: vi.fn(), draw: vi.fn() });
  clock.move({ forward: 1, strafe: -1, turn: 0 });
  clock.before(0.2);
  clock.move({ forward: 1, strafe: -1, turn: 1 });
  clock.frame(1.1);
  expect(motion.mock.calls[0][0]).toMatchObject({ forward: 1, strafe: -1 });
  expect(motion.mock.calls[0][0].turn).toBeCloseTo(0.9, 9);
});

it("recovers from non-finite clock readings and drops invalid movement on every delivery path", () => {
  const time = vi.spyOn(performance, "now").mockReturnValue(origin);
  const motion = vi.fn(), advance = vi.fn();
  let frozen = false;
  const clock = frameCadence({ frozen: () => frozen, motion, advance, draw: vi.fn() });
  time.mockReturnValue(NaN);
  clock.resetClock();
  clock.frame(Infinity);
  clock.before(NaN);
  const bad = { forward: NaN, strafe: -Infinity, turn: 1.01, facing: Infinity };
  clock.move({ ...bad, jump: true });
  clock.flush();
  clock.frame(origin + 5);
  expect(advance).toHaveBeenCalledWith(0.005, undefined);
  frozen = true;
  clock.move(bad);
  expect(motion.mock.calls.length).toBeGreaterThanOrEqual(2);
  for (const [input] of motion.mock.calls) {
    expect(input).toMatchObject({ forward: 0, strafe: 0, turn: 1 });
    expect(input.facing).toBeUndefined();
  }
});

it("retains the width of an entire tap dispatched late", async () => {
  const { app, stage, frame, key } = await session();
  frame(10);
  key(6, "KeyQ");
  key(9, "KeyQ", false);
  frame(20);
  const scene = stage.hooks.scene();
  expect(scene.time).toBeCloseTo(0.02, 10);
  expect(scene.player.facing).toBeCloseTo(-Math.PI * 0.003, 9);
  expect(scene.camera.heading).toBeCloseTo(scene.player.facing, 10);
  app.back();
});

it("credits a queued tap only to its own axis and preserves a tap spanning the last draw", () => {
  vi.spyOn(performance, "now").mockReturnValue(origin);
  const motion = vi.fn();
  const clock = frameCadence({ frozen: () => false, motion, advance: vi.fn(), draw: vi.fn() });
  clock.move({ forward: 1, strafe: 0, turn: 0 });
  clock.frame(origin + 10);
  clock.before(origin + 6);
  clock.move({ forward: 1, strafe: 1, turn: 0 });
  clock.before(origin + 8);
  clock.move({ forward: 1, strafe: 1, turn: -1 });
  clock.before(origin + 9);
  clock.move({ forward: 1, strafe: 0, turn: -1 });
  clock.before(origin + 12);
  clock.move({ forward: 1, strafe: 0, turn: 0 });
  clock.before(origin + 14);
  clock.move({ forward: 0, strafe: 0, turn: 0 });
  clock.frame(origin + 20);
  expect(motion.mock.calls.at(-1)![0]).toMatchObject({ forward: 0.4, strafe: 0.3, turn: -0.4 });
});

it("restores released keys after an interrupted partial frame", () => {
  vi.spyOn(performance, "now").mockReturnValue(origin);
  const motion = vi.fn(), advance = vi.fn().mockImplementationOnce(() => { throw Error("interrupted"); });
  const clock = frameCadence({ frozen: () => false, motion, advance, draw: vi.fn() });
  clock.before(origin + 2);
  clock.move({ forward: 1, strafe: 0, turn: 0 });
  clock.before(origin + 6);
  clock.move({ forward: 0, strafe: 0, turn: 0 });
  expect(() => clock.frame(origin + 8)).toThrow("interrupted");
  expect(motion.mock.calls[0][0].forward).toBe(0.5);
  clock.frame(origin + 16);
  expect(motion.mock.calls[1][0].forward).toBe(0);
  expect(advance).toHaveBeenLastCalledWith(0.008, undefined);
});

it("takes the full input velocity into a jump even if the key is tapped inside one interval", async () => {
  const { app, frame, key } = await session();
  key(4, "KeyW");
  key(6, "Space");
  key(7, "KeyW", false);
  frame(8);
  const first = app.state();
  expect(first.airborne).toBe(true);
  expect(first.controls.forward).toBe(0);
  frame(108);
  expect(first.distance! - app.state().distance!).toBeCloseTo(0.7, 8);
  app.back();
});

it.each([60, 120, 240])("keeps the camera and ground locked to engine distance at %i Hz across a slow frame", async hz => {
  const { app, stage, frame, key } = await session();
  const reference = engine.createSession(app.config, 43, "manual");
  try {
    reference.motion!({ forward: 1, strafe: 0, turn: 1 });
    reference.advance(0.5);
    const player = sceneWorld(reference.snapshot()).player;
    key(0, "KeyW");
    key(0, "KeyE");
    for (let i = 1; i <= hz / 2; i++) {
      if (i > hz / 10 && i < hz / 5) continue;
      frame(i * 1000 / hz);
    }
    const scene = stage.hooks.scene();
    expect(scene.time).toBeCloseTo(0.5, 10);
    expect(scene.dt).toBeCloseTo(1 / hz, 10);
    expect(scene.player.position.x).toBeCloseTo(player.position.x, 8);
    expect(scene.player.position.z).toBeCloseTo(player.position.z, 8);
    expect(scene.camera.focus[0]).toBeCloseTo(player.position.x, 8);
    expect(scene.camera.focus[2]).toBeCloseTo(player.position.z, 8);
    expect(scene.camera.heading).toBeCloseTo(player.facing, 8);
  } finally {
    reference.dispose();
    app.back();
  }
});

it("combines a burst into one display interval and applies the latest heading before a simultaneous cast", async () => {
  const { app, stage, key, send, frame, drag } = await session();
  key(0, "KeyX");
  key(0, "Digit2");
  frame(1000);
  send(1000, "mousedown", { button: 2 });
  let publications = 0;
  const stop = useFrame.subscribe((s, prev) => { if (s.snapshot !== prev.snapshot) publications++; });
  try {
    for (let i = 1; i <= 8; i++) drag(1000 + i, 1);
    frame(1007);
    expect(publications).toBe(1);
    const scene = stage.hooks.scene();
    expect(scene.time).toBeCloseTo(1.007, 10);
    expect(scene.motion).toBeUndefined();
    expect(scene.player.facing).toBeCloseTo(0.04, 10);
    expect(scene.camera.heading).toBeCloseTo(0.04, 10);
    drag(1010, 620);
    key(1010, "Digit8");
    drag(1012, -620);
    expect(stage.hooks.scene().player.facing).toBeCloseTo(0.04, 10);
    frame(1016);
    expect(stage.hooks.scene().player.facing).toBeCloseTo(0.04, 10);
    expect(useFrame.getState().press).toMatchObject({
      elapsed: expect.closeTo(1.007, 8), result: { command: "sunder_armor", reason: "wrong_facing" },
    });
    expect(stage.hooks.scene().dt).toBeCloseTo(0.009, 10);
  } finally {
    stop();
    app.back();
  }
});

it.each(["keydown", "keyup", "wheel"])("keeps the full ending when %s first crosses the finish between draws", async (type) => {
  const { app, stage, key, send, frame } = await session();
  key(0, "KeyX");
  key(0, "Digit2");
  frame(19995);
  send(20002, type, { code: "KeyW", deltaY: -1 });
  expect(app.ending()).toBe(false);
  expect(app.report()).toBeNull();
  frame(20008);
  expect(app.ending()).toBe(true);
  expect(stage.hooks.scene().time).toBeCloseTo(20.008, 10);
  expect(stage.ending?.remaining).toBeCloseTo(0.592, 10);
  frame(20599);
  expect(app.report()).toBeNull();
  frame(20600);
  expect(app.report()?.tally.seconds).toBe(20);
  app.back();
});
