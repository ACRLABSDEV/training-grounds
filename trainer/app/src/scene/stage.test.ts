import * as T from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NamedView, Point, SceneAssets, SceneSetup } from "../../../contracts/scene";
import { layout } from "../hud/layout";
import { assemble } from "./stage";
import { standins } from "./standins";
import { measure, textureBytes } from "./stats";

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

it.each([false, true])(
  "keeps every view inside the yard and facing its subject (new target %s)",
  async (current) => {
    const { stage, camera, hero, boss } = await fixture(current);
    const z = current ? 2.32 : 1.16;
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
