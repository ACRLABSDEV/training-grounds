import * as T from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ActorView, Snapshot } from "../../../contracts/engine";
import type { NamedView, Point, SceneAssets, SceneSetup } from "../../../contracts/scene";
import { layout } from "../hud/layout";
import { assemble } from "./stage";
import { contact } from "./stageDiagnostics";
import { picker } from "./stagePick";
import { standins } from "./standins";
import { measure, textureBytes } from "./stats";
import { sceneEvents, sceneWorld } from "./travel";

function actor(name: string, clips: string[]) {
  const scene = new T.Group();
  scene.name = name;
  const joint = new T.Bone();
  joint.name = name + "_joint";
  scene.add(joint);
  const animations = clips.map(
    (clip, index) =>
      new T.AnimationClip(clip, 1, [
        new T.NumberKeyframeTrack(joint.name + ".position[x]", [0, 1], [0, index]),
      ]),
  );
  return { scene, animations, joint };
}

const loadout = { gear: [], shield: false, twoHand: false };

async function fixture(current = false) {
  const hero = actor("fighter", ["idle_combat", "attack_mh", "whirlwind"]);
  const boss = actor("boss", ["idle", "hit_heavy", "hit_crit"]);
  const assets: SceneAssets = {
    manifest: {},
    standins,
    rig: async () => undefined,
    async model(key) {
      if (key === "warrior") return hero;
      if (key === (current ? "target" : "dummy_boss")) return boss;
    },
  };
  const scene = new T.Scene();
  const words: Element[] = [];
  const container = {
    clientWidth: 1728,
    clientHeight: 1117,
    append(el: Element) {
      words.push(el);
    },
    querySelectorAll: () => words,
  } as unknown as HTMLElement;
  const setup: SceneSetup = {
    assets,
    scene,
    container,
    renderer: null,
    canvas: {} as HTMLCanvasElement,
  };
  const look = vi.spyOn(T.PerspectiveCamera.prototype, "lookAt");
  const stage = await assemble(setup, loadout);
  const camera = look.mock.contexts.at(-1) as T.PerspectiveCamera;
  return { stage, camera, hero, boss, words };
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
    },
  );
  const root = { style: {} };
  const element = () => ({ style: {}, setAttribute() {}, append() {}, remove() {} });
  vi.stubGlobal("document", {
    createElementNS: element,
    createElement: element,
    getElementById: () => root,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("records a thrown tick once and draws the following frame", async () => {
  const { stage } = await fixture();
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const tick = vi.fn().mockImplementationOnce(() => { throw Error("lost frame"); });
  stage.run(tick);
  frames.shift()!(12);
  frames.shift()!(20);
  expect(tick).toHaveBeenLastCalledWith(20);
  expect(log).toHaveBeenCalledTimes(1);
  expect(frames).toHaveLength(1);
});

it.each([false, true])(
  "keeps every view inside the yard and facing its subject (new target %s)",
  async (current) => {
    const { stage, camera, hero, boss } = await fixture(current);
    const z = current ? 4.1148 : 2.9548;
    const targetZ = current ? 0 : -1.16;
    const subjects: Record<NamedView, Point> = {
      play: [0, 1, z],
      warrior_front: [0, 1, z],
      warrior_back: [0, 1, z],
      warrior_side: [0, 1, z],
      warrior_close: [0, 1.85, z],
      target_front: [0, 1.65, targetZ],
      target_close: [0, 2.5, targetZ],
      yard_wide: [0, 0, 0],
      ground: [1, 0, 1.5],
    };
    for (const view of Object.keys(subjects) as NamedView[]) {
      stage.hooks.view(view);
      const eye = camera.position;
      expect(Math.hypot(eye.x, eye.z), view).toBeLessThan(12.5);
      expect(eye.y, view).toBeGreaterThan(0.08);
      const subject = new T.Vector3(...subjects[view]).project(camera);
      expect(Math.abs(subject.z), view).toBeLessThan(1);
      expect(Math.hypot(subject.x, subject.y), view).toBeLessThan(0.36);
      expect(hero.scene.visible).toBe(!view.startsWith("target_"));
      expect(boss.scene.visible).toBe(!view.startsWith("warrior_"));
      if (view === "play") {
        expect(Math.abs(subject.x)).toBeLessThan(0.01);
        const foot = new T.Vector3(0, 0, z).project(camera);
        expect((1 - foot.y) / 2).toBeLessThan(layout.cluster.top);
      }
      if (view === "warrior_back") expect(eye.z).toBeGreaterThan(z);
      if (view === "warrior_side") expect(Math.abs(eye.x)).toBeGreaterThan(2);
      if (view === "warrior_front") expect(eye.z).toBeLessThan(z);
      if (view === "target_front") expect(eye.z).toBeGreaterThan(targetZ);
    }
  },
);

it("orbits the supplied elevated point and restores play after zoom and inspection", async () => {
  const { stage, camera } = await fixture();
  stage.hooks.view("play");
  const initial = camera.matrixWorld.clone();
  stage.zoom(false);
  stage.hooks.view({
    distance: 4,
    yaw: Math.PI / 2,
    pitch: Math.PI / 6,
    height: 1,
    lookAt: [1, 2, 3],
    fov: 38,
  });
  expect(camera.fov).toBe(38);
  expect(camera.position.x).toBeCloseTo(4.4641);
  expect(camera.position.y).toBeCloseTo(5);
  expect(camera.position.z).toBeCloseTo(3);
  const point = new T.Vector3(1, 3, 3).project(camera);
  expect(Math.hypot(point.x, point.y)).toBeLessThan(1e-6);
  stage.hooks.view("play");
  expect(camera.matrixWorld.equals(initial)).toBe(true);
});

it("injects a single main-hand crit into both mixers and combat text without a session", async () => {
  const { stage, hero, boss, words } = await fixture();
  const event = {
    kind: "damage",
    hand: "main",
    source: "mh_white",
    amount: 856,
    t: 0,
    label: "Swing",
    outcome: "crit",
  } as const;
  stage.hooks.fire(event);
  stage.frame(0.1, null);
  expect(hero.joint.position.x).toBeCloseTo(0.1);
  expect(boss.joint.position.x).toBeCloseTo(0.1);
  stage.frame(0.1, null);
  expect(hero.joint.position.x).toBeCloseTo(0.2);
  expect(words).toHaveLength(1);
  expect(event).not.toHaveProperty("contactTime");
  stage.hooks.fire({ kind: "cast", command: "whirlwind", queued: false, t: 0 });
  stage.frame(0.1, null);
  expect(hero.joint.position.x).toBeCloseTo(0.2);
  expect(boss.joint.position.x).toBeCloseTo(0.3);
  expect(words).toHaveLength(1);
});

it("holds poses through events, allows reframing while frozen and resumes both actors", async () => {
  const { stage, hero, boss, camera } = await fixture();
  stage.hooks.pose("target", "hit_heavy", 0.6);
  stage.hooks.pose("warrior", "whirlwind", 0.35);
  stage.hooks.fire({ kind: "cast", command: "whirlwind", queued: false, t: 0 });
  stage.frame(0.2, null);
  expect(hero.joint.position.x).toBeCloseTo(0.7);
  expect(boss.joint.position.x).toBeCloseTo(0.6);
  stage.hooks.freeze(true);
  const before = camera.position.clone();
  stage.hooks.view("warrior_side");
  expect(camera.position.equals(before)).toBe(false);
  stage.hooks.play("warrior", "attack_mh");
  stage.hooks.play("target", "hit_heavy");
  stage.frame(0.4, null);
  expect(hero.joint.position.x).toBe(0);
  expect(boss.joint.position.x).toBe(0);
  stage.stepPreview(0.1);
  stage.frame(0.4, null);
  expect(hero.joint.position.x).toBeCloseTo(0.1);
  stage.hooks.freeze(false);
  stage.frame(0.3, null);
  expect(hero.joint.position.x).toBeCloseTo(0.4);
  expect(boss.joint.position.x).toBeCloseTo(0.4);
});

it("counts only the last 120 intervals and includes depth and shared textures once", () => {
  const scene = new T.Scene();
  const metrics = measure(scene, null);
  metrics.tick(0);
  for (let i = 0; i <= 120; i++) metrics.tick(400 + i * 8);
  expect(metrics.stats().frameTimesMs).toHaveLength(120);
  expect(metrics.stats().frameMs).toBe(8);
  expect(metrics.stats().maxFrameMs).toBe(8);
  const map = new T.DataTexture(new Uint8Array(16), 2, 2);
  scene.add(new T.Mesh(undefined, new T.MeshStandardMaterial({ map, roughnessMap: map.clone() })));
  scene.background = new T.DepthTexture(4, 4, T.UnsignedShortType);
  expect(textureBytes(scene)).toBe(48);
});

function moving(id: ActorView["id"], z: number): ActorView {
  return {
    id, name: id, position: { x: 0, y: 0, z }, facing: 0,
    velocity: { x: 0, y: 0, z: 0 }, grounded: true, turn: 0,
    health: 1, maxHealth: 1, auras: [],
  };
}

function at(elapsed: number, z: number, extra: Partial<Snapshot> = {}): Snapshot {
  return {
    elapsed, phase: "prepull", t: 0, started: false, duration: 30, finished: false,
    distance: z, actors: [moving("target", 0), moving("player", z)],
    rage: 0, stance: "battle", gcd: { remaining: 0, total: 1.5 },
    swing: { main: { remaining: 2, total: 2 }, off: null },
    heroicStrikeQueued: false, overpowerWindow: 0, inExecute: false, targetHealthPct: 1,
    attackPower: 0, damage: 0, dps: 0, commands: {}, auras: [], targetAuras: [],
    ...extra,
  };
}

it.each(["charge", "intercept"] as const)(
  "shows %s crossing 10.5 yd in exactly 30 frames, with first contact at arrival",
  async (kind) => {
    const { stage, hero, boss } = await fixture(true);
    stage.hooks.freeze(true);
    stage.home(false);
    stage.step(0, at(0, 15));
    expect(hero.scene.position.z).toBeCloseTo(13.716, 8);
    stage.step(2, at(2, 15));
    const travel = { from: 15, to: 4.5, start: 2, duration: 0.5, kind };
    stage.show({ kind: "phase", phase: "start", t: 0 });
    stage.show({ kind: "cast", command: kind, queued: false, t: 0 });
    const initial = stage.hooks.scene();
    const live = { started: true, phase: "fight" as const };
    for (let frame = 0; frame <= 30; frame++) {
      const t = frame / 60;
      const arrived = frame === 30;
      if (arrived) stage.show({
        kind: "damage", source: "mh_white", hand: "main", outcome: "hit", amount: 354,
        t, elapsed: 2.5, label: "Swing",
      });
      const state = at(2 + t, 15 - 21 * t, { ...live, t, travel: arrived ? null : travel });
      stage.step(frame ? 1 / 60 : 0, state);
      const shot = stage.hooks.scene();
      expect(shot.time).toBe(2 + t);
      expect(shot.dt).toBeCloseTo(frame ? 1 / 60 : 0, 12);
      expect(shot.target.position.z).toBe(0);
      expect(shot.player.position.z).toBeCloseTo(13.716 - frame * 0.32004, 7);
      expect(shot.player.position.z).toBe(hero.scene.position.z);
      expect(boss.scene.position.z).toBe(0);
      expect(shot.contacts.some(e => e.kind === "damage")).toBe(arrived);
      stage.frame(0.87, at(90, 50));
      expect(stage.hooks.scene()).toEqual(shot);
    }
    const landed = stage.hooks.scene();
    expect(landed.camera.position[2]).toBeLessThan(initial.camera.position[2] - 3);
    expect(landed.player.position.z).toBeCloseTo(4.1148, 9);
    expect(landed.contacts.at(-1)?.contactTime).toBe(2.5);
    stage.step(0.1, at(2.6, 4.5, { ...live, t: 0.6 }));
    expect(stage.hooks.scene().player.position).toEqual(landed.player.position);
    expect(stage.hooks.scene().contacts).toHaveLength(0);
    expect(stage.hooks.scene().recentContacts.filter(e => e.kind === "damage")).toHaveLength(1);
  },
);

it("carries subframe input motion once without advancing the presented pose until the next draw", async () => {
  const { stage } = await fixture(true);
  stage.home(false, at(0, 15));
  stage.step(0, at(0, 15));
  const before = stage.hooks.scene();
  const walking = moving("player", 14.93);
  walking.velocity.z = -7;
  const edge = at(0.01, 14.93, { actors: [walking, moving("target", 0)] });
  stage.sample!(edge);
  stage.sample!(edge);
  stage.sample!(at(0.005, 14.965));
  expect(stage.hooks.scene()).toEqual(before);
  walking.position.z = 0;
  stage.sample!(at(0.012, 14.93));
  stage.step(0.016, at(0.016, 14.93));
  const after = stage.hooks.scene();
  expect(after.motion?.map(s => s.time)).toEqual([0.01, 0.012]);
  expect(after.motion?.[0].player.position.z).toBeCloseTo(13.651992, 8);
  expect(after.motion?.[0].player.velocity.z).toBeCloseTo(-6.4008, 8);
  expect(after.motion?.[1].player.velocity.z).toBe(0);
  expect(after.player.velocity.z).toBe(0);
  expect(after.time).toBe(0.016);
  stage.step(0.001, at(0.017, 14.93));
  expect(stage.hooks.scene().motion).toBeUndefined();
  stage.sample!(at(0.021, 14.93));
  stage.home(false, at(0, 15));
  stage.step(0.05, at(0.05, 15));
  expect(stage.hooks.scene().motion).toBeUndefined();
});

it("uses actor transforms over stale distance and reads back world matrices without advancing", async () => {
  const { stage, hero, boss } = await fixture(true);
  const enemy = moving("target", -4.5);
  enemy.facing = Math.PI;
  const warrior = moving("player", 9);
  warrior.position.x = -4.5;
  warrior.position.y = 2.25;
  warrior.velocity.x = 4.5;
  warrior.grounded = false;
  warrior.facing = Math.PI / 2;
  const snapshot = at(1.25, 100, { actors: [enemy, warrior], airborne: true });
  stage.home(false);
  stage.frame(0.02, snapshot);
  const shot = stage.hooks.scene();
  expect(shot.time).toBe(1.25);
  expect(shot.dt).toBe(1.25);
  expect(shot.player.position.x).toBeCloseTo(-4.1148, 9);
  expect(shot.player.position.y).toBeCloseTo(2.0574, 9);
  expect(shot.player.position.z).toBeCloseTo(8.2296, 9);
  expect(shot.player.grounded).toBe(false);
  expect(shot.player.velocity.x).toBeCloseTo(4.1148, 9);
  expect(shot.target.position.z).toBeCloseTo(-4.1148, 9);
  expect(shot.target.rotationY).toBeCloseTo(-Math.PI);
  expect(new T.Vector3(0, 0, 1).applyQuaternion(hero.scene.quaternion).x).toBeCloseTo(1);
  expect(shot.actors.map(a => a.id)).toEqual(["target", "player"]);
  expect(shot.bones.fighter_joint).toEqual(hero.scene.position.toArray());
  expect(shot.bones.fighter_joint).not.toEqual(boss.scene.position.toArray());
  const read = vi.spyOn(T.Object3D.prototype, "updateWorldMatrix");
  const check = stage.hooks.scene();
  check.camera.focus[0] = 17;
  check.player.velocity.x = 72;
  check.anchors.impact_c[0] = 45;
  expect(stage.hooks.scene()).toEqual(shot);
  expect(read).not.toHaveBeenCalled();
  expect(snapshot.actors?.[1].velocity.x).toBe(4.5);
});

it("stops, waits, and resumes legacy approaches, then resets pending events with a new session", async () => {
  const { stage } = await fixture(true);
  stage.home(false);
  const walk = { from: 15, to: 4.5, start: 0, duration: 1.5, kind: "walk" as const };
  stage.step(0.5, at(0.5, 11.5, { actors: undefined, travel: walk }));
  const mid = stage.hooks.scene();
  expect(mid.player.position.z).toBeCloseTo(10.5156);
  expect(mid.player.velocity.z).toBeCloseTo(-6.4008);
  stage.step(0, at(0.5, 11.5, { actors: undefined }));
  stage.step(3, at(3.5, 11.5, { actors: undefined }));
  expect(stage.hooks.scene().player.position).toEqual(mid.player.position);
  expect(stage.hooks.scene().player.velocity.z).toBe(0);
  stage.step(0.5, at(4, 8, { actors: undefined, travel: { ...walk, start: 3.5, from: 11.5, duration: 1 } }));
  expect(stage.hooks.scene().player.position.z).toBeCloseTo(7.3152);
  stage.show({ kind: "cast", command: "whirlwind", queued: false, t: 4 });
  stage.home(false);
  stage.step(0, at(0, 25));
  expect(stage.hooks.scene().time).toBe(0);
  expect(stage.hooks.scene().player.position.z).toBeCloseTo(22.86);
  expect(stage.hooks.scene().recentContacts).toEqual([]);
});

it("waits for finish even if every swing and cooldown falls past the deadline", async () => {
  const { stage } = await fixture(true);
  stage.home(false);
  const fight = { started: true, phase: "fight" as const, gcd: { remaining: 1, total: 1.5 } };
  stage.show({
    kind: "damage", source: "mh_white", label: "Swing", hand: "main", outcome: "hit",
    amount: 250, t: 29.75, elapsed: 33.75,
  });
  stage.step(33.75, at(33.75, 4.5, { ...fight, t: 29.75 }));
  expect(stage.hooks.scene().contacts.at(-1)?.contactTime).toBe(33.75);
  expect(stage.ending).toBeUndefined();
  for (let i = 1; i <= 14; ++i) {
    const t = 29.75 + i / 60;
    stage.step(1 / 60, at(t + 4, 4.5, { ...fight, t }));
    expect(stage.ending).toBeUndefined();
  }
  const finished = at(34, 4.5, { ...fight, t: 30, finished: true });
  stage.step(1 / 60, finished);
  expect(stage.ending?.endingStart).toBe(34);
  stage.step(0.25, finished);
  expect(stage.ending?.endingStart).toBe(34);
  expect(stage.hooks.scene().time).toBe(34.25);
  expect(stage.hooks.scene().recentContacts.at(-1)?.contactTime).toBe(33.75);
});

it("begins the ending at the actual elapsed time when a session finishes early", async () => {
  const { stage } = await fixture(true);
  stage.home(false);
  stage.step(7, at(7, 4.5, { started: true, t: 3, phase: "fight", finished: true }));
  expect(stage.ending?.endingStart).toBe(7);
});

it("keeps the last hand contact, ending and preview clocks on absolute time", async () => {
  const { stage } = await fixture(true);
  stage.home(false);
  const state = at(34, 4.5, { started: true, t: 30, phase: "fight", finished: true });
  stage.show({ kind: "phase", t: 30, phase: "end" });
  stage.step(34, state);
  expect(stage.ending?.endingStart).toBe(34);
  stage.step(0.25, state);
  expect(stage.ending?.remaining).toBeCloseTo(0.35);
  stage.step(2, state);
  expect(stage.hooks.scene().time).toBeCloseTo(34.6);
  expect(stage.ending?.remaining).toBeCloseTo(0);
  stage.home(true);
  stage.hooks.freeze(true);
  stage.stepPreview(0.251);
  stage.hooks.fire({ kind: "phase", phase: "execute", t: 0 });
  expect(stage.hooks.scene().contacts.at(-1)?.contactTime).toBe(0.251);
  expect(stage.ending).toBeUndefined();
});

it("starts directly at the supplied spawn and releases held poses on a zero-time restart", async () => {
  const { stage, hero, boss } = await fixture(true);
  stage.hooks.freeze(true);
  stage.hooks.pose("warrior", "whirlwind", 0.5);
  stage.hooks.pose("target", "hit_heavy", 0.5);
  expect(hero.joint.position.x).toBeCloseTo(1);
  expect(boss.joint.position.x).toBeCloseTo(0.5);
  const first = at(0, 100);
  stage.home(false, first);
  expect(hero.scene.position.z).toBeCloseTo(91.44);
  stage.step(0, first);
  expect(hero.joint.position.x).toBeCloseTo(0);
  expect(boss.joint.position.x).toBeCloseTo(0);
  expect(stage.hooks.scene().poses).toEqual({});
  expect(stage.hooks.scene().time).toBe(0);
});

it("converts area positions and radii once, preserving each cast and original actor coordinates", () => {
  const state = at(1, 9, {
    casts: ["a", "b"].map(id => ({ id, actorId: "target", name: id, start: 1, duration: 2, interruptible: false })),
    areas: ["a", "b"].map(id => ({ id, name: id, position: { x: -4.5, y: 0, z: 9 }, radius: 2.25, start: 1, duration: 2 })),
  });
  const world = sceneWorld(state);
  expect(world.casts.map(c => c.id)).toEqual(["a", "b"]);
  expect(world.areas.length).toBe(2);
  expect(world.areas[1].position.z).toBeCloseTo(8.2296);
  expect(world.areas[0].position.x).toBeCloseTo(-4.1148);
  expect(world.areas[1].radius).toBeCloseTo(2.0574);
  expect(state.areas?.[1].radius).toBe(2.25);
  expect(state.actors?.[1].position.z).toBe(9);
});

it("retains both edges in metres when an area starts and ends between two draws", () => {
  const area = { id: "a", name: "a", position: { x: -4.5, y: 0, z: 9 }, radius: 2.25, start: 1, duration: 0.005 };
  const state = at(6.01, 4.5, { t: 1.01, started: true, phase: "fight", areas: [] });
  const events = sceneEvents([
    { kind: "areaStarted", area, t: 1 },
    { kind: "areaEnded", area, t: 1.005 },
  ], state, 6.01);
  const expected = sceneWorld({ ...state, areas: [area] }).areas[0];
  expect(events).toMatchObject([
    { kind: "areaStarted", area: expected, contactTime: 6 },
    { kind: "areaEnded", area: expected, contactTime: 6.005 },
  ]);
  expect(area.radius).toBe(2.25);
  expect(area.position.z).toBe(9);
});

it("removes absent actors, keeps active auras by id and restores inspection visibility", async () => {
  const { stage, hero, boss } = await fixture(true);
  stage.home(false);
  const player = moving("player", 7);
  player.auras = [{ id: "flurry", name: "Flurry", stacks: 2, remaining: 3 }];
  stage.step(0, at(0, 7, { actors: [player] }));
  expect(stage.hooks.scene().actors[0].auras).toEqual(player.auras);
  expect(hero.scene.visible).toBe(true);
  expect(boss.scene.visible).toBe(false);
  stage.step(0.2, at(0.2, 7, { actors: [] }));
  expect(stage.hooks.scene().actors).toEqual([]);
  expect(hero.scene.visible).toBe(false);
  expect(boss.scene.visible).toBe(false);
  stage.hooks.view("target_front");
  stage.step(0.2, at(0.4, 7));
  expect(hero.scene.visible).toBe(false);
  expect(boss.scene.visible).toBe(true);
  stage.hooks.view("play");
  expect(hero.scene.visible).toBe(true);
});

it("keeps prepull, pull, and fight events distinct within a single advance", () => {
  const state = at(6.25, 4.5, { t: 1.25, started: true, phase: "fight" });
  const events = sceneEvents([
    { kind: "cast", command: "battle_shout", queued: false, t: 3.5 },
    { kind: "phase", phase: "start", t: 0 },
    { kind: "cast", command: "charge", queued: false, t: 0 },
    { kind: "damage", source: "mh_white", label: "Swing", t: 0.5, amount: 200, outcome: "hit" },
    { kind: "cast", command: "bloodrage", queued: true, t: 1.1, elapsed: 6.124 },
  ], state, 6.25);
  expect(events.map(e => e.contactTime)).toEqual([3.5, 5, 5, 5.5, 6.124]);
});

it("checks actual deformed surfaces and returns their intersection without touching matrix state", () => {
  const camera = new T.PerspectiveCamera(60, 1, 0.08, 50);
  camera.position.z = 3;
  camera.updateMatrixWorld();
  const weapon = new T.Mesh(new T.BoxGeometry(0.3, 0.3, 0.4));
  weapon.position.z = 0.21;
  weapon.updateMatrixWorld();
  const pad = new T.PlaneGeometry(2, 2);
  pad.setAttribute("skinIndex", new T.Uint16BufferAttribute(new Uint16Array(16), 4));
  pad.setAttribute("skinWeight", new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const target = new T.SkinnedMesh(pad);
  const bone = new T.Bone();
  target.add(bone);
  target.bind(new T.Skeleton([bone]));
  target.updateMatrixWorld();
  expect(contact(weapon, target, camera, 0)).toBeNull();
  bone.position.z = 0.05;
  target.updateMatrixWorld();
  const update = vi.spyOn(T.Object3D.prototype, "updateWorldMatrix");
  const hit = contact(weapon, target, camera, 0.5);
  expect(hit?.time).toBe(0.5);
  expect(hit?.point[2]).toBeCloseTo(0.05);
  expect(hit?.screen[0]).toBeGreaterThan(0.45);
  expect(hit?.screen[0]).toBeLessThan(0.55);
  expect(update).not.toHaveBeenCalled();
  weapon.visible = false;
  expect(contact(weapon, target, camera, 0.6)).toBeNull();
});

it("picks a moving skin outside the previous pose's cached bounds without changing them", () => {
  const camera = new T.PerspectiveCamera(60, 1, 0.08, 50);
  camera.position.z = 5;
  camera.updateMatrixWorld();
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 600 }) } as HTMLCanvasElement;
  const target = new T.Group();
  const pad = new T.PlaneGeometry(0.5, 0.5, 16, 16);
  const count = pad.attributes.position.count * 4;
  pad.setAttribute("skinIndex", new T.Uint16BufferAttribute(new Uint16Array(count), 4));
  pad.setAttribute("skinWeight", new T.Float32BufferAttribute(
    Float32Array.from({ length: count }, (_, i) => i % 4 === 0 ? 1 : 0), 4));
  const skin = new T.SkinnedMesh(pad);
  const bone = new T.Bone();
  skin.add(bone);
  skin.bind(new T.Skeleton([bone]));
  target.add(skin);
  target.updateMatrixWorld();
  skin.computeBoundingBox();
  skin.computeBoundingSphere();
  const box = skin.boundingBox?.clone();
  const sphere = skin.boundingSphere?.clone();
  const pick = picker(canvas, camera, { player: new T.Group(), target });
  expect(pick(300, 300)?.actorId).toBe("target");
  bone.position.x = 2;
  target.updateMatrixWorld();
  const center = new T.Vector3(2, 0, 0).project(camera);
  const vertices = vi.spyOn(skin, "getVertexPosition");
  expect(pick(300, 300)?.actorId).toBeUndefined();
  expect(vertices).not.toHaveBeenCalled();
  expect(pick(300 * (1 + center.x), 300)?.actorId).toBe("target");
  expect(vertices).toHaveBeenCalled();
  expect(vertices.mock.calls.length).toBeLessThan(pad.attributes.position.count);
  expect(new Set(vertices.mock.calls.map(([index]) => index)).size).toBe(vertices.mock.calls.length);
  bone.position.x = 0;
  target.updateMatrixWorld();
  expect(pick(300, 300)?.actorId).toBe("target");
  pad.setDrawRange(0, 3);
  expect(pick(300, 300)?.actorId).toBeUndefined();
  expect(skin.boundingBox).toEqual(box);
  expect(skin.boundingSphere).toEqual(sphere);
});

it("picks the nearest visible actor and projects the ground into yards from the current CSS viewport", () => {
  const canvas = {
    getBoundingClientRect: () => ({ left: 118, top: 27, width: 864, height: 558.5 }),
  } as HTMLCanvasElement;
  const camera = new T.PerspectiveCamera(54, 1728 / 1117, 0.08, 340);
  camera.position.set(0, 4.1148, 8.2296);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const player = new T.Group();
  const target = new T.Group();
  const body = new T.Mesh(new T.BoxGeometry(0.4, 0.4, 0.4), new T.MeshBasicMaterial());
  player.add(body);
  target.add(new T.Mesh(new T.SphereGeometry(0.3)));
  player.position.set(0, 2.0574, 4.1148);
  target.position.set(0, 1.0287, 2.0574);
  player.updateMatrixWorld();
  target.updateMatrixWorld();
  const pick = picker(canvas, camera, { player, target });
  const center = [118 + 432, 27 + 279.25] as const;
  expect(pick(...center)?.actorId).toBe("player");
  body.layers.set(2);
  expect(pick(...center)?.actorId).toBe("target");
  body.layers.set(0);
  body.material.visible = false;
  expect(pick(...center)?.actorId).toBe("target");
  body.material.visible = true;
  body.visible = false;
  const hit = pick(...center);
  expect(hit?.target).toBe(true);
  expect(hit?.actorId).toBe("target");
  expect(hit?.ground?.z).toBeCloseTo(0);
  camera.far = 4;
  expect(pick(...center)?.ground).toBeUndefined();
  camera.far = 340;
  target.visible = false;
  expect(pick(...center)?.actorId).toBeUndefined();
  const floor = new T.Vector3(4.1148, 0, 2.0574).project(camera);
  const ground = pick(center[0] + floor.x * 432, center[1] - floor.y * 279.25);
  expect(ground?.target).toBe(false);
  expect(ground?.ground?.x).toBeCloseTo(4.5);
  expect(ground?.ground?.z).toBeCloseTo(2.25);
  expect(pick(117, center[1])).toBeUndefined();
  expect(pick(982, center[1])).toBeUndefined();
  expect(pick(center[0], 27)).toBeUndefined();
  expect(pick(NaN, center[1])).toBeUndefined();
  camera.position.set(1.16, 4.64, 9.28);
  camera.lookAt(4.1148, 0, 4.1148);
  camera.updateMatrixWorld();
  expect(pick(...center)?.ground?.x).toBeCloseTo(4.5);
  expect(pick(...center)?.ground?.z).toBeCloseTo(4.5);
});

it("picks the protected silhouette through an overlap while preserving cursor ground and lens clipping", () => {
  const canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  } as HTMLCanvasElement;
  const camera = new T.PerspectiveCamera(55, 800 / 600, 0.08, 40);
  camera.position.set(0, 4, 8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const target = new T.Group();
  target.position.set(0, 2, 4);
  target.add(new T.Mesh(new T.BoxGeometry(2, 2, 0.5), new T.MeshStandardMaterial()));
  target.updateMatrixWorld();
  const player = new T.Group();
  player.position.set(0, 1, 2);
  player.add(new T.Mesh(new T.BoxGeometry(0.5, 0.5, 0.5), new T.MeshStandardMaterial()));
  player.updateMatrixWorld();
  const physical = picker(canvas, camera, { player, target })(400, 300);
  expect(physical?.actorId).toBe("target");
  expect(physical?.ground?.z).toBeCloseTo(0);
  for (const roots of [{ player, target }, { target, player }]) {
    let bias = 0.9;
    const pick = picker(canvas, camera, roots, distance => bias * distance);
    expect(pick(400, 300)).toEqual(physical);
    bias = 0.45;
    expect(pick(400, 300)).toEqual({ actorId: "player", target: false, ground: physical?.ground });
    expect(pick(465, 300)?.actorId).toBe("target");
    bias = 0;
    expect(pick(400, 300)?.actorId).toBe("player");
    camera.far = 5;
    expect(pick(400, 300)).toEqual({ actorId: "target", target: true, ground: undefined });
    camera.far = 40;
  }
});
