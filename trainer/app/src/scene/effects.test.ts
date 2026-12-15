import { existsSync, readFileSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { wrap } from "../engine/wasmEngine";
import { animation as playback, strikeContactDelay } from "./animation";
import * as T from "three";
import { expect, it } from "vitest";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import type { Snapshot } from "../../../contracts/engine";
import { effects, impactImpulse } from "./effects";
import { plateAnchor, projectedPlate } from "./effectsPlate";
import { METRES_PER_YARD, sceneWorld } from "./travel";
import { critImpact } from "./combatText";

const state = {
  started: true,
  duration: 60,
  t: 0,
  swing: { main: { remaining: 1, total: 2 }, off: null },
  auras: [],
  targetAuras: [],
  inExecute: false,
} as unknown as Snapshot;

const hit = {
  t: 42,
  kind: "damage",
  hand: "main",
  source: "mh_white",
  outcome: "hit",
  amount: 100,
  label: "Swing",
  contactTime: 1,
} as const;

function fixture(withPlants = false, barrel?: T.MeshStandardMaterial) {
  const scene = new T.Scene();
  const warrior = new T.Group();
  warrior.position.z = 2.32;
  const root = new T.Group();
  if (barrel) root.add(new T.SkinnedMesh(new T.BufferGeometry(), barrel));
  const hand = new T.Group();
  const foot = new T.Bone();
  foot.position.x = 6;
  warrior.add(foot);
  const mace = new T.Group();
  const base = new T.Object3D(),
    tip = new T.Object3D();
  base.name = "trail_base_1";
  tip.name = "trail_tip_1";
  base.position.set(2, 1, 0);
  tip.position.set(2, 2, 0);
  mace.add(base, tip);
  hand.add(mace);
  warrior.add(hand);
  function anchor(x: number) {
    const point = new T.Group();
    point.position.set(x, 1.8, 0.6);
    root.add(point);
    return point;
  }
  const anchors = {
    impact_r: anchor(0.3),
    impact_l: anchor(-0.3),
    impact_c: anchor(0),
    debuff: anchor(0.5),
    nameplate: anchor(0),
  };
  const animation: { contacts: SceneEvent[] } = { contacts: [] };
  const setup = {
    scene,
    animation,
    camera: new T.PerspectiveCamera(),
    container: {},
    assets: {
      manifest: {
        warriorClips: {
          clips: {
            attack_mh: {
              markers: { contact: 0.2, trail_start: 0.13, trail_end: 0.29 },
              trailHands: ["r"],
            },
            whirlwind: {
              markers: {
                contact: 5 / 30,
                contact_oh: 5 / 30,
                trail_start: 3 / 30,
                trail_end: 14 / 30,
                foot_r: [0, 5 / 30, 13 / 30, 17 / 30],
              },
              trailHands: ["r", "l"],
            },
          },
        },
      },
    },
    warrior: {
      root: warrior,
      bones: withPlants ? new Map([["foot_r", foot]]) : new Map(),
      sockets: { hand_r: hand },
      clips: [new T.AnimationClip("attack_mh", 0.6), new T.AnimationClip("whirlwind", 22 / 30)],
    },
    target: { root, anchors },
  } as unknown as EffectsSetup;
  setup.camera.position.z = 18;
  setup.camera.updateMatrixWorld(true);
  const fx = effects(setup);
  const mesh = scene.getObjectByName("Combat effects") as T.Mesh;
  function step(
    time: number,
    contacts: SceneEvent[] = [],
    snapshot: Snapshot | null = null,
    endingStart?: number,
    world?: SceneFrame["world"],
    selected?: boolean,
    events: SceneEvent[] = [],
  ) {
    animation.contacts = contacts;
    const frame: SceneFrame = {
      time,
      world,
      selected,
      events,
      dt: 0,
      frozen: true,
      hudVisible: false,
      snapshot,
      endingStart,
      endingDuration: 2.1,
    };
    fx.update(frame);
    const { geometry } = mesh;
    if (!mesh.visible) return [];
    return Array.from(geometry.attributes.position.array.slice(0, geometry.drawRange.count * 3));
  }
  const points = (frame: number[], above = 0.2) =>
    frame.filter((_, i) => i % 3 === 0 && frame[i + 1] > above);
  return { setup, mesh, hand, foot, anchors, step, points, fx };
}

it("suppresses predicted weapon trails when Stop has disabled swings", () => {
  const { step, hand, points } = fixture();
  const stopped = (remaining: number) => ({
    ...state,
    autoAttacking: false,
    swing: { main: { remaining, total: 2 }, off: null },
  });
  step(0.94, [], stopped(0.06));
  hand.position.x = 1;
  expect(points(step(0.98, [], stopped(0.02)))).toHaveLength(0);
});

it("gates the moving grip-to-tip sweep on the clip markers, including the predicted wind-up", () => {
  const { step, hand, points } = fixture();
  const forecast = (remaining: number) => ({
    ...state,
    swing: { main: { remaining, total: 2 }, off: null },
  });
  expect(points(step(0.92, [], forecast(0.08)))).toHaveLength(0);
  step(0.94, [], forecast(0.06));
  hand.position.x = 1;
  const arc = step(0.98, [], forecast(0.02));
  const positions = new Set(arc.map((x, i) => (i % 3 === 0 ? [x, arc[i + 1]].join(",") : "")));
  for (const xy of ["2,1", "2,2", "3,1", "3,2"]) expect(positions.has(xy)).toBe(true);
  expect(Math.max(...points(step(1, [hit], state)))).toBeGreaterThan(3);
  expect(Math.max(...points(step(1.091, [], state)))).toBeLessThan(1.5);
  expect(points(step(1.132, [], state)).length).toBeGreaterThan(0);
  const mark = points(step(1.256, [], state));
  expect(mark.length).toBeGreaterThan(0);
  expect(Math.max(...mark)).toBeLessThan(1.5);
  expect(points(step(1.367, [], state))).toHaveLength(0);
});

it("lands on scene contact, follows the chosen socket while frozen and clears on reset", () => {
  const { setup, step, anchors, points, fx } = fixture();
  const delay = { ...hit, source: "item_proc" };
  expect(points(step(0.9, [delay]))).toHaveLength(0);
  const contact = () => {
    const vertices = step(1).slice(-18);
    expect(vertices).toHaveLength(18);
    const center = new T.Vector3();
    for (let i = 0; i < vertices.length; i += 3) center.add(new T.Vector3().fromArray(vertices, i));
    const target = anchors.impact_r.getWorldPosition(new T.Vector3()).project(setup.camera);
    expect(center.divideScalar(6).project(setup.camera).x).toBeCloseTo(target.x, 6);
  };
  contact();
  anchors.impact_r.position.x += 2;
  contact();
  expect(points(step(1.132)).length).toBeGreaterThan(0);
  expect(points(step(1.31)).length).toBeGreaterThan(0);
  expect(points(step(1.367))).toHaveLength(0);
  step(2, [{ ...hit, contactTime: 2.5 }]);
  fx.reset();
  expect(step(2.5)).toHaveLength(0);
});

it("lands the live flash and its proc once at drawn contact, keeping a queued strike immediate", () => {
  const { step, points, fx } = fixture();
  const bloodthirst = { ...hit, source: "bloodthirst", elapsed: 1 };
  const proc = { ...bloodthirst, source: "windfury" };
  const events = [bloodthirst, proc];
  const due = 1 + strikeContactDelay(bloodthirst);
  const live = { ...state, elapsed: 1 };
  const drawn = events.map((event) => ({ ...event, contactTime: due }));
  const atTarget = (vertices: number[]) => points(vertices).filter((x) => Math.abs(x) < 1);
  const begin = (poses: SceneEvent[]) => atTarget(step(1, poses, live, undefined, undefined, false, events));
  expect(begin(drawn)).toHaveLength(0);
  expect(atTarget(step(due - 0.001, [], live))).toHaveLength(0);
  expect(atTarget(step(due, [], live)).length).toBeGreaterThan(0);
  expect(bloodthirst.contactTime).toBe(1);
  fx.reset();
  expect(begin(events).length).toBeGreaterThan(0);
});

it("keeps weapons dark during a manual pre-pull and forecasts contact on arrival", () => {
  const { step, points, hand } = fixture();
  const waiting = {
    ...state,
    phase: "prepull" as const,
    started: false,
    swing: { main: { remaining: 0, total: 2 }, off: null },
  };
  expect(points(step(10, [], waiting))).toHaveLength(0);
  const travel = { from: 15, to: 0, kind: "charge" as const, start: 10, duration: 0.5 };
  const departure = step(10.1, [], { ...waiting, travel, elapsed: 10.1 });
  expect(points(departure).length).toBeGreaterThan(0);
  expect(points(departure, 0.95)).toHaveLength(0);
  hand.position.x = 1;
  step(10.44, [], { ...waiting, travel, elapsed: 10.44 });
  hand.position.x = 2;
  expect(
    points(step(10.46, [], { ...waiting, travel, elapsed: 10.46 }), 0.95).length,
  ).toBeGreaterThan(0);
});

it("waits for Sunder contact, uses the snapshot stack count and removes all marks on finish", () => {
  const barrel = new T.MeshStandardMaterial();
  const { step, points } = fixture(false, barrel);
  const uniforms: Record<string, T.IUniform> = {};
  barrel.onBeforeCompile({ ...T.ShaderLib.standard, uniforms } as Parameters<typeof barrel.onBeforeCompile>[0],
    {} as T.WebGLRenderer);
  const marks = uniforms.sunderStacks;
  const aura = { id: "sunder_armor", name: "Sunder Armor" };
  const applied = { ...state, targetAuras: [{ ...aura, remaining: null, stacks: 1 }] };
  const gain = {
    ...aura,
    t: 3,
    kind: "aura",
    contactTime: 1,
    change: "gain",
    on: "target",
  } as const;
  expect(points(step(0.97, [gain], applied))).toHaveLength(0);
  expect(marks.value).toBe(0);
  const landed = points(step(1, [], applied));
  expect(landed.length).toBeGreaterThan(0);
  expect(marks.value).toBe(1);
  expect(points(step(1.37, [], applied))).toHaveLength(0);
  expect(marks.value).toBe(1);
  const full = { ...applied, targetAuras: [{ ...aura, remaining: null, stacks: 5 }] };
  expect(points(step(2, [], full))).toHaveLength(0);
  expect(marks.value).toBe(5);
  expect(points(step(3, [], state))).toHaveLength(0);
  expect(marks.value).toBe(0);
  step(3.5, [], full);
  expect(marks.value).toBe(5);
  expect(step(4, [], { ...full, finished: true })).toHaveLength(0);
  expect(marks.value).toBe(0);
});

it("does not turn a queued Heroic Strike, a failed Rend or a denial into an impact", () => {
  const { step, points } = fixture();
  const queued = {
    kind: "cast",
    t: 0,
    command: "heroic_strike",
    queued: true,
    contactTime: 1,
  } as const;
  const denied = {
    kind: "denied",
    t: 0,
    command: "execute",
    reason: "rage",
    contactTime: 1,
  } as const;
  expect(points(step(1, [queued, denied], state))).toHaveLength(0);
  const rend = { ...queued, command: "rend", queued: false, contactTime: 2 };
  const swingOnly = points(step(2, [rend], state));
  expect(swingOnly.length).toBeGreaterThan(0);
  expect(Math.min(...swingOnly)).toBeGreaterThan(1.7);
  expect(points(step(2.3, [], state))).toHaveLength(0);
});

it("keeps the snapshot authoritative for shout expiry and never repeats execute entry", () => {
  const { step, points, mesh } = fixture();
  const shout = (remaining: number) => ({
    ...state,
    auras: [{ id: "battle_shout", name: "Battle Shout", remaining, stacks: 1 }],
  });
  const held = points(step(0, [], shout(11)));
  expect(held.length).toBeGreaterThan(0);
  const opacity = () => mesh.geometry.attributes.tint.getW(mesh.geometry.drawRange.count - 1);
  const steadyGlow = opacity();
  expect(points(step(1, [], shout(9.9)))).toEqual(held);
  expect(opacity()).toBeGreaterThan(steadyGlow);
  expect(points(step(1.01, [], shout(180)))).toEqual(held);
  expect(points(step(1.5, [], state))).toHaveLength(0);
  expect(points(step(1.69, [], state))).toHaveLength(0);
  const finishing = { ...state, inExecute: true };
  const start = step(2, [], finishing);
  const steady = step(2.6, [], finishing);
  expect(start.length).toBeGreaterThan(steady.length);
  expect(points(start)).toHaveLength(0);
  expect(points(steady)).toHaveLength(0);
  expect(steady.length).toBeGreaterThan(step(3, [], state).length);
});

it("keeps the Whirlwind wind-up at the weapon and strikes both sides of the pad together", () => {
  const { step, points } = fixture();
  const cast = { kind: "cast", command: "whirlwind", t: 1, contactTime: 1, queued: false } as const;
  const hand = { ...hit, source: "whirlwind_mh" };
  const before = points(step(0.978, [cast, hand, { ...hand, source: "whirlwind_oh", hand: "off" }]));
  expect(Math.min(...before)).toBeGreaterThan(1.7);
  expect(Math.max(...before)).toBeLessThan(2.25);
  for (const time of [1, 1.1, 1.2]) {
    const cuts = points(step(time)).filter((x) => x < 1.75);
    expect(Math.min(...cuts)).toBeLessThan(-1);
    expect(Math.max(...cuts)).toBeGreaterThan(1);
    expect(Math.min(...cuts)).toBeGreaterThan(-2.1);
  }
  const marks = points(step(1.301));
  expect(marks.length).toBeGreaterThan(0);
  expect(Math.max(...marks.map(Math.abs))).toBeLessThan(1);
  expect(points(step(1.367))).toHaveLength(0);
});

it("leaves Whirlwind scuffs where the foot planted and stops them at the trail end", () => {
  const { step, foot, fx } = fixture(true);
  const cast = { kind: "cast", command: "whirlwind", t: 1, contactTime: 1, queued: false } as const;
  const distant = (sample: number[]) => sample.filter((x, i) => i % 3 === 0 && Math.abs(x) > 4.5);
  expect(distant(step(0.999, [cast]))).toHaveLength(0);
  expect(Math.max(...distant(step(1)))).toBeGreaterThan(6);
  foot.position.x = -6;
  expect(Math.min(...distant(step(1.101)))).toBeGreaterThan(4.5);
  expect(distant(step(1.144))).toHaveLength(0);
  expect(Math.min(...distant(step(1.28)))).toBeLessThan(-6);
  expect(distant(step(1.301))).toHaveLength(0);
  fx.reset();
  expect(Math.min(...distant(step(1, [cast])))).toBeLessThan(-6);
});

it("keeps the throw in flight until the blast and makes the crit wider than the normal spark", () => {
  const { step, points, hand } = fixture();
  hand.position.y = 1.2;
  const thrown = { ...hit, source: "explosive", hand: undefined };
  step(0.92, [thrown]);
  const flight = step(0.96);
  const heights = flight.filter((_, i) => i % 3 === 1);
  expect(Math.max(...heights)).toBeGreaterThan(2.2);
  expect(points(step(1)).length).toBeGreaterThan(points(flight).length);
  expect(points(step(1.45))).toHaveLength(0);
  const span = (outcome: "hit" | "crit", time: number) => {
    const xs = points(step(time, [{ ...hit, source: "item_proc", contactTime: time, outcome }]));
    return Math.max(...xs) - Math.min(...xs);
  };
  const ratio = span("crit", 2) / span("hit", 2.5);
  expect(ratio).toBeGreaterThan(1.2);
  expect(ratio).toBeLessThan(1.6);
});

it("scales the blast with lettering and gives the camera a single normalized direction", () => {
  const impulse = (amount: number, hand: "main" | "off") => {
    const crit = { ...hit, amount, hand, outcome: "crit" as const };
    const force = impactImpulse(crit)!;
    expect(force.time).toBe(crit.contactTime);
    expect(force.strength).toBe(critImpact(crit)!.strength);
    expect(Math.hypot(...force.direction)).toBeCloseTo(1);
    const { step } = fixture();
    const xyz = step(1, [crit]);
    const floor = xyz.filter((_, i) => i % 3 === 0 && xyz[i + 1] < 0.1);
    return { reach: Math.max(...floor.map(Math.abs)), lateral: force.direction[0] };
  };
  const small = impulse(300, "main"),
    large = impulse(1500, "main");
  expect(large.reach).toBeGreaterThan(small.reach);
  expect(impulse(4500, "main").reach).toBeCloseTo(large.reach);
  expect(impulse(500, "off").lateral).toBe(-large.lateral);
  expect(impactImpulse(hit)).toBeUndefined();
  expect(impactImpulse({ ...hit, amount: 0, outcome: "crit" })).toBeUndefined();
  expect(impactImpulse({ ...hit, source: "execute", outcome: "miss", amount: 0 })).toBeUndefined();
  expect(impactImpulse({ ...hit, source: "execute" })!.direction[1]).toBeLessThan(0);
});

it("keeps the ground quiet on misses and releases a landed Execute at contact", () => {
  const { step } = fixture();
  const ground = (frame: number[]) =>
    frame.filter((_, i) => i % 3 === 0 && frame[i + 1] < 0.1 && Math.abs(frame[i]) > 1.5);
  const cut = { ...hit, source: "execute", hand: undefined };
  expect(ground(step(1, [{ ...cut, outcome: "miss", amount: 0 }]))).toHaveLength(0);
  expect(ground(step(1.96, [{ ...cut, contactTime: 2 }]))).toHaveLength(0);
  expect(ground(step(2)).length).toBeGreaterThan(0);
  expect(ground(step(2.12)).length).toBeGreaterThan(0);
  expect(ground(step(2.136))).toHaveLength(0);
});

const allBuffs = [
  "Bloodrage",
  "Recklessness",
  "Reckless Swings",
  "Berserker Rage",
  "Battle Shout",
  "Mighty Rage",
  "Death Wish",
  "Berserking",
  "Flurry",
  "Enrage",
].map((name, i) => ({ name, id: "buff_" + i, stacks: 1, remaining: 5 }));

it("draws a distinct running state for each aura and only clears the one that expired", () => {
  const { step } = fixture();
  const live = { ...state, auras: allBuffs };
  const all = step(3, [], live);
  const signatures = new Set<string>();
  for (const row of allBuffs) {
    const single = fixture();
    const baseline = single.step(0, [], state);
    const solo = single.step(1, [], { ...state, auras: [row] });
    expect(solo.length).toBeGreaterThan(baseline.length);
    signatures.add(JSON.stringify(solo.slice(baseline.length)));
    const rest = { ...state, auras: allBuffs.filter((a) => a !== row) };
    const { step } = fixture();
    step(1, [], live);
    const fade = step(2, [], rest);
    const after = step(3, [], rest);
    expect(fade).toEqual(fixture().step(2, [], rest));
    expect(fade).toHaveLength(after.length);
    expect(after.length + solo.length - baseline.length).toBe(all.length);
    expect(step(3, [], live)).toEqual(all);
  }
  expect(signatures.size).toBe(allBuffs.length);
});

it("previews Enrage without a fight and honors its exact fade and live snapshot", () => {
  const { step, points } = fixture();
  const enrage = {
    kind: "aura",
    on: "self",
    name: "Enrage",
    id: "buff_1",
    change: "gain",
    t: 1,
    contactTime: 1,
  } as const;
  expect(points(step(1, [enrage])).length).toBeGreaterThan(0);
  expect(points(step(12.99)).length).toBeGreaterThan(0);
  const fade = points(step(13));
  expect(fade).toHaveLength(0);
  expect(points(step(13.19))).toHaveLength(0);
  expect(points(step(14, [{ ...enrage, contactTime: 14 }], state))).toHaveLength(0);
});

it("waits for the final strike, catches the landing at 16/30 s and clears the ending", () => {
  const { step, points } = fixture();
  const at = (t: number) => step(t, [], state, 1);
  expect(at(0.99)).toEqual(step(0.99, [], state));
  const burst = at(1);
  expect(points(burst).length).toBeGreaterThan(0);
  expect(at(1)).toEqual(burst);
  expect(at(1 + 16 / 30 + 0.00001).length).toBeGreaterThan(at(1 + 16 / 30 - 0.00001).length);
  expect(at(1.7).length).toBeGreaterThan(0);
  expect(at(2.03)).toHaveLength(0);
  expect(at(3.11)).toHaveLength(0);
  const start = step(4, [{ kind: "phase", t: 0, contactTime: 4, phase: "start" }], state);
  expect(start.length).toBeGreaterThan(0);
  expect(step(4.5, [], state)).toEqual(fixture().step(4.5, [], state));
});

it("shows the instant potion on the paired cooldown without inventing a timed aura", () => {
  const { step, points } = fixture();
  const timer = (n: number) => ({ usable: false, cooldown: { total: 120, remaining: n } });
  const event = { kind: "cast", command: "use_8", t: 1, contactTime: 1, queued: false } as const;
  const solo = { ...state, commands: { use_8: timer(120), use_9: timer(0) } };
  expect(points(step(1, [event], solo))).toHaveLength(0);
  const paired = { ...state, commands: { use_8: timer(120), use_9: timer(120) } };
  expect(points(step(2, [{ ...event, contactTime: 2 }], paired)).length).toBeGreaterThan(0);
  expect(points(step(2.5, [], paired))).toHaveLength(0);
});

const fragments = ["clips", "armor", "target"].map(
  (name) => "../art/out/manifest.d/" + name + ".json",
);
it.skipIf(fragments.some((path) => !existsSync(path)))(
  "fits a high-haste WASM fight in a single batch with both published trail lines",
  async () => {
    const manifest = Object.assign(
      {},
      ...fragments.map((path) => JSON.parse(readFileSync(path, "utf8")).assets),
    );
    const data = readFileSync("../art/out/" + manifest.warriorClips.path);
    const { scene: root, animations: clips } = await new GLTFLoader().parseAsync(
      Uint8Array.from(data).buffer,
      "",
    );
    const { setup } = fixture();
    const bones = new Map<string, T.Bone>();
    root.traverse((o) => {
      if (o instanceof T.Bone) bones.set(o.name, o);
    });
    const sockets: EffectsSetup["warrior"]["sockets"] = {};
    for (const slot of ["mainHand", "offHand"]) {
      const { model, socket } = manifest.weapons.slots[slot];
      const grip = root.getObjectByName(socket)!;
      const weapon = new T.Group();
      weapon.name = model;
      for (const name of ["trail_base", "trail_tip"]) {
        const point = new T.Object3D();
        point.name = name;
        point.position.fromArray(manifest.weapons.trails[model][name]);
        weapon.add(point);
      }
      grip.add(weapon);
      sockets[slot === "mainHand" ? "hand_r" : "hand_l"] = grip;
    }
    root.position.z = 2.32;
    root.rotation.y = Math.PI;
    setup.scene = new T.Scene();
    setup.assets.manifest = manifest;
    Object.assign(setup.warrior, { bones, root, sockets, clips });
    setup.animation = playback(setup);
    const fx = effects(setup);
    const mesh = setup.scene.getObjectByName("Combat effects") as T.Mesh;
    const pkg = (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") + "/forever_trainer_engine";
    const wasm = await import(pkg + ".js");
    wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const engine = wrap(wasm);
    const config = engine.defaultConfig("troll");
    config.gear.find((g) => g.slot === "mainHand")!.id = 14555;
    config.gear.find((g) => g.slot === "offHand")!.id = 13368;
    config.encounter.duration = 24;
    config.encounter.variation = 0;
    const session = engine.createSession(config, 5, "autopilot");
    session.start();
    let peak = 0,
      min = Infinity;
    const elapsed: number[] = [];
    const dt = 1 / 120;
    try {
      for (let i = 1; i <= 2881; i++) {
        const time = i * dt;
        const events = session.advance(dt).map((e) => ({ ...e, contactTime: time }));
        const snapshot = session.snapshot();
        const frame = { time, dt, events, snapshot, frozen: false, hudVisible: true };
        setup.animation.update(frame);
        const start = performance.now();
        fx.update(frame);
        elapsed.push(performance.now() - start);
        if (snapshot.finished) break;
        peak = Math.max(peak, mesh.geometry.drawRange.count);
        min = Math.min(min, mesh.geometry.drawRange.count);
      }
    } finally {
      session.dispose();
    }
    expect(mesh.visible).toBe(false);
    expect(peak).toBeLessThan(mesh.geometry.attributes.position.count);
    expect(peak).toBeGreaterThan(2 * min);
    expect(peak).toBeLessThan(3000);
    expect(setup.scene.children).toHaveLength(1);
    expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    elapsed.sort((a, b) => a - b);
    if (process.env.EFFECTS_PROFILE)
      console.log({
        frames: elapsed.length,
        peakVertices: peak,
        medianMs: elapsed[Math.floor(elapsed.length / 2)],
        p99Ms: elapsed[Math.floor(elapsed.length * 0.99)],
        maxMs: elapsed.at(-1),
      });
  },
);

it("places the plate over the target through turns and hides a target offscreen or behind the eye", () => {
  const { setup, anchors } = fixture();
  const { root } = setup.target;
  anchors.nameplate.position.set(0, 4.55, 0);
  const center = projectedPlate(setup);
  expect(center.visible).toBe(true);
  expect(center.x).toBeCloseTo(0.5);
  expect(center.y).toBeLessThan(center.crestY);
  expect(center.crestY - center.y).toBeLessThan(0.005);
  root.position.x = 6;
  expect(projectedPlate(setup).x).toBeGreaterThan(0.84);
  root.position.x = 10;
  expect(projectedPlate(setup).visible).toBe(false);
  root.position.set(0, 0, 25);
  expect(projectedPlate(setup).visible).toBe(false);
  root.position.set(0, -5, 0);
  expect(projectedPlate(setup).y).toBeLessThan(0.568);
});

it("keeps the bar over the translated horns across the front and sides of the stationary plinth", () => {
  const { setup, anchors } = fixture();
  const { root } = setup.target;
  const { camera } = setup;
  camera.position.set(0.9, 20.4, 33);
  camera.aspect = 1728 / 1117;
  camera.fov = 54;
  camera.lookAt(0, 1.7, 4.5 * METRES_PER_YARD);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  root.position.set(1, 0, -1.2);
  root.rotation.y = Math.PI;
  for (const [x, z] of [[0, 0], [0, -1.7948], [-1.98, 0], [1.98, 0], [0, 1.7948]]) {
    anchors.nameplate.position.set(x, 4.55, z);
    const sample = projectedPlate(setup);
    const horn = (side: number) => root.localToWorld(
      new T.Vector3(x + side * 1.151, 3.54, z - 0.245),
    ).project(camera).y;
    const crest = (1 - Math.max(horn(-1), horn(1))) / 2;
    expect(sample.visible).toBe(true);
    expect(sample.crestY).toBeCloseTo(crest, 6);
    expect(sample.y).toBeCloseTo(crest - 0.003, 6);
  }
});

it("shares each draw's plate projection with text and changes only moving style values", () => {
  const { setup, anchors } = fixture();
  const plate = { visibility: "", translate: "" };
  const alerts: string[] = [];
  const windows = { setProperty(name: string) { alerts.push(name); } };
  const rack = { visibility: "", translate: "" };
  const classes: Record<string, unknown[]> = {
    nameplate: [{ style: plate }],
    plateDebuffs: [{ style: rack }],
    windows: [{ style: { ...windows, removeProperty() {} } }],
  };
  const container = {
    ownerDocument: { getElementsByClassName: (name: string) => classes[name] },
  } as unknown as HTMLElement;
  const update = plateAnchor({ ...setup, container });
  const frame = { time: 1 } as SceneFrame;
  anchors.nameplate.position.set(0, 4.55, 0);
  update(true, frame);
  const first = projectedPlate(setup, frame);
  const translation = plate.translate;
  alerts.length = 0;
  anchors.nameplate.position.x = 0.8;
  update(true, frame);
  expect(projectedPlate(setup, frame)).toBe(first);
  expect(alerts).toEqual([]);
  update(true, { ...frame });
  expect(alerts).toEqual(["--plate-x"]);
  expect(plate.translate).not.toBe(translation);
  expect(rack.translate).toBe(plate.translate);
  const next = { visibility: "", translate: "" };
  classes.plateDebuffs[0] = { style: next };
  update(true, { ...frame });
  expect(next.translate).toBe(plate.translate);
  anchors.nameplate.position.z = 20;
  update(true, { ...frame });
  expect(plate.visibility).toBe("hidden");
  expect(next.visibility).toBe("hidden");
  update(false);
  expect(plate.translate).toBe("");
  expect(next.visibility).toBe("");
});

it("shows the true enemy front independently of the visible impact pad and the player's facing", () => {
  const { step } = fixture();
  const world = sceneWorld(state);
  const tip = () => {
    const frame = step(1, [], state, undefined, world);
    const points = frame.flatMap((v, i) => i % 3 ? [] : [[v, frame[i + 2]]]);
    return points.sort(([a, b], [c, d]) => Math.hypot(c, d) - Math.hypot(a, b))[0];
  };
  expect(tip()[1]).toBeLessThan(-1.8);
  world.player.facing = -Math.PI / 2;
  world.target.facing = Math.PI / 2;
  expect(tip()[0]).toBeGreaterThan(1.8);
  world.target.facing = Math.PI;
  expect(tip()[1]).toBeGreaterThan(1.8);
});

it("puts two forward tips outside the width of the moving rail even with the center hidden", () => {
  const { step } = fixture();
  const world = sceneWorld(state);
  for (const facing of [0, Math.PI / 2, Math.PI * 0.85, Math.PI]) {
    world.target.facing = facing;
    const frame = step(1, [], state, undefined, world);
    const tips = [];
    for (let i = 0; i < frame.length; i += 3) {
      const x = frame[i], z = frame[i + 2];
      const across = Math.cos(facing) * x + Math.sin(facing) * z;
      const ahead = Math.sin(facing) * x - Math.cos(facing) * z;
      if (Math.abs(across) > 1.4 && ahead > 1.1) tips.push(across);
    }
    expect(Math.max(...tips)).toBeCloseTo(1.46);
    expect(Math.min(...tips)).toBeCloseTo(-1.46);
  }
});

it("clears and restores selection without interrupting live damage or ground warnings", () => {
  const { step, points } = fixture();
  const world = sceneWorld(state);
  const selected = step(0, [], state, undefined, world);
  expect(selected.length).toBeGreaterThan(0);
  expect(step(0, [], state, undefined, world, false)).toHaveLength(0);
  expect(step(0, [], state, undefined, world, true)).toEqual(selected);
  const area = { id: "a", name: "one", position: { x: 7, y: 0, z: 0 }, radius: 1, start: 0, duration: 3 };
  const hazard = { ...world, areas: [area] };
  const unselected = step(1, [hit], state, undefined, hazard, false);
  expect(Math.max(...unselected)).toBe(8);
  expect(points(unselected).length).toBeGreaterThan(0);
  expect(step(1, [], state, undefined, hazard, true)).toHaveLength(unselected.length + selected.length);
});

it("draws each active area in scene metres using pull time and removes it on list change or expiry", () => {
  const { step } = fixture();
  const a = { id: "a", name: "first", position: { x: 7, y: 0, z: 2 }, radius: 1.5, start: 1, duration: 2 };
  const b = { ...a, id: "b", position: { x: -6, y: 0, z: 3 }, radius: 2, start: 2 };
  const world = { ...sceneWorld(state), areas: [a, b] };
  const range = (t: number) => {
    const coords = step(t + 20, [], { ...state, t }, undefined, world);
    const xs = coords.filter((_, i) => i % 3 === 0);
    return [Math.min(...xs), Math.max(...xs)];
  };
  const idle = range(0.99);
  expect(range(1)).toEqual([idle[0], 8.5]);
  expect(range(2)).toEqual([-8, 8.5]);
  world.areas = [a];
  expect(range(2.1)).toEqual([idle[0], 8.5]);
  world.areas = [a, b];
  expect(range(3)).toEqual([-8, idle[1]]);
  expect(range(4)).toEqual(idle);
});

it("continues an active preparation area across the clock change at pull", () => {
  const { step, mesh } = fixture();
  const area = { id: "a", name: "one", position: { x: 7, y: 0, z: 0 }, radius: 1, start: 3, duration: 2 };
  const render = (snapshot: Snapshot, start: number) => {
    const world = { ...sceneWorld(snapshot), areas: [{ ...area, start }] };
    const drawing = step(snapshot.elapsed!, [], snapshot, undefined, world, false);
    return drawing.length ? -mesh.geometry.attributes.falloff.getZ(0) - 2 : 0;
  };
  const prep = { ...state, phase: "prepull" as const, started: false, elapsed: 3.5 };
  const fight = { ...state, phase: "fight" as const, started: true, elapsed: 3.5 };
  expect(render({ ...prep, elapsed: 2.9 }, 3)).toBe(0);
  expect(render(prep, 3)).toBe(0.75);
  expect(render(fight, -0.5)).toBe(0.75);
  expect(render({ ...fight, elapsed: 4, t: 0.5 }, -0.5)).toBe(0.5);
  expect(render({ ...fight, elapsed: 5, t: 1.5 }, -0.5)).toBe(0);
});

it("pins a running scuff to the planted foot, including through a redraw and after a turn", () => {
  const { step, setup, foot } = fixture(true);
  const world = sceneWorld(state);
  world.player.velocity.z = -3;
  const render = (time: number) => step(time, [], state, undefined, world);
  const idle = render(0);
  setup.animation.footfalls = [{ time: 0.1, side: "r", gait: "run", strength: 0.84 }];
  const plant = render(0.1);
  expect(plant.length).toBeGreaterThan(idle.length);
  expect(render(0.1)).toEqual(plant);
  setup.animation.footfalls = [];
  foot.position.x = -6;
  world.player.facing = Math.PI;
  setup.warrior.root.position.z -= 0.42;
  const drift = render(0.21).filter((_, i) => i % 3 === 0);
  expect(Math.min(...drift)).toBeGreaterThan(-1.8);
  expect(Math.max(...drift)).toBeGreaterThan(6);
  expect(render(0.47)).toEqual(idle);
});

it("leaves takeoff on the floor, never creates midair steps and lands at the new place", () => {
  const { step, setup, points } = fixture();
  const world = sceneWorld(state);
  setup.warrior.root.position.x = -5;
  const render = (time: number, air: boolean) => step(time, [], { ...state, airborne: air }, undefined, world);
  const baseline = render(0, false);
  setup.warrior.root.position.y = 1;
  const launch = render(0.1, true);
  expect(Math.max(...points(launch))).toBeLessThan(-3);
  setup.warrior.root.position.x = 5;
  expect(Math.max(...points(render(0.2, true)))).toBeLessThan(-3);
  setup.animation.footfalls = [{ time: 0.5, side: "l", gait: "run", strength: 0.8 }];
  expect(render(0.5, true)).toEqual(baseline);
  setup.animation.footfalls = [{ time: 0.8, side: "l", gait: "land", strength: 1 }];
  setup.warrior.root.position.y = 0;
  const landing = points(render(0.8, false));
  expect(landing.length).toBeGreaterThan(0);
  expect(Math.max(...landing) - Math.min(...landing)).toBeLessThan(1.15);
  expect(Math.min(...landing)).toBeGreaterThan(4.2);
  setup.animation.footfalls = [];
  expect(render(1.02, false)).toEqual(baseline);
});

it("keeps a dash wake attached to travelled soil through pull and arrest, with the same path at 30 and 120 Hz", () => {
  function take(hz: number) {
    const { step, setup, points } = fixture();
    const world = sceneWorld(state);
    world.player.velocity.x = 10;
    const travel = { start: 1, duration: 0.5, from: 15, to: 4.5, kind: "charge" as const };
    setup.warrior.root.position.x = -5;
    const idle = step(0, [], state, undefined, world);
    for (let i = 0; i < hz / 2; i++) {
      setup.warrior.root.position.x = -5 + 10 * i / hz;
      const now = 1 + i / hz;
      const trail = step(now, [], { ...state, autoAttacking: false, travel, elapsed: now }, undefined, world);
      if (i === hz / 2 - 1) {
        const moving = points(trail);
        expect(Math.min(...moving)).toBeLessThan(-3.1);
        expect(Math.max(...moving)).toBeLessThan(0.32);
      }
    }
    world.player.velocity.x = 0;
    setup.warrior.root.position.x = 0;
    const arrived = step(1.5, [{ kind: "phase", phase: "start", contactTime: 1.5, t: 0 }], state, undefined, world);
    expect(Math.min(...points(arrived))).toBeLessThan(-3);
    setup.warrior.root.position.x = 5;
    expect(Math.max(...points(step(1.56, [], state, undefined, world)))).toBeLessThan(2);
    expect(step(1.91, [], state, undefined, world)).toEqual(idle);
    return arrived;
  }
  expect(take(30)).toEqual(take(120));
});

it("keeps fast dash dust on the travelled path for its full life at yard scale", () => {
  const { setup, step, points } = fixture();
  const travel = { start: 1, duration: 0.5, from: 25, to: 4.5, kind: "charge" as const };
  const world = sceneWorld(state);
  const distance = (travel.from - travel.to) * METRES_PER_YARD;
  world.player.velocity.x = distance / travel.duration;
  setup.warrior.root.position.x = -distance;
  const idle = step(0, [], state, undefined, world);
  step(1, [], { ...state, travel, autoAttacking: false }, undefined, world);
  setup.warrior.root.position.x = 0;
  world.player.velocity.x = 0;
  const arrived = points(step(1.5, [], state, undefined, world));
  expect(Math.min(...arrived)).toBeLessThan(-distance * 0.69);
  expect(Math.min(...arrived)).toBeGreaterThan(-distance * 0.87);
  expect(step(1.9, [], state, undefined, world)).toEqual(idle);
});

it("stops predicted windup for range, facing and a hidden tool despite a visible prop on the same hand", () => {
  const { step, points, hand } = fixture();
  const poised = { ...state, swing: { main: { remaining: 0.04, total: 2 }, off: null } };
  expect(points(step(0.9, [], { ...poised, inMelee: false }))).toHaveLength(0);
  expect(points(step(0.91, [], { ...poised, facingTarget: false }))).toHaveLength(0);
  expect(points(step(0.92, [], poised)).length).toBeGreaterThan(0);
  hand.children[0].visible = false;
  const flask = new T.Group();
  flask.name = "potion";
  hand.add(flask);
  expect(points(step(0.93, [], poised))).toHaveLength(0);
});

it("keeps a moving Whirlwind at the body and its dust out of the air when the target is distant", () => {
  const { step, setup } = fixture(true);
  setup.warrior.root.position.set(-12, 1, 0);
  const cast = { kind: "cast", command: "whirlwind", t: 1, contactTime: 1, queued: false } as const;
  const frame = step(1, [cast], { ...state, airborne: true });
  const spin = frame.filter((_, i) => i % 3 === 0 && frame[i + 1] > 0.2);
  expect(spin.length).toBeGreaterThan(0);
  expect(Math.min(...spin)).toBeGreaterThan(-15.2);
  expect(Math.max(...spin)).toBeLessThan(-8.8);
  expect(frame.filter((v, i) => i % 3 === 1 && frame[i - 1] < -2 && v < 1.5)).toHaveLength(0);
});

it("waits for release before sampling the throwing hand, then flies independently until impact", () => {
  const { step, hand, points } = fixture();
  const event = { ...hit, source: "thorium_grenade", hand: undefined };
  hand.position.set(-5, 1, 2);
  expect(points(step(0.7, [event]))).toHaveLength(0);
  expect(points(step(0.859))).toHaveLength(0);
  hand.position.x = 4;
  expect(Math.min(...points(step(0.86)))).toBeGreaterThan(3);
  hand.position.x = -7;
  expect(Math.min(...points(step(0.92)))).toBeGreaterThan(0);
  expect(Math.max(...points(step(1)).map(Math.abs))).toBeLessThan(2.5);
});

it("keeps the off-hand flash centred on the projected pad as the camera turns", () => {
  const { setup, step, anchors } = fixture();
  const { camera } = setup;
  const contact = { ...hit, source: "oh_white", hand: "off" } as const;
  for (const [i, turn] of [0.18, -0.27, 0.32].entries()) {
    camera.rotation.y = turn;
    camera.updateMatrixWorld(true);
    const f = step(1 + i / 20, i ? [] : [contact]);
    const core = new T.Vector3();
    for (let j = f.length - 18; j < f.length; j += 3) core.add(new T.Vector3().fromArray(f, j));
    core.divideScalar(6).project(camera);
    const pad = anchors.impact_l.getWorldPosition(new T.Vector3()).project(camera);
    expect(core.x).toBeCloseTo(pad.x, 6);
    expect(core.y).toBeCloseTo(pad.y, 6);
  }
});

it("carries an airborne Intercept above the ground without kicking dust up below it", () => {
  const { setup, step } = fixture();
  const world = sceneWorld(state);
  const travel = { start: 3, duration: 0.5, from: 15, to: 4.5, kind: "intercept" as const };
  world.player.grounded = false;
  world.player.position.y = 1;
  world.player.velocity.x = 10;
  setup.warrior.root.position.set(-7, 1, 0);
  setup.animation.footfalls = [{ gait: "intercept", side: "r", time: 3, strength: 0.9 }];
  const air = step(3.2, [], { ...state, autoAttacking: false, travel, elapsed: 3.2 }, undefined, world);
  const ribbons = air.filter((_, i) => i % 3 === 1 && air[i - 1] < -2.5);
  expect(ribbons.length).toBeGreaterThan(0);
  expect(Math.min(...ribbons)).toBeGreaterThan(1);
});

it("samples the visible edge at contact, then carries the strike with the target's reaction", () => {
  const { step, hand, setup, anchors } = fixture();
  const core = (frame: number[]) => {
    const p = new T.Vector3();
    for (let i = frame.length - 18; i < frame.length; i += 3) p.add(new T.Vector3().fromArray(frame, i));
    return p.divideScalar(6).project(setup.camera);
  };
  const pad = anchors.impact_r;
  const expected = () => pad.localToWorld(new T.Vector3(-0.18, 0.73, 0)).project(setup.camera);
  hand.position.set(-1.88, 1.05, -1.68);
  const first = core(step(1, [hit]));
  expect(first.y).toBeCloseTo(expected().y, 5);
  expect(first.x).toBeCloseTo(expected().x, 5);
  hand.position.set(4, 0, 0);
  pad.rotation.z = 0.4;
  const kicked = core(step(1.08));
  expect(kicked.x).toBeCloseTo(expected().x, 5);
  expect(kicked.y).toBeCloseTo(expected().y, 5);
});

it("distinguishes remote armour stacks from the player's own delayed Sunder", () => {
  const { step, fx, points } = fixture();
  const aura = { id: "sunder_armor", name: "Sunder Armor" };
  const applied = { ...state, targetAuras: [{ ...aura, remaining: null, stacks: 3 }] };
  const stack = { ...aura, kind: "aura", t: 3, change: "refresh", on: "target", contactTime: 3.12 } as const;
  const cast = { kind: "cast", command: "sunder_armor", t: 3, queued: false, contactTime: 3.12 } as const;
  const base = points(step(1, [], applied)).length;
  step(3, [stack], applied);
  const remote = points(step(3.12, [], applied)).length;
  expect(remote).toBeGreaterThan(base);
  expect(points(step(3.31, [], applied))).toHaveLength(base);
  fx.reset();
  step(3, [cast, stack], applied);
  expect(points(step(3.12, [], applied)).length).toBeGreaterThan(2 * remote);
  expect(points(step(3.32, [], applied)).length).toBeGreaterThan(base);
  expect(points(step(3.49, [], applied))).toHaveLength(base);
});

it("reserves a shield effect for its actor's active state and a heal for a real increase", () => {
  const { step, points } = fixture();
  const actor = { ...sceneWorld(state).player, name: "Troll", health: 20, maxHealth: 30 };
  const shield = { id: "shield_wall", name: "Shield Wall", remaining: 12, stacks: 1 };
  const snapshot = { ...state, actors: [{ ...actor, auras: [shield] }] };
  expect(points(step(0, [], snapshot)).length).toBeGreaterThan(0);
  step(0.1, [], state);
  const health = { t: 1, kind: "health", actorId: "player", source: "major_healthstone", contactTime: 1, current: 30, max: 30, amount: 10 } as const;
  expect(points(step(0.9, [health], state))).toHaveLength(0);
  expect(points(step(1, [], state)).length).toBeGreaterThan(0);
  expect(points(step(2, [{ ...health, contactTime: 2, source: "regeneration" }], state))).toHaveLength(0);
  expect(points(step(3, [{ ...health, contactTime: 3, amount: 0 }], state))).toHaveLength(0);
});

it("draws distinct reactive contacts only when the attack lands and never at Slam cast start", () => {
  const { step, points, hand } = fixture();
  hand.children[0].visible = false;
  const cast = { t: 0, contactTime: 0, kind: "cast", command: "slam", queued: false } as const;
  expect(points(step(0, [cast], state))).toHaveLength(0);
  const kinds = ["pummel", "shield_bash", "slam", "cleave", "thunder_clap", "mocking_blow", "spearing_strike"];
  const normal = points(step(1, [hit], state));
  const miss = points(step(2, [{ ...hit, outcome: "miss", amount: 0, contactTime: 2 }], state));
  for (let i = 0; i < kinds.length; i++) {
    const time = 3 + i * 2;
    const strike = { ...hit, contactTime: time, source: kinds[i] };
    expect(points(step(time, [strike], state)).length).toBeGreaterThan(normal.length);
    const failed = { ...strike, outcome: "miss", amount: 0, contactTime: time + 1 } as const;
    expect(points(step(time + 1, [failed], state))).toHaveLength(miss.length);
  }
});

it("keeps the Flurry shimmer on the moving tip and bounded through zoom", () => {
  const { setup, step, mesh, hand } = fixture();
  const { camera } = setup;
  const aura = { id: "flurry", name: "Flurry", remaining: 10, stacks: 3 };
  const edge = new T.Color(0x51dfff);
  function shimmer(distance: number) {
    camera.position.set(0, 0.74, 2.32 + distance);
    camera.fov = 54;
    camera.aspect = 1728 / 1117;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    step(1, [], { ...state, auras: [aura] });
    const { attributes, drawRange } = mesh.geometry;
    const xs: number[] = [];
    for (let i = 0; i < drawRange.count; i++) {
      if (Math.abs(attributes.tint.getX(i) - edge.r) > 0.00001) continue;
      const v = new T.Vector3().fromBufferAttribute(attributes.position, i);
      if (v.x > 1) xs.push(v.project(camera).x * 864);
    }
    return { middle: (Math.min(...xs) + Math.max(...xs)) / 2, width: Math.max(...xs) - Math.min(...xs) };
  }
  const play = shimmer(18.5);
  expect(play.width).toBeGreaterThan(15);
  expect(play.width).toBeLessThan(26);
  hand.position.x = 0.5;
  const moved = shimmer(18.5);
  expect(moved.middle - play.middle).toBeCloseTo(0.5 * camera.projectionMatrix.elements[0] * 864 / 18.5);
  const close = shimmer(3.5);
  expect(close.width).toBeGreaterThan(play.width);
  expect(close.width).toBeLessThan(52);
});

it("keeps the queued ground aim through release and detonates an aimed miss on the soil alone", () => {
  const { fx, step, hand, setup } = fixture();
  const current = { ...state, commands: {} };
  const world = sceneWorld(current);
  const frame = (time: number, events: SceneEvent[] = []) =>
    step(time, events, current, undefined, world, false);
  const command = "use_9";
  const ground = { x: 14, z: -6 };
  fx.pressed!({ command, ground, t: 1, outcome: "queued" });
  expect(frame(1)).toHaveLength(0);
  expect(frame(1.1)).toHaveLength(0);
  const cast = { kind: "cast", command, queued: true, t: 1.2, contactTime: 1.36 } as const;
  const missed = { ...hit, source: "explosive", t: 1.2, amount: 0, outcome: "miss", contactTime: 1.5 } as const;
  expect(frame(1.2, [cast, missed])).toHaveLength(0);
  hand.position.y = 1.4;
  expect(frame(1.36).length).toBeGreaterThan(0);
  hand.position.x = -6;
  setup.target.root.position.x = -8;
  const airborne = frame(1.48).filter((_, i) => i % 3 === 0);
  expect(Math.min(...airborne)).toBeGreaterThan(3);
  const explosion = frame(1.5);
  const xs = explosion.filter((_, i) => i % 3 === 0);
  const zs = explosion.filter((_, i) => i % 3 === 2);
  expect(Math.min(...xs)).toBeGreaterThan(4.8);
  expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(ground.x * METRES_PER_YARD);
  expect((Math.max(...zs) + Math.min(...zs)) / 2).toBeCloseTo(ground.z * METRES_PER_YARD);
  expect(frame(1.94)).toHaveLength(0);
});

it("keeps aimed splash damage on its victim and clears a canceled throw before a fresh cast", () => {
  const { fx, step } = fixture();
  const command = "thorium_grenade";
  const events = [
    { kind: "cast", command, queued: false, t: 1, contactTime: 1 },
    { ...hit, t: 1, source: command, hand: undefined },
  ] as const;
  const points = () => step(1, [...events], state, undefined, undefined, false);
  const unaimed = points();
  fx.reset();
  fx.pressed!({ t: 1, command, outcome: "cast", ground: { x: 2, z: 0 } });
  const floorAndVictim = points();
  expect(floorAndVictim.length).toBeGreaterThan(unaimed.length);
  const center = floorAndVictim.slice(-18).filter((_, i) => i % 3 === 0);
  expect(Math.abs(center.reduce((x, y) => x + y) / center.length)).toBeLessThan(0.1);
  fx.pressed!({ t: 1, command, outcome: "queued", ground: { x: 12, z: 0 } });
  fx.reset();
  fx.pressed!({ t: 1, command, outcome: "denied", ground: { x: -15, z: 0 } });
  expect(points()).toEqual(unaimed);
});
