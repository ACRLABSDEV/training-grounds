import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import type { CameraSetup, NamedView, SceneAssets, SceneFrame } from "../../../contracts/scene";
import type { Profile } from "../../../contracts/profile";
import * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import { createPractice } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { capture } from "../input/binds";
import { camera } from "./camera";
import { warrior } from "./warrior";
import { standins } from "./standins";

const profile: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
wasm.initSync({ module: readFileSync("../engine-wasm/pkg/forever_trainer_engine_bg.wasm") });

const fragments = ["body", "armor", "clips", "environment"].map(
  (key) => "../art/out/manifest.d/" + key + ".json",
);
it.skipIf(!fragments.every((path) => existsSync(path)))(
  "frames the published skinned combat pose above the first cue and clears the actual yard",
  async () => {
    const assets: SceneAssets = {
      standins,
      manifest: Object.assign(
        {},
        ...fragments.map((path) => JSON.parse(readFileSync(path, "utf8")).assets),
      ),
      rig: async () => JSON.parse(readFileSync("../art/out/skeleton.json", "utf8")),
      async model(key) {
        const data = readFileSync("../art/out/" + this.manifest[key]!.path);
        const end = 20 + data.readUInt32LE(12);
        const json = JSON.parse(data.toString("utf8", 20, end));
        delete json.images;
        delete json.textures;
        delete json.materials;
        for (const mesh of json.meshes ?? [])
          for (const part of mesh.primitives) delete part.material;
        data.fill(32, 20, end);
        data.write(JSON.stringify(json), 20);
        return new GLTFLoader().parseAsync(
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
          "",
        );
      },
    };
    const world = {
      scene: new T.Scene(),
      renderer: null,
      canvas: {} as HTMLCanvasElement,
      container: {} as HTMLElement,
      assets,
    };
    const fighter = await warrior({
      ...world,
      loadout: { gear: profile.gear.trainer, twoHand: false, shield: false },
    });
    fighter.root.position.z = 2.32;
    const mixer = new T.AnimationMixer(fighter.root);
    mixer.clipAction(fighter.clips.find((c) => c.name === "idle_combat")!).play();
    mixer.update(0);
    fighter.root.updateMatrixWorld(true);
    const yard = (await assets.model("yard"))!.scene;
    const view = camera({
      ...world,
      warrior: fighter,
      target: { root: new T.Group() },
      environment: { yard, standIn: false },
    } as CameraSetup);
    view.camera.aspect = 1728 / 1117;
    view.view("play");
    view.update({ dt: 0 } as SceneFrame);
    const area = new T.Box2();
    const v = new T.Vector3();
    const p = new T.Vector2();
    fighter.root.traverseVisible((mesh) => {
      if (!(mesh instanceof T.SkinnedMesh)) return;
      mesh.skeleton.update();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(view.camera);
        area.expandByPoint(p.set((1 + v.x) / 2, (1 - v.y) / 2));
      }
    });
    expect(Math.abs(area.getCenter(p).x - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(area.min.y - 0.475)).toBeLessThan(0.01);
    expect(Math.abs(area.max.y - 0.551)).toBeLessThan(0.01);
    expect(area.max.y).toBeLessThan(0.568);
    expect(Math.asin(-view.camera.getWorldDirection(v).y)).toBeCloseTo(0.3855, 4);
    const pivot = fighter.root.position.clone().setY(1.55);
    const ray = new T.Raycaster();
    world.canvas.onpointerdown!({ pointerId: 1, button: 0 } as PointerEvent);
    for (let i = 0; i < 24; i++) {
      world.canvas.onpointermove!({
        pointerId: 1,
        buttons: 1,
        movementX: Math.PI / 0.06,
        movementY: i ? 0 : -300,
      } as PointerEvent);
      view.update({ dt: 0 } as SceneFrame);
      ray.set(view.camera.position, v.subVectors(pivot, view.camera.position).normalize());
      ray.far = view.camera.position.distanceTo(pivot);
      expect(ray.intersectObject(yard)).toHaveLength(0);
    }
  },
);

function rig(z = 2.32, yard = new T.Group()) {
  const keyboard = new EventTarget();
  let captured: number | undefined;
  const canvas = {
    ownerDocument: { defaultView: keyboard },
    setPointerCapture(id: number) {
      captured = id;
    },
    hasPointerCapture(id: number) {
      return captured === id;
    },
    releasePointerCapture() {
      captured = undefined;
    },
  } as unknown as HTMLCanvasElement;
  const hero = new T.Group();
  hero.position.z = z;
  const coat = new T.MeshStandardMaterial();
  hero.add(new T.Mesh(new T.BoxGeometry(0.8, 2.12, 0.6), coat));
  const boss = new T.Group();
  boss.position.z = z - 2.32;
  const scene = new T.Scene();
  scene.fog = new T.Fog(0x999999, 12, 40);
  const view = camera({
    canvas,
    scene,
    warrior: { root: hero },
    target: { root: boss },
    environment: { yard },
  } as unknown as CameraSetup);
  const lens = view.camera;
  lens.aspect = 1728 / 1117;
  const frame = (dt = 0) => view.update({ dt } as SceneFrame);
  const down = (button: number) =>
    canvas.onpointerdown!({ pointerId: 8, button, isTrusted: true } as PointerEvent);
  const move = (movementX: number, movementY = 0, buttons = 1) =>
    canvas.onpointermove!({ pointerId: 8, movementX, movementY, buttons } as PointerEvent);
  const up = () => canvas.onpointerup!({ pointerId: 8 } as PointerEvent);
  const reset = (mods = {}) =>
    keyboard.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyZ", ...mods }));
  view.home(false);
  frame();
  return {
    lens,
    view,
    frame,
    down,
    move,
    up,
    keyboard,
    reset,
    hero,
    boss,
    scene,
    coat,
    canvas,
    captured: () => captured,
  };
}

it.each([
  [1728, 1117, 2.32],
  [1600, 900, 1.16],
])("frames the warrior and ground horizon at %i × %i", (width, height, z) => {
  const { lens, hero, view, frame } = rig(z);
  lens.aspect = width / height;
  lens.updateProjectionMatrix();
  view.view("play");
  frame();
  expect(lens.fov).toBeCloseTo(54, 1);
  const at = (y: number) => new T.Vector3(0, y, hero.position.z).project(lens);
  expect(at(0).x).toBeCloseTo(0, 5);
  expect((1 - at(2.12).y) / 2).toBeCloseTo(0.475, 2);
  expect((1 - at(0).y) / 2).toBeCloseTo(0.551, 2);
  expect(lens.position.distanceTo(new T.Vector3(0, 1.36, z))).toBeCloseTo(25.35, 2);
  const horizon = lens.getWorldDirection(new T.Vector3()).setY(0).multiplyScalar(1e6).project(lens);
  expect((1 - horizon.y) / 2).toBeCloseTo(0.102, 2);
  hero.position.x = 0.7;
  frame(1 / 60);
  expect(hero.position.clone().project(lens).x).toBeCloseTo(0, 5);
});

it("routes physical wheel events through the owner's profile without borrowing ability binds", () => {
  const { view, lens, keyboard, frame } = rig();
  const app = createPractice(
    wrap(wasm),
    structuredClone(profile),
    false,
    {
      ...view,
      standIn: false,
      noGL: false,
      show() {},
      frame,
    },
    "?duration=30",
  );
  capture(app.active, app.pressKey, keyboard as Window);
  app.start("manual", 13);
  app.fastForward(2);
  const wheel = (deltaY: number, mods = {}) => {
    keyboard.dispatchEvent(
      Object.assign(new Event("wheel", { cancelable: true }), { deltaY, ...mods }),
    );
    frame();
  };
  const play = lens.matrixWorld.clone();
  wheel(-80);
  expect(app.state().snapshot?.heroicStrikeQueued).toBe(true);
  expect(lens.matrixWorld.equals(play)).toBe(true);
  wheel(80);
  expect(lens.matrixWorld.equals(play)).toBe(true);
  for (const mods of [
    { metaKey: true },
    { altKey: true },
    { ctrlKey: true },
    { shiftKey: true, metaKey: true },
  ]) {
    for (const direction of [-1, 1]) {
      wheel(direction, mods);
      expect(lens.matrixWorld.equals(play)).toBe(true);
    }
  }
  const distance = () => lens.position.distanceTo(new T.Vector3(0, 1.36, 2.32));
  wheel(-80, { shiftKey: true });
  expect(distance()).toBeGreaterThan(25.35);
  wheel(80, { shiftKey: true });
  wheel(80, { shiftKey: true });
  expect(distance()).toBeLessThan(25.35);
  app.fastForward(28);
  const keys = app.report()!.presses.map((p) => p.command);
  expect(keys).toContain("heroic_strike");
  for (const name of ["Cleave", "Battle Shout", "Demoralizing Shout"]) {
    expect(keys).toContain(app.lookup(name)?.id ?? name);
  }
});

it("turns only under RMB, releases on up, cancel or blur and resets on unmodified Z", () => {
  const { view, hero, lens, down, move, up, frame, reset, captured, keyboard, canvas } = rig();
  const play = lens.matrixWorld.clone();
  down(1);
  down(3);
  expect(captured()).toBeUndefined();
  down(0);
  expect(captured()).toBe(8);
  move(80, 15);
  frame();
  expect(lens.matrixWorld.equals(play)).toBe(false);
  expect(hero.rotation.y).toBe(Math.PI);
  up();
  expect(captured()).toBeUndefined();
  const look = lens.matrixWorld.clone();
  move(70);
  frame();
  expect(lens.matrixWorld.equals(look)).toBe(true);
  down(2);
  move(20, 0, 2);
  frame();
  expect(hero.rotation.y).toBeLessThan(Math.PI);
  canvas.onpointercancel!({ pointerId: 8 } as PointerEvent);
  expect(captured()).toBeUndefined();
  down(2);
  keyboard.dispatchEvent(new Event("blur"));
  expect(captured()).toBeUndefined();
  view.zoom(true);
  reset({ shiftKey: true });
  frame();
  expect(lens.matrixWorld.equals(play)).toBe(false);
  expect(profile.binds.find((b) => b.key === "Z")?.command).toBe("NONE");
  reset();
  frame();
  expect(lens.matrixWorld.equals(play)).toBe(true);
  expect(hero.rotation.y).toBe(Math.PI);
});

it("eases to eye height and max zoom and restores materials, fog and named poses exactly", () => {
  const { view, lens, frame, hero, coat, boss, scene, down, move, captured, reset } = rig();
  const names: NamedView[] = [
    "play",
    "warrior_front",
    "warrior_back",
    "warrior_side",
    "warrior_close",
    "target_front",
    "target_close",
    "yard_wide",
    "ground",
  ];
  function sample(name: NamedView) {
    view.view(name);
    frame();
    return [
      lens.matrixWorld.toArray(),
      lens.projectionMatrix.toArray(),
      hero.visible,
      boss.visible,
    ];
  }
  const original = names.map(sample);
  const version = coat.version;
  view.view("play");
  for (let i = 0; i < 40; i++) view.zoom(false);
  frame(1 / 60);
  expect(lens.position.z).toBeLessThan(23.7);
  expect(lens.position.z).toBeGreaterThan(12);
  let partial = false;
  for (let i = 0; i < 60; i++) {
    frame(1 / 60);
    if (coat.opacity > 0 && coat.opacity < 1) partial = true;
  }
  expect(partial).toBe(true);
  expect(coat.version).toBe(version);
  expect(hero.visible).toBe(false);
  expect(lens.position.toArray()).toEqual([0, 1.84, 2.32]);
  expect(lens.getWorldDirection(new T.Vector3()).z).toBeCloseTo(-1);
  for (let i = 0; i < 50; i++) view.zoom(true);
  frame();
  expect(lens.position.distanceTo(new T.Vector3(0, 1.36, 2.32))).toBeCloseTo(39);
  expect(hero.visible).toBe(true);
  expect(coat.transparent).toBe(false);
  expect(coat.opacity).toBe(1);
  down(2);
  move(-30, 20, 2);
  frame();
  expect(names.map(sample)).toEqual(original);
  expect(captured()).toBeUndefined();
  const ground = lens.matrixWorld.clone();
  down(0);
  move(190);
  view.zoom(false);
  reset();
  frame(0.5);
  expect(lens.matrixWorld.equals(ground)).toBe(true);
  expect(scene.fog).toMatchObject({ near: 12, far: 40 });
});

it("keeps the boom above a thin rail and the target through a low full orbit", () => {
  const yard = new T.Group();
  const rail = new T.Mesh(new T.BoxGeometry(8, 1.8, 0.055));
  rail.position.set(0, 0.9, 9);
  yard.add(rail);
  const { lens, hero, boss, frame, down, move } = rig(2.32, yard);
  const fence = new T.Box3().setFromObject(rail).expandByScalar(0.08);
  const target = new T.Box3(new T.Vector3(-1.49, 0, -0.84), new T.Vector3(1.49, 3.41, 0.84));
  const pivot = hero.position.clone().setY(1.36);
  down(0);
  move(83, -400);
  for (let i = 0; i <= 180; i++) {
    frame();
    expect(lens.position.y).toBeGreaterThan(0.15);
    const ray = new T.Ray(pivot, lens.position.clone().sub(pivot).normalize());
    expect(ray.intersectsBox(fence)).toBe(false);
    expect(ray.intersectsBox(target)).toBe(false);
    if (i === 0) {
      const aim = boss.position.clone().set(0, 1.9, 0.6).project(lens);
      const crown = hero.position.clone().setY(2.12).project(lens);
      expect(aim.y).toBeGreaterThan(crown.y + 0.02);
    }
    move((2 * Math.PI) / 180 / 0.005);
  }
  const blocked = lens.position.y;
  move(0, 1);
  frame();
  expect(lens.position.y).toBeGreaterThan(blocked);
});
