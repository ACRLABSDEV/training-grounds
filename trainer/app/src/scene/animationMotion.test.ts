import { expect, it, vi } from "vitest";
import * as T from "three";
import type { Snapshot } from "../../../contracts/engine";
import type { AnimationSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { animation } from "./animation";
import { motionPlayer, type Gait } from "./animationMotion";
import { METRES_PER_YARD, sceneWorld } from "./travel";
import { itemProps } from "./warriorProps";

const speed = 7 * METRES_PER_YARD;
const run = { loop: true, duration: 0.8, metersPerSecond: speed };
const strafe = { loop: true, duration: 0.6, metersPerSecond: speed };
const gaits: Record<string, Gait> = {
  run,
  run_l: run,
  run_r: run,
  strafe_l: strafe,
  strafe_r: strafe,
  turn_r: { loop: true, duration: 0.6, radiansPerSecond: Math.PI },
  turn_l: { loop: true, duration: 0.6, radiansPerSecond: Math.PI },
  backpedal_l: { loop: true, duration: 0.7, metersPerSecond: 4.5 * METRES_PER_YARD },
  walk_back_r: { loop: true, duration: 0.9, metersPerSecond: 2.5 * METRES_PER_YARD },
  jump: { loop: false, duration: 0.8 },
  land: { loop: false, duration: 0.2 },
  intercept: { loop: false, duration: 0.5, metersPerSecond: speed * 3,
    markers: { travel: 0.1, arrive: 0.35, foot_l: [28 / 60] }, plantWindows: { foot_r: [[0, 2 / 60]] } },
  arrive: { loop: false, duration: 0.25 },
};

function frame(time: number, dt: number, events: SceneEvent[] = []) {
  const snapshot = {
    elapsed: time, t: time, duration: 60, started: true, swing: { main: { remaining: 2 }, off: null },
  } as Snapshot;
  return { snapshot, dt, time, world: sceneWorld(snapshot), frozen: true, events, hudVisible: true } satisfies SceneFrame;
}

it("keeps stride phase through turns, direction reversals and a speed boost, without double stepping", () => {
  const gait = motionPlayer(gaits);
  const forward = frame(0.2, 0.2);
  forward.world.player.velocity.z = -speed;
  gait.update(forward);
  expect(gait.poses.get("run")?.time).toBeCloseTo(0.2);
  expect(gait.footfalls).toEqual([expect.objectContaining({ side: "l", gait: "run", time: 0 })]);
  const right = frame(0.3, 0.1);
  right.world.player.facing = Math.PI / 2;
  right.world.player.velocity.z = speed * 1.5;
  gait.update(right);
  expect(gait.poses.get("strafe_r")?.time).toBeCloseTo(0.3);
  expect(gait.footfalls).toEqual([expect.objectContaining({ side: "r", time: 0.3 })]);
  gait.update({ ...right, dt: 0 });
  expect(gait.footfalls).toEqual([]);
  const left = frame(0.32, 0.02);
  left.world.player.velocity.x = -speed;
  gait.update(left);
  expect(gait.poses.get("strafe_l")?.time).toBeCloseTo(0.32);
  expect([...gait.poses.values()].reduce((n, pose) => n + pose.weight, 0)).toBeCloseTo(1);
  left.dt = 0.28;
  left.time = 0.6;
  gait.update(left);
  expect(gait.footfalls[0]).toMatchObject({ side: "l", gait: "strafe_l" });
  expect(gait.poses.size).toBe(1);
});

it("emits exactly one onset on a held direction even when the key-down frame has zero duration", () => {
  const gait = motionPlayer(gaits);
  gait.update(frame(0, 0));
  const held = frame(0, 0);
  held.world.player.velocity.z = -speed;
  gait.update(held);
  expect(gait.footfalls).toEqual([expect.objectContaining({ side: "l", gait: "run", time: 0 })]);
  gait.update(held);
  expect(gait.footfalls).toEqual([]);
  gait.update({ ...held, dt: 1 / 60, time: 1 / 60 });
  expect(gait.footfalls).toEqual([]);
});

it("retraces a lateral stride on reversal and stamps each incoming support from the release marker", () => {
  const cycle = { ...strafe, plantWindows: { foot_l: [[0, 0.2]], foot_r: [[0.3, 0.5]] } };
  const gait = motionPlayer({ strafe_r: cycle, strafe_l: cycle });
  const move = (time: number, dt: number, x: number) => {
    const f = frame(time, dt);
    f.world.player.velocity.x = x;
    gait.update(f);
    return gait.poses.get("strafe_r")?.time;
  };
  expect(move(0.25, 0.25, speed)).toBeCloseTo(0.25);
  move(0.25, 0, 0);
  expect(move(0.25, 0, -speed)).toBeCloseTo(0.25);
  expect(gait.footfalls).toEqual([]);
  expect(move(0.35, 0.1, -speed)).toBeCloseTo(0.15);
  expect(gait.footfalls).toEqual([expect.objectContaining({ side: "l", gait: "strafe_l", time: expect.closeTo(0.3) })]);
  expect(move(0.61, 0.26, -speed)).toBeCloseTo(0.49);
  expect(gait.footfalls).toEqual([expect.objectContaining({ side: "r", gait: "strafe_l", time: expect.closeTo(0.6) })]);
  expect(move(0.66, 0.05, speed)).toBeCloseTo(0.54);
  expect(gait.footfalls).toEqual([]);
});

it("separates walking behind, faster diagonal backpedal and wrapped clockwise mouse motion", () => {
  const gait = motionPlayer(gaits);
  const f = frame(0, 0);
  const player = f.world.player;
  const diagonal = 2.5 * METRES_PER_YARD / Math.SQRT2;
  player.velocity = { x: diagonal, y: 0, z: diagonal };
  gait.update(f);
  expect(gait.poses.has("walk_back_r")).toBe(true);
  const backward = 4.5 * METRES_PER_YARD / Math.SQRT2;
  player.velocity = { x: -backward, y: 0, z: backward };
  gait.update({ ...f, dt: 0.1, time: 0.1 });
  expect(gait.poses.has("backpedal_l")).toBe(true);
  player.velocity = { x: 0, y: 0, z: 0 };
  player.facing = Math.PI - 0.05;
  gait.reset();
  gait.update(f);
  player.facing = -Math.PI + 0.05;
  gait.update({ ...f, time: 0.01, dt: 0.01 });
  expect(gait.poses.get("turn_r")?.time).toBeCloseTo(0.1 / Math.PI);
  gait.update({ ...f, time: 0.1, dt: 0.09 });
  gait.update({ ...f, time: 0.2, dt: 0.1 });
  expect(gait.poses.size).toBe(0);
});

it("retains a five millisecond turn and a complete short step inside a single presented frame", () => {
  const gait = motionPlayer(gaits);
  gait.update(frame(0, 0));
  const stopped = frame(1 / 60, 1 / 60);
  const player = stopped.world.player;
  const idle = { time: 0.001, player: { ...player }, finished: false };
  player.facing = Math.PI * 0.005;
  const turning = { time: 0.006, player: { ...player, turn: Math.PI }, finished: false };
  gait.update({ ...stopped, motion: [idle, turning] });
  expect(gait.poses.get("turn_r")?.time).toBeCloseTo(0.005, 7);
  gait.reset();
  gait.update(frame(0, 0));
  const pulse = { time: 0.006, player: { ...idle.player, velocity: { x: 0, y: 0, z: -speed } }, finished: false };
  player.facing = 0;
  gait.update({ ...stopped, motion: [idle, pulse] });
  expect(gait.poses.get("run")?.time).toBeCloseTo(0.005, 7);
  expect(gait.footfalls).toEqual([expect.objectContaining({ gait: "run", time: 0.001 })]);
});

it("uses radians per second for mouse turn detection and all of the angle for the step rate", () => {
  for (const hz of [60, 90, 120, 144, 240]) {
    const gait = motionPlayer(gaits);
    gait.update(frame(0, 0));
    for (let i = 1; i <= hz; i++) {
      const f = frame(i / hz, 1 / hz);
      f.world.player.facing = f.time;
      gait.update(f);
    }
    expect(gait.poses.get("turn_r")?.time).toBeCloseTo(1 / Math.PI, 7);
    const flick = frame(1 + 1 / hz, 1 / hz);
    flick.world.player.facing = 1 + Math.PI * 0.55;
    gait.update(flick);
    expect(gait.poses.get("turn_r")?.time).toBeCloseTo(1 / Math.PI + 0.55 - 0.6, 7);
  }
});

it("maps the actual airborne velocity through apex into a single landing", () => {
  const gait = motionPlayer(gaits);
  const f = frame(4.6, 0);
  const actor = f.world.player;
  actor.grounded = false;
  actor.velocity.y = 7.5 * METRES_PER_YARD;
  gait.update(f);
  expect(gait.footfalls[0]).toMatchObject({ gait: "jump", side: "r" });
  actor.velocity.y = 0;
  gait.update({ ...f, time: 5, dt: 0.4 });
  expect(gait.poses.get("jump")?.time).toBeCloseTo(0.4);
  expect(gait.footfalls).toHaveLength(0);
  actor.grounded = true;
  const landing = { ...f, time: 5.4, dt: 0.4 };
  gait.update(landing);
  expect(gait.footfalls[0]).toEqual({ gait: "land", side: "l", time: 5.4, strength: 1 });
  gait.update({ ...landing, dt: 0 });
  expect(gait.footfalls).toHaveLength(0);
});

it("stretches the dash middle without losing the arrival or restarting in a hold", () => {
  const gait = motionPlayer(gaits);
  const f = frame(3.1, 0.1);
  f.snapshot.travel = { kind: "intercept", start: 3, duration: 1, from: 25.5, to: 4.5 };
  gait.update(f);
  expect(gait.footfalls[0]).toMatchObject({ side: "r", gait: "intercept" });
  expect(gait.poses.get("intercept")?.time).toBeCloseTo(0.1);
  const last = frame(3.85, 0.75);
  last.snapshot.travel = f.snapshot.travel;
  gait.update(last);
  expect(gait.poses.get("intercept")?.time).toBeCloseTo(0.35);
  gait.update(frame(4, 0.15));
  expect(gait.footfalls[0]).toMatchObject({ side: "l", gait: "arrive", time: 4 });
  gait.update(frame(4, 0));
  expect(gait.footfalls).toHaveLength(0);
});

it("keeps airborne dashes quiet until reaching actual ground", () => {
  const gait = motionPlayer(gaits);
  const f = frame(3, 0.1);
  f.snapshot.airborne = true;
  f.snapshot.travel = { kind: "intercept", start: 3, duration: 0.5, from: 15, to: 4.5 };
  gait.update(f);
  expect(gait.footfalls).toHaveLength(0);
  f.snapshot.travel = null;
  gait.update({ ...f, time: 3.5 });
  expect(gait.footfalls).toHaveLength(0);
  gait.update(frame(3.8, 0.3));
  expect(gait.footfalls).toEqual([{ side: "l", gait: "land", time: 3.8, strength: 1 }]);
});

it("keeps planted launch and touchdown at ground speed on short and buffed dashes", () => {
  for (const buff of [1, 1.1]) {
    const gait = motionPlayer(gaits);
    const duration = 3.5 / (21 * buff);
    for (const age of [2 / 60, 8 / 60]) {
      const f = frame(age / buff, 1 / 60);
      f.snapshot.travel = { kind: "intercept", start: 0, duration, from: 8, to: 4.5 };
      gait.update(f);
      const time = gait.poses.get("intercept")?.time;
      expect(time).toBeCloseTo(age === 2 / 60 ? age : 28 / 60);
    }
  }
});

function actor(braced = false) {
  const root = new T.Group();
  const bones = new Map<string, T.Bone>();
  const names = ["hips", "shin_l", "hand_r", "hand_l"];
  if (braced) names.push("spine_04");
  for (const name of names) {
    const bone = new T.Bone();
    bone.name = name;
    root.add(bone);
    bones.set(name, bone);
  }
  const sockets = { hand_r: bones.get("hand_r")! };
  const gear = new T.Group();
  const sword = Object.assign(new T.Group(), { name: "sword" });
  sockets.hand_r.add(sword);
  for (const name of ["potion", "dynamite"]) gear.add(Object.assign(new T.Group(), { name }));
  itemProps(sockets.hand_r, gear);
  const data = { idle_combat: 0, run: 1, attack_mh: 2, execute: 3, potion: 4, dynamite: 5, heroic_strike: 6, sunder_armor: 7, whirlwind: 8 };
  const clips = Object.entries(data).map(([name, index]) =>
    new T.AnimationClip(name, 0.8, [...bones.keys()].map(joint =>
      new T.VectorKeyframeTrack(joint + ".position", [0, 0.2, 0.8], [0, index, 0, 1, index, 0, 0, index, 0]))));
  const prop = { attach: [0.05, 0.2], hideWeapon: [0.05, 0.6] };
  const meta = Object.fromEntries(Object.keys(data).map(name => [name, {
    markers: { contact: 0.2 }, prop: ["potion", "dynamite"].includes(name) ? prop : undefined,
  }]));
  const player = animation({
    warrior: { root, bones, clips, sockets },
    assets: { manifest: { warriorClips: { clips: meta }, warriorLocomotion: { clips: { run } } } },
  } as unknown as AnimationSetup);
  return { player, sword, hand: sockets.hand_r, shin: bones.get("shin_l")! };
}

const cast = (command: string, time: number): SceneEvent =>
  ({ kind: "cast", command, queued: false, t: time, contactTime: time, elapsed: time });
const hit = (source: string, time: number): SceneEvent => ({
  kind: "damage", source, t: time, elapsed: time, contactTime: time,
  amount: 111, label: source, outcome: "hit", hand: "main",
});

it("lets the upper body meet an exact combat deadline while the planted leg keeps running", () => {
  const { player, hand, shin } = actor();
  const f = frame(1, 0.1, [cast("execute", 0.98), hit("execute", 0.98)]);
  f.world.player.velocity.z = -speed;
  player.update(f);
  expect(player.contacts.map(e => e.contactTime)).toEqual([1.1, 1.1]);
  expect(player.contacts[1].elapsed).toBe(0.98);
  expect(hand.position.y).toBeGreaterThan(0);
  const deadline = { ...f, events: [], time: 1.11, dt: 0.11 };
  player.update(deadline);
  expect(hand.position.x).toBeCloseTo(1);
  expect(hand.position.y).toBeCloseTo(3);
  expect(shin.position.y).toBeCloseTo(1);
  const before = shin.position.x;
  player.update({ ...deadline, time: 1.13, dt: 0.02 });
  expect(shin.position.x).toBeLessThan(before);
  expect(player.contacts).toHaveLength(0);
});

it("does not invent an attack while out of range or facing away, then consumes Cleave on the correct hand", () => {
  const { player, hand } = actor();
  for (const flag of ["inMelee", "facingTarget"] as const) {
    const f = frame(1, 0.1);
    f.snapshot[flag] = false;
    f.snapshot.swing.main.remaining = 0;
    player.update(f);
    expect(hand.position.y).toBe(0);
  }
  player.update(frame(1.11, 0.11, [cast("cleave", 1.108), hit("cleave", 1.108)]));
  expect(player.contacts[1].contactTime).toBe(1.108);
  expect(hand.position.y).toBe(6);
});

it("winds up when running into melee and cancels on an early stop without sending a strike", () => {
  const { player, hand } = actor();
  for (let i = 0; i < 6; i++) {
    const f = frame(i / 60, 1 / 60);
    f.snapshot.started = false;
    f.snapshot.inMelee = false;
    f.snapshot.phase = "prepull";
    f.world.player.position.z = 5 * METRES_PER_YARD + (0.18 - f.time) * speed;
    f.world.player.velocity.z = -speed;
    player.update(f);
  }
  expect(hand.position.y).toBeCloseTo(2);
  const stop = frame(0.1, 1 / 60);
  stop.snapshot.inMelee = false;
  player.update(stop);
  player.update({ ...stop, time: 0.19, dt: 0.09 });
  expect(hand.position.y).toBeCloseTo(0);
  expect(player.contacts).toHaveLength(0);
});

it("advances a moving Whirlwind continuously into a returning main-hand attack", () => {
  const actions = vi.spyOn(T.AnimationMixer.prototype, "clipAction");
  try {
    const { player, hand } = actor(true);
    const timer = 0.3133333333;
    let previous = 0;
    for (let i = 0; i <= 19; i++) {
      const t = i / 60;
      const events = i === 0 ? [cast("whirlwind", 0), hit("whirlwind_mh", 0)] :
        i === 19 ? [hit("mh_white", timer)] : [];
      const f = frame(t, i ? 1 / 60 : 0, events);
      f.world.player.velocity.z = -speed;
      f.snapshot.swing.main.remaining = i === 19 ? 1 : timer - t;
      player.update(f);
      const action = actions.mock.results.find(r => r.value.getClip().name === "whirlwind")!.value;
      if (i > 8 && action.isScheduled()) expect(action.time - previous).toBeGreaterThan(0.015);
      previous = action.time;
    }
    expect(player.contacts[0].contactTime).toBe(timer);
    expect(hand.position.x).toBeCloseTo(1);
  } finally {
    actions.mockRestore();
  }
});

it("shares one physical strike across same-hand deadlines one frame apart, retaining both timestamps", () => {
  const { player, hand } = actor(true);
  const f = frame(0, 0, [cast("execute", 0), hit("execute", 0)]);
  f.snapshot.swing.main.remaining = 0.1;
  player.update(f);
  expect(player.contacts[1].contactTime).toBe(0.12);
  player.update(frame(0.1, 0.1, [hit("mh_white", 0.1)]));
  expect(player.contacts[0].contactTime).toBe(0.1);
  const contact = hand.position.clone();
  expect(contact.x).toBeCloseTo(1);
  expect(contact.y).toBeCloseTo(3);
  player.update(frame(0.12, 0.02));
  expect(hand.position.distanceTo(contact)).toBeLessThan(1e-6);
  expect(player.contacts).toHaveLength(0);
});

it("answers a button queue without firing early or allowing a denial to start a windup", () => {
  const { player, hand } = actor();
  player.pressed?.({ command: "execute", outcome: "denied", reason: "rage", t: 0 });
  player.update(frame(0, 0));
  expect(hand.position.y).toBe(0);
  player.pressed?.({ command: "heroic_strike", outcome: "queued", t: 0 });
  const f = frame(0, 0);
  f.snapshot.heroicStrikeQueued = true;
  player.update(f);
  expect(hand.position.y).toBeGreaterThan(0);
  expect(hand.position.x).toBeLessThan(0.5);
  expect(player.contacts).toHaveLength(0);
  player.update({ ...f, dt: 0.05, time: 0.05 });
  const before = hand.position.clone();
  player.update({ ...f, dt: 0, time: 0.05 });
  expect(hand.position.distanceTo(before)).toBeLessThan(1e-5);
  player.update(frame(0.3, 0.25));
  expect(hand.position.y).toBe(0);
});

it("holds a Slam windup during its cast and reserves contact for completion", () => {
  const { player, hand } = actor();
  const f = frame(0, 0, [cast("slam", 0)]);
  f.snapshot.casts = [{ actorId: "player", id: "slam", start: 0, duration: 1.5, name: "Slam", interruptible: false }];
  player.update(f);
  expect(player.contacts[0].contactTime).toBe(0);
  expect(hand.position.y).toBeGreaterThan(0);
  player.update(frame(0.1, 0.1, [cast("stop_casting", 0.1)]));
  player.update(frame(0.2, 0.1));
  expect(hand.position.y).toBe(0);
  player.update(frame(3.2, 0.1, [hit("slam", 3.2)]));
  expect(player.contacts[0].contactTime).toBeCloseTo(3.32);
  player.update(frame(3.33, 0.13));
  expect(hand.position.y).toBe(7);
});

it("swaps a non-mace for a held item, releases before impact, and restores the hand on rewind", () => {
  const { player, hand, sword } = actor();
  player.update(frame(0.06, 0.06, [cast("thorium_grenade", 0), hit("thorium_grenade", 0)]));
  expect(player.contacts.map(e => e.contactTime)).toEqual([0.16, 0.16 + 0.14]);
  expect(hand.getObjectByName("dynamite")).toBeDefined();
  expect(sword.visible).toBe(false);
  player.update(frame(0.16, 0.1));
  expect(hand.getObjectByName("dynamite")).toBeUndefined();
  expect(sword.visible).toBe(false);
  player.update(frame(0, 0));
  expect(sword.visible).toBe(true);
  player.pose("potion", 0.1);
  expect(hand.getObjectByName("potion")).toBeDefined();
  player.play("idle_combat");
  expect(hand.getObjectByName("potion")).toBeUndefined();
  expect(sword.visible).toBe(true);
});
