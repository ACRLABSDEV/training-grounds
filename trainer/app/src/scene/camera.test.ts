import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import type { Snapshot } from "../../../contracts/engine";
import type { CameraSetup, NamedView, SceneAssets, SceneFrame } from "../../../contracts/scene";
import type { Profile } from "../../../contracts/profile";
import * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import { createPractice } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { capture } from "../input/binds";
import { atPull } from "../input/movementFixture";
import { camera } from "./camera";
import { protectView } from "./cameraClearance";
import { METRES_PER_YARD } from "./travel";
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
    const height = area.max.y - area.min.y;
    expect(height).toBeGreaterThanOrEqual(0.12);
    expect(height).toBeLessThanOrEqual(0.18);
    expect(Math.abs(area.max.y - 0.551)).toBeLessThan(0.01);
    expect(area.max.y).toBeLessThan(0.568);
    expect(Math.asin(-view.camera.getWorldDirection(v).y)).toBeCloseTo(0.288, 4);
    const pivot = new T.Vector3(...view.cameraState!().focus);
    expect(pivot.y).toBeCloseTo(fighter.rig!.height * 0.375, 4);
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
      expect(view.camera.getWorldDirection(v).y).toBeCloseTo(0, 9);
      ray.set(view.camera.position, v.subVectors(pivot, view.camera.position).normalize());
      ray.far = view.camera.position.distanceTo(pivot);
      expect(ray.intersectObject(yard)).toHaveLength(0);
    }
  },
);

function rig(z = 2.32, yard = new T.Group(), controlled = false, height?: number) {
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
    controlled,
    warrior: { root: hero, rig: height ? { height } : undefined },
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
    atPull(wrap(wasm)),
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
  wheel(0, { deltaX: -80 });
  expect(lens.matrixWorld.equals(play)).toBe(true);
  wheel(0, { shiftKey: true, deltaX: -80 });
  const horizontal = distance();
  expect(horizontal).toBeGreaterThan(25.35);
  wheel(0, { shiftKey: true, deltaX: 80 });
  expect(distance()).toBeCloseTo(25.35, 6);
  wheel(-80, { shiftKey: true });
  expect(distance()).toBeGreaterThan(25.35);
  expect(distance()).toBeCloseTo(horizontal, 6);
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

it("stops at the shoulder with a solid warrior and restores fog and named poses exactly", () => {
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
  down(0);
  move(0, -400);
  for (let i = 0; i < 40; i++) view.zoom(false);
  frame(1 / 60);
  expect(lens.position.z).toBeLessThan(23.7);
  expect(lens.position.z).toBeGreaterThan(12);
  for (let i = 0; i < 60; i++) {
    frame(1 / 60);
    expect(hero.visible).toBe(true);
    expect(coat.opacity).toBe(1);
    expect(coat.transparent).toBe(false);
  }
  expect(coat.version).toBe(version);
  expect(view.cameraState!().distance).toBeCloseTo(2);
  expect(lens.position.y).toBeCloseTo(1.6);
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

it("shortens the boom before a thin rail without lifting over it or a foreground actor", () => {
  const yard = new T.Group();
  const rail = new T.Mesh(new T.BoxGeometry(8, 1.8, 0.055));
  rail.position.set(0, 0.9, 9);
  yard.add(rail);
  const { lens, hero, frame, view, down, move } = rig(2.32, yard);
  const fence = new T.Box3().setFromObject(rail).expandByScalar(0.08);
  const target = new T.Box3(new T.Vector3(-1.49, 0, -0.84), new T.Vector3(1.49, 3.41, 0.84));
  const pivot = hero.position.clone().setY(1.36);
  down(0);
  move(0, -400);
  let railHits = 0;
  let targetHits = 0;
  for (let i = 0; i <= 180; i++) {
    frame();
    expect(lens.position.y).toBeGreaterThan(0.15);
    expect(lens.position.y).toBeCloseTo(pivot.y, 8);
    const ray = new T.Ray(pivot, lens.position.clone().sub(pivot).normalize());
    const hit = ray.intersectBox(fence, new T.Vector3());
    if (hit) {
      railHits++;
      expect(lens.position.distanceTo(pivot)).toBeLessThan(hit.distanceTo(pivot));
      expect(view.cameraState!().obstruction).toBeGreaterThan(0);
    }
    if (ray.intersectsBox(target)) {
      targetHits++;
      expect(lens.position.distanceTo(pivot)).toBeCloseTo(25.35, 8);
      expect(hero.visible).toBe(true);
    }
    move((2 * Math.PI) / 180 / 0.005);
  }
  expect(railHits).toBeGreaterThan(24);
  expect(targetHits).toBeGreaterThan(24);
  const blocked = lens.position.y;
  move(0, 1);
  frame();
  expect(lens.position.y).toBeGreaterThan(blocked);
  expect(view.cameraState!().pitch).toBeCloseTo(0.0035, 8);
});

it("keeps the warrior silhouette readable through a foreground target without cutting into its outline", () => {
  const { coat, lens, frame, down, move, view, hero, boss } = rig();
  const shader = {
    uniforms: {},
    vertexShader: "#include <project_vertex>",
    fragmentShader: "#include <color_fragment>",
  } as Parameters<typeof coat.onBeforeCompile>[0];
  coat.onBeforeCompile(shader, {} as T.WebGLRenderer);
  expect(shader.vertexShader).toContain("gl_Position.z +=");
  expect(shader.fragmentShader).toBe("#include <color_fragment>");
  const bias = shader.uniforms.playBias!;
  const playerDepth = view.playerDepth!;
  expect(bias.value).toBe(0);
  expect(playerDepth(25.35)).toBe(25.35);
  down(0);
  move(-Math.PI / 0.005, -400);
  frame();
  const project = (root: T.Group) =>
    new T.Vector4(root.position.x, 1.36, root.position.z, 1)
      .applyMatrix4(lens.matrixWorldInverse)
      .applyMatrix4(lens.projectionMatrix);
  const back = project(hero);
  const front = project(boss);
  expect(back.z / back.w).toBeGreaterThan(front.z / front.w);
  const adjusted = back.z + lens.projectionMatrix.elements[14] * bias.value;
  expect(adjusted / back.w).toBeLessThan(front.z / front.w);
  expect(playerDepth(back.w)).toBeLessThan(front.w);
  for (const cosine of [1, 0.93, 0.77]) {
    const z = -playerDepth(back.w / cosine) * cosine;
    const picked = new T.Vector3(0, 0, z).applyMatrix4(lens.projectionMatrix);
    expect(picked.z).toBeCloseTo(adjusted / back.w, 10);
  }
  expect(back.x / back.w).toBeCloseTo(front.x / front.w, 8);
  expect(back.y / back.w).toBeCloseTo(front.y / front.w, 8);
  move(Math.PI / 2 / 0.005);
  frame();
  expect(bias.value).toBe(0);
  boss.position.copy(hero.position);
  frame();
  const player = project(hero);
  const centre = hero.position.clone().project(lens);
  const shifted = player.z + lens.projectionMatrix.elements[14] * bias.value;
  const surface = new T.Vector3(0, 0, 1.2 - player.w).applyMatrix4(lens.projectionMatrix);
  expect(shifted / player.w).toBeLessThan(surface.z);
  expect(playerDepth(player.w)).toBeLessThan(player.w - 1.2);
  expect(centre.x).toBeCloseTo(0, 9);
  expect(boss.visible).toBe(true);
  expect(hero.visible).toBe(true);
  expect(view.cameraState!().distance).toBeCloseTo(25.35, 8);
  view.home(true);
  frame();
  expect(bias.value).toBe(0);
  expect(playerDepth(25.35)).toBe(25.35);
});

it("softens the intervening carriage while preserving the ground, material order and visible actor pick", () => {
  const player = new T.Group();
  const target = new T.Group();
  const upper = new T.Object3D();
  const brass = new T.MeshStandardMaterial();
  const prior = brass.customProgramCacheKey();
  const dust = new T.MeshStandardMaterial({ transparent: true });
  const shader = {
    uniforms: {}, vertexShader: "", fragmentShader: "#include <opaque_fragment>",
  } as Parameters<typeof brass.onBeforeCompile>[0];
  const post = 4.5 * METRES_PER_YARD;
  upper.position.set(0, 4.55, post - 2.32);
  target.add(upper, new T.Mesh(new T.BoxGeometry(), [brass, dust]));
  const lens = new T.PerspectiveCamera();
  const guard = protectView(new T.Group(), player, target, 2.686635 / 2.12, lens, upper);
  const orient = (yaw: number) => {
    lens.rotation.set(-0.56, yaw, 0, "YXZ");
    lens.updateMatrixWorld();
    guard.update(34.12);
  };
  player.position.z = post;
  orient(0);
  brass.onBeforeCompile(shader, {} as T.WebGLRenderer);
  const fade = shader.uniforms.targetCover!;
  expect(brass.alphaToCoverage).toBe(true);
  expect(dust.alphaToCoverage).toBe(false);
  expect(brass.transparent).toBe(false);
  expect(brass.depthWrite).toBe(true);
  expect(brass.customProgramCacheKey()).toContain(prior);
  expect(shader.fragmentShader).toContain("smoothstep(0.1, 0.9, targetHeight)");
  expect(fade.value).toBe(0);
  expect(guard.playerDepth(34.12)).toBe(34.12);
  const version = brass.version;
  orient(Math.PI / 2);
  expect(fade.value).toBe(0);
  orient(Math.PI);
  expect(fade.value).toBe(1);
  expect(guard.playerDepth(34.12)).toBeLessThan(34.12 - post);
  const atShoulder = 2 * 2.686635 / 2.12;
  lens.position.set(0, 2.4, post - atShoulder);
  guard.update(atShoulder);
  expect(target.visible).toBe(false);
  expect(fade.value).toBe(1);
  expect(guard.playerDepth(atShoulder)).toBeLessThan(atShoulder);
  lens.position.set(0, 2.4, post + atShoulder);
  orient(0);
  expect(target.visible).toBe(true);
  orient(Math.PI - 0.64);
  expect(fade.value).toBeLessThan(0.17);
  expect(guard.playerDepth(34.12)).toBeLessThan(34.12);
  player.position.z = upper.position.z = 0;
  orient(0);
  expect(fade.value).toBe(1);
  guard.update(0);
  expect(fade.value).toBe(0);
  expect(brass.version).toBe(version);
});

it("hands heading to the engine on right-button edges and never writes the live actor", () => {
  const { view, lens, hero, frame, canvas } = rig(2.32, new T.Group(), true);
  hero.rotation.y = 0.63;
  const initial = lens.matrixWorld.clone();
  const left = { left: true, right: false, dx: 160, dy: 8 };
  expect(canvas.onpointerdown).toBeUndefined();
  expect(view.look!({ left: false, right: true, dx: 0, dy: 0 })).toBeUndefined();
  expect(view.look!({ left: true, right: true, dx: 0, dy: 0 })).toBeUndefined();
  frame();
  expect(lens.matrixWorld.equals(initial)).toBe(true);
  expect(view.look!(left)).toBeUndefined();
  frame();
  const orbit = lens.matrixWorld.clone();
  const both = { ...left, right: true, dx: 0, dy: 0 };
  expect(view.look!(both)).toBeCloseTo(0.8, 8);
  frame();
  expect(lens.matrixWorld.equals(orbit)).toBe(true);
  const heading = view.look!({ ...both, left: false, dx: 340 });
  frame();
  const aim = lens.getWorldDirection(new T.Vector3());
  expect(heading).toBeCloseTo(2.5, 8);
  expect(heading).toBeCloseTo(Math.atan2(aim.x, -aim.z), 8);
  expect(hero.rotation.y).toBe(0.63);
  const released = lens.matrixWorld.clone();
  expect(view.look!({ ...left, left: false })).toBeUndefined();
  frame(1 / 60);
  expect(lens.matrixWorld.equals(released)).toBe(true);
  view.zoom(true);
  view.resetCamera!();
  frame();
  expect(lens.matrixWorld.equals(initial)).toBe(true);
  expect(view.look!(both)).toBeUndefined();
  expect(hero.rotation.y).toBe(0.63);
});

it("does not pull in above a low fence even on terrain with a large vertical range", () => {
  const yard = new T.Group();
  const fence = new T.Mesh(new T.BoxGeometry(4, 1.1, 0.2));
  fence.position.set(0, 0.55, 2.8);
  const mountain = new T.Mesh(new T.BoxGeometry(4, 60, 4));
  mountain.position.set(65, 0, 0);
  yard.add(fence, mountain);
  const { view, frame } = rig(2.32, yard, true);
  view.look!({ left: true, right: false, dx: 0, dy: -400 });
  frame();
  expect(view.cameraState!().obstruction).toBeNull();
  expect(view.cameraState!().distance).toBeCloseTo(25.35, 8);
});

it("measures a diagonal wall at the boom crossing", () => {
  const yard = new T.Group();
  const wall = new T.Mesh(new T.PlaneGeometry(16, 4));
  wall.rotation.y = Math.PI / 4;
  wall.position.set(2, 2, 16);
  yard.add(wall);
  const { view, frame } = rig(2.32, yard, true);
  view.look!({ left: true, right: false, dx: 0, dy: -400 });
  frame();
  expect(view.cameraState!().obstruction).toBeGreaterThan(14);
  expect(view.cameraState!().distance).toBeLessThan(18 - 2.32);
});

it("keeps a level horizon through single-pixel reversals, a full circle and shoulder zoom", () => {
  const { view, lens, frame, down, move } = rig();
  const direction = () => lens.getWorldDirection(new T.Vector3());
  const initial = direction();
  const pitch = Math.asin(-initial.y);
  const horizon = () => {
    const far = direction().setY(0).multiplyScalar(1e7).project(lens);
    return (1 - far.y) * 558.5;
  };
  const row = horizon();
  down(0);
  for (const dx of [1, -1]) {
    for (let i = 0; i < 18; i++) {
      move(dx);
      frame();
      expect(Math.asin(-direction().y)).toBeCloseTo(pitch, 9);
      expect(horizon()).toBeCloseTo(row, 5);
    }
  }
  for (let i = 0; i <= 72; i++) {
    if (i) move((2 * Math.PI) / 72 / 0.005);
    frame();
    expect(Math.asin(-direction().y)).toBeCloseTo(pitch, 9);
    expect(horizon()).toBeCloseTo(row, 5);
  }
  expect(direction().distanceTo(initial)).toBeLessThan(1e-10);
  move(30, 27);
  frame();
  const aimed = direction();
  for (let i = 0; i < 40; i++) {
    view.zoom(false);
    frame(1 / 60);
    expect(direction().distanceTo(aimed)).toBeLessThan(1e-9);
  }
  frame(1);
  expect(view.cameraState!().distance).toBeCloseTo(2);
  expect(direction().distanceTo(aimed)).toBeLessThan(1e-9);
});

it("tracks actual root displacement on each dash, jump, strafe and landing frame without residual motion", () => {
  const { view, hero, lens, frame } = rig(2.32, new T.Group(), true);
  const end = lens.matrixWorld.clone();
  const offset = lens.position.clone().sub(hero.position);
  const dt = 1 / 60;
  const scale = METRES_PER_YARD;
  function verify() {
    frame(dt);
    expect(lens.position.clone().sub(hero.position).distanceTo(offset)).toBeLessThan(1e-10);
    const feet = hero.position.clone().project(lens);
    expect(feet.x).toBeCloseTo(0, 8);
    expect((1 - feet.y) / 2).toBeCloseTo(0.551, 2);
  }
  for (let i = 0; i <= 45; i++) {
    hero.position.z = 2.32 + (1 - i / 45) * (25 - 4.5) * scale;
    verify();
  }
  expect(lens.matrixWorld.equals(end)).toBe(true);
  for (let i = 0; i <= 90; i++) {
    const angle = (2 * Math.PI * i) / 90;
    hero.position.set(2.32 * Math.sin(angle), Math.max(0, 0.64 * Math.sin(angle)), 2.32 * Math.cos(angle));
    verify();
  }
  hero.position.set(0, 0, 2.32);
  verify();
  verify();
  expect(lens.matrixWorld.equals(end)).toBe(true);
  expect(view.cameraState!().requested).toBeCloseTo(25.35);
});

it("eases along the same ray past an obstruction at 60 Hz and holds during redraws", () => {
  const yard = new T.Group();
  const wall = new T.Mesh(new T.BoxGeometry(4, 10, 1));
  wall.position.set(0, 5, 16);
  yard.add(wall);
  const { view, lens } = rig(2.32, yard, true);
  const state = () => view.cameraState!();
  view.look!({ left: true, right: false, dx: -83, dy: 0 });
  view.update({ dt: 0 } as SceneFrame);
  const initial = state();
  expect(initial.obstruction).toBeNull();
  function sample(dx: number) {
    const before = state();
    view.look!({ left: true, right: false, dx, dy: 0 });
    view.update({ dt: 0, snapshot: {} } as SceneFrame);
    expect(state().distance).toBeCloseTo(before.distance, 8);
    view.update({ dt: 1 / 60, snapshot: {} } as SceneFrame);
    const after = state();
    expect(Math.abs(after.distance / before.distance - 1)).toBeLessThan(0.05);
    expect(after.pitch).toBeCloseTo(initial.pitch, 8);
    const focus = new T.Vector3(...initial.focus).project(lens);
    expect(Math.hypot(focus.x, focus.y)).toBeLessThan(1e-9);
  }
  for (let i = 0; i < 90; i++) sample(i === 0 ? 83 : 0);
  expect(state().obstruction).toBeGreaterThan(11);
  expect(state().distance).toBeLessThan(14.5);
  expect(state().distance).toBeCloseTo(state().obstruction!, 4);
  for (let i = 0; i < 90; i++) sample(i === 0 ? -83 : 0);
  expect(state().obstruction).toBeNull();
  expect(state().distance).toBeCloseTo(initial.distance, 8);
});

it("protects only the warrior while the easing camera passes through a solid bank", () => {
  const yard = new T.Group();
  const clay = new T.MeshStandardMaterial({ side: T.DoubleSide });
  clay.name = "Footwork";
  const surface = clay.onBeforeCompile;
  const bank = new T.Mesh(new T.BoxGeometry(3, 6, 0.5), clay);
  bank.position.set(0, 3, 10.62);
  yard.add(bank);
  const { view, lens, coat } = rig(2.32, yard, true);
  expect(clay.onBeforeCompile).toBe(surface);
  const shader = {
    uniforms: {},
    vertexShader: "#include <project_vertex>",
    fragmentShader: "",
  } as Parameters<typeof coat.onBeforeCompile>[0];
  coat.onBeforeCompile(shader, {} as T.WebGLRenderer);
  expect(shader.vertexShader).toContain("if (playCrossing > 0.0)");
  const crossing = shader.uniforms.playCrossing!;
  expect(crossing.value).toBe(0);
  view.look!({ left: true, right: false, dx: -83, dy: 0 });
  view.update({ dt: 0 } as SceneFrame);
  view.look!({ left: true, right: false, dx: 83, dy: (0.2 - 0.3855) / 0.0035 });
  let frames = 0;
  for (let i = 0; i < 90; i++) {
    view.update({ dt: 1 / 60, snapshot: {} } as SceneFrame);
    const { distance, pitch } = view.cameraState!();
    expect(pitch).toBeCloseTo(0.2, 8);
    const edge = distance - (bank.position.z - 2.32 + 0.25) / Math.cos(pitch);
    if (edge <= lens.near) continue;
    frames++;
    expect(crossing.value).toBeCloseTo(distance, 8);
    expect(view.playerDepth!(distance)).toBe(0);
    const bankDepth = new T.Vector3(0, 0, -edge).applyMatrix4(lens.projectionMatrix).z;
    const bodyDepth = (d: number) => -0.98 + 0.04 * d / crossing.value;
    expect(bodyDepth(distance - 2)).toBeGreaterThan(-1);
    expect(bodyDepth(distance - 2)).toBeLessThan(bodyDepth(distance + 2));
    expect(bodyDepth(distance + 2)).toBeLessThan(bankDepth);
  }
  expect(frames).toBeGreaterThan(20);
  expect(crossing.value).toBe(0);
  expect(view.playerDepth!(12)).toBe(12);
});

it("follows keyboard turns over the angle wrap without inheriting dash facing or free look", () => {
  const { view } = rig(2.32, new T.Group(), true);
  const update = (facing: number, turn: number) => {
    view.update({ dt: 1 / 60, world: { player: { facing, turn } } } as SceneFrame);
    return view.cameraState!().heading;
  };
  const initial = update(Math.PI - 0.1, 0);
  const turned = update(-Math.PI + 0.1, 1);
  expect(turned).toBeCloseTo(initial + 0.2, 8);
  expect(update(0.8, 0)).toBeCloseTo(turned, 8);
  view.look!({ left: true, right: false, dx: 5, dy: 0 });
  expect(update(1, 1)).toBeCloseTo(turned + 0.025, 8);
  view.look!({ left: false, right: false, dx: 0, dy: 0 });
  expect(update(0.7, -1)).toBeCloseTo(turned - 0.275, 8);
});

it.each([-1, 1])("accounts for a 5 ms turn in direction %i before a release or right drag", (direction) => {
  const { view, lens } = rig(15 * METRES_PER_YARD, new T.Group(), true, 2.686635);
  const turn = direction * Math.PI;
  const delta = turn * 0.005;
  const draw = (facing: number) => {
    view.update({ dt: 1 / 60, snapshot: {}, world: { player: { facing, turn: 0 } } } as SceneFrame);
    return view.cameraState!().heading;
  };
  const sample = (facing: number) => {
    const before = lens.matrixWorld.clone();
    view.sample!({ actors: [{ id: "player", facing, turn }] } as Snapshot);
    expect(lens.matrixWorld.equals(before)).toBe(true);
  };
  draw(0);
  sample(delta);
  expect(draw(delta)).toBeCloseTo(delta, 10);
  sample(2 * delta);
  const right = { left: false, right: true, dx: 0, dy: 0 };
  expect(view.look!(right)).toBeUndefined();
  const aim = view.look!({ ...right, dx: 1 })!;
  expect(aim).toBeCloseTo(2 * delta + 0.005, 10);
  expect(draw(aim)).toBeCloseTo(aim, 10);
  view.look!({ ...right, left: true, right: false, dx: 80 });
  view.look!({ ...right, right: false });
  sample(aim + delta);
  expect(draw(aim + delta)).toBeCloseTo(aim + 0.4 + delta, 10);
});

it.each(["charge", "intercept"])("settles behind an angled %s while a free look keeps its bearing", (kind) => {
  const { view } = rig(15 * METRES_PER_YARD, new T.Group(), true, 2.686635);
  const right = { left: false, right: true, dx: 0, dy: 0 };
  const release = { ...right, right: false };
  const draw = (elapsed: number, facing = 0) => {
    const travel = elapsed < 0 || elapsed >= 0.5 ? null : { kind, start: 2, duration: 0.5 };
    view.update({
      dt: 1 / 60, snapshot: { elapsed: elapsed + 2, t: elapsed, travel },
      world: { player: { facing, turn: 0 } },
    } as SceneFrame);
    return view.cameraState!().heading;
  };
  for (const hz of [30, 60, 120]) {
    view.home(false);
    draw(-1, 0.3);
    let heading = draw(0);
    expect(heading).toBeCloseTo(0.3, 10);
    for (let tick = 1; tick <= hz / 2; tick++) {
      if (tick === 2) expect(view.look!(right)).toBeUndefined();
      const next = draw(tick / hz);
      expect(next).toBeLessThanOrEqual(heading + 1e-12);
      expect((heading - next) * hz).toBeLessThan(2.05);
      if (tick / hz === 0.1) expect(next).toBeCloseTo(0.1703981968, 8);
      heading = next;
    }
    expect(heading).toBeCloseTo(0, 10);
    expect(view.look!(right)).toBeUndefined();
    view.look!(release);
    expect(draw(0.6)).toBeCloseTo(0, 10);
  }
  view.home(false);
  draw(-1, 0.3);
  view.look!({ ...release, left: true, dx: 60 });
  view.look!(release);
  for (let tick = 0; tick <= 30; tick++) expect(draw(tick / 60)).toBeCloseTo(0.6, 10);
  view.home(false);
  draw(-1, 0.3);
  const before = draw(0.1);
  view.look!({ ...release, left: true, dx: 1 });
  view.look!(release);
  expect(draw(0.11)).toBeCloseTo(before + 0.005, 10);
  expect(draw(0.5)).toBeCloseTo(before + 0.005, 10);
});

it("starts behind the player, preserves a free look, and resets behind the latest keyboard turn", () => {
  const { view, hero, lens } = rig(2.32, new T.Group(), true, 2.686635);
  const update = (facing: number, turn = 0) => {
    view.update({ dt: 1 / 60, snapshot: {}, world: { player: { facing, turn } } } as SceneFrame);
    return view.cameraState!();
  };
  const right = { left: false, right: true, dx: 0, dy: 0 };
  const first = update(0);
  expect(first.heading).toBeCloseTo(0, 9);
  expect(first.pitch).toBeCloseTo(0.288, 9);
  expect(lens.fov).toBe(54);
  expect(view.look!(right)).toBeUndefined();
  expect(view.look!({ ...right, dx: 1 })).toBeCloseTo(0.005, 9);
  update(0.005);
  view.look!({ ...right, right: false });
  const facing = -1.15;
  expect(update(facing, -1).heading).toBeCloseTo(facing, 9);
  view.look!({ left: true, right: false, dx: 110, dy: -60 });
  view.zoom(true);
  view.look!({ ...right, right: false });
  for (let i = 0; i < 90; i++) {
    const independent = update(facing);
    expect(independent.heading).toBeCloseTo(facing + 0.55, 9);
    expect(independent.pitch).toBeCloseTo(first.pitch - 60 * 0.0035, 9);
  }
  view.resetCamera!();
  const reset = update(facing);
  expect(reset.heading).toBeCloseTo(facing, 9);
  expect(reset.pitch).toBeCloseTo(first.pitch, 9);
  expect(reset.distance).toBeCloseTo(first.distance, 9);
  expect(view.look!(right)).toBeUndefined();
  expect(view.look!({ ...right, dx: -1 })).toBeCloseTo(facing - 0.005, 9);
  expect(hero.rotation.y).toBe(0);
});

it.each([-60, 18, 180])("follows every keyboard tick to %i° and recentres after a free orbit", (angle) => {
  const { view, lens, boss } = rig(15 * METRES_PER_YARD, new T.Group(), true, 2.686635);
  boss.position.set(0, 0, 0);
  const offset = (facing: number, turn: number) => {
    view.update({ dt: 1 / 60, snapshot: {}, world: { player: { facing, turn } } } as SceneFrame);
    const delta = view.cameraState!().heading - facing;
    return Math.atan2(Math.sin(delta), Math.cos(delta));
  };
  expect(offset(0, 0)).toBeCloseTo(0, 9);
  expect((1 + boss.position.clone().project(lens).x) / 2).toBeCloseTo(0.5, 9);
  const turn = Math.sign(angle);
  const facing = T.MathUtils.degToRad(angle);
  for (let tick = 1; tick <= Math.abs(angle) / 3; tick++) {
    expect(offset(T.MathUtils.degToRad(3 * tick * turn), turn)).toBeCloseTo(0, 9);
  }
  view.resetCamera!();
  expect(offset(facing, 0)).toBeCloseTo(0, 9);
  view.look!({ left: true, right: false, dx: 137, dy: 18 });
  view.look!({ left: false, right: false, dx: 0, dy: 0 });
  expect(offset(facing, 0)).toBeCloseTo(0.685, 9);
  expect(view.cameraState!().pitch).toBeCloseTo(0.288 + 18 * 0.0035, 9);
  view.resetCamera!();
  expect(offset(facing, 0)).toBeCloseTo(0, 9);
  expect(view.cameraState!().pitch).toBeCloseTo(0.288, 9);
});

it.each([[0.288, 126], [0.3855, 157], [0.56, 210]])("keeps the landing gap and ground speed at pitch %f", (pitch, reference) => {
  const { view, hero, lens, frame } = rig(4.5 * METRES_PER_YARD, new T.Group(), true, 2.686635);
  if (pitch !== 0.288) {
    view.look!({ left: true, right: false, dx: 0, dy: (pitch - 0.288) / 0.0035 });
    view.look!({ left: false, right: false, dx: 0, dy: 0 });
    frame();
  }
  const row = (point: T.Vector3) => (1 - point.clone().project(lens).y) * 558.5;
  const ringFront = new T.Vector3(0, 0.052, 1.26);
  const landing = hero.position.clone();
  const feet = row(landing);
  expect(feet - row(ringFront)).toBeGreaterThan(24);
  expect(feet).toBeLessThan(0.568 * 1117);
  const first = view.cameraState!();
  hero.position.z -= (7 * METRES_PER_YARD) / 60;
  frame(1 / 60);
  const speed = (row(landing) - feet) * 60;
  expect(Math.abs(speed / reference - 1)).toBeLessThan(0.1);
  expect(row(hero.position)).toBeCloseTo(feet, 9);
  expect(view.cameraState!().distance).toBeCloseTo(first.distance, 9);
  expect(lens.fov).toBe(54);
  const start = landing.clone().project(lens);
  for (let i = 1; i < 36; i++) {
    hero.position.z -= (7 * METRES_PER_YARD) / 60;
    frame(1 / 60);
    expect(hero.position.clone().project(lens).x).toBeCloseTo(0, 9);
    expect(row(hero.position)).toBeCloseTo(feet, 9);
  }
  const end = landing.clone().project(lens);
  expect(end.x).toBeCloseTo(start.x, 9);
  expect(end.y).toBeLessThan(start.y);
});
