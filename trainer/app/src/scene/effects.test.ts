import { existsSync, readFileSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { wrap } from "../engine/wasmEngine";
import { animation as playback } from "./animation";
import * as T from "three";
import { expect, it } from "vitest";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import type { Snapshot } from "../../../contracts/engine";
import { effects, impactImpulse } from "./effects";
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

function fixture(withPlants = false) {
  const scene = new T.Scene();
  const warrior = new T.Group();
  warrior.position.z = 2.32;
  const root = new T.Group();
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
  ) {
    animation.contacts = contacts;
    const frame: SceneFrame = {
      time,
      events: [],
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
  expect(points(step(1.217, [], state)).length).toBeGreaterThan(0);
  expect(points(step(1.281, [], state))).toHaveLength(0);
});

it("lands on scene contact, follows the chosen socket while frozen and clears on reset", () => {
  const { step, anchors, points, fx } = fixture();
  const delay = { ...hit, source: "item_proc" };
  expect(points(step(0.9, [delay]))).toHaveLength(0);
  const impact = points(step(1));
  expect(impact.length).toBeGreaterThan(0);
  anchors.impact_r.position.x += 2;
  const shifted = points(step(1));
  expect(Math.min(...shifted) - Math.min(...impact)).toBeCloseTo(2);
  expect(points(step(1.217)).length).toBeGreaterThan(0);
  expect(points(step(1.281))).toHaveLength(0);
  step(2, [{ ...hit, contactTime: 2.5 }]);
  fx.reset();
  expect(step(2.5)).toHaveLength(0);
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
  const { step, points } = fixture();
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
  const landed = points(step(1, [], applied));
  const one = points(step(1.35, [], applied));
  expect(one.length).toBeGreaterThan(0);
  expect(landed.length).toBeGreaterThan(one.length);
  const full = { ...applied, targetAuras: [{ ...aura, remaining: null, stacks: 5 }] };
  expect(points(step(2, [], full))).toHaveLength(one.length * 5);
  expect(points(step(3, [], state))).toHaveLength(0);
  expect(step(4, [], { ...full, finished: true })).toHaveLength(0);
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
  const { step, points } = fixture();
  const shout = (remaining: number) => ({
    ...state,
    auras: [{ id: "battle_shout", name: "Battle Shout", remaining, stacks: 1 }],
  });
  const held = points(step(0, [], shout(11)));
  expect(held.length).toBeGreaterThan(0);
  expect(points(step(1, [], shout(10))).length).toBeGreaterThan(held.length);
  expect(points(step(1.01, [], shout(180)))).toEqual(held);
  expect(points(step(1.5, [], state)).length).toBeGreaterThan(0);
  expect(points(step(1.69, [], state))).toHaveLength(0);
  const finishing = { ...state, inExecute: true };
  const start = step(2, [], finishing);
  const steady = step(2.6, [], finishing);
  expect(points(start).length).toBeGreaterThan(0);
  expect(points(steady)).toHaveLength(0);
  expect(steady.length).toBeGreaterThan(step(3, [], state).length);
});

it("sweeps the target radius once for a Whirlwind cast and both hands, then stops", () => {
  const { setup, step, points } = fixture();
  const cast = { kind: "cast", command: "whirlwind", t: 1, contactTime: 1, queued: false } as const;
  setup.target.root.position.z = -1;
  const during = step(0.978, [cast]);
  const spin = points(during);
  const radius = Math.max(...points(during, 1.1).map(Math.abs));
  expect(Math.max(...spin.map(Math.abs))).toBeGreaterThan(radius);
  expect(radius).toBeGreaterThan(2.72);
  expect(radius).toBeLessThan(3.1);
  const hand = { ...hit, source: "whirlwind_mh" };
  expect(
    points(step(0.978, [hand, { ...hand, source: "whirlwind_oh", hand: "off" }])),
  ).toHaveLength(spin.length);
  expect(points(step(1.1)).length).toBeGreaterThan(spin.length);
  expect(points(step(1.299)).length).toBeGreaterThan(0);
  expect(points(step(1.301))).toHaveLength(0);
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
  expect(span("crit", 2)).toBeGreaterThan(1.7 * span("hit", 2.5));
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
  expect(ground(step(2.361)).length).toBeGreaterThan(0);
  expect(ground(step(2.371))).toHaveLength(0);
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
    expect(fade.length).toBeGreaterThan(after.length);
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
  expect(fade.length).toBeGreaterThan(0);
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
    const pkg = process.cwd() + "/../engine-wasm/pkg/forever_trainer_engine";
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
    expect(peak).toBeGreaterThan(3000);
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
