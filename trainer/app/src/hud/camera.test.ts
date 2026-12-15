import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, expect, it, vi } from "vitest";
import { sceneWorld } from "../scene/travel";
import { yard } from "../scene/yard";
import { layout } from "./layout";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function model(file: string, clip: string, z: number) {
  const data = readFileSync("../art/out/" + file);
  const end = 20 + data.readUInt32LE(12);
  const json = JSON.parse(data.toString("utf8", 20, end));
  delete json.images;
  delete json.textures;
  delete json.materials;
  for (const mesh of json.meshes) for (const part of mesh.primitives) delete part.material;
  data.fill(32, 20, end);
  data.write(JSON.stringify(json), 20);
  const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
  gltf.scene.position.z = z;
  if (z > 0) gltf.scene.rotation.y = Math.PI;
  const mixer = new T.AnimationMixer(gltf.scene);
  mixer.clipAction(gltf.animations.find((a) => a.name === clip)!).play();
  mixer.update(0);
  gltf.scene.updateMatrixWorld();
  return gltf.scene;
}

function bounds(group: T.Group, camera: T.Camera, headOnly = false) {
  const point = new T.Vector3();
  const area = new T.Box2();
  const pixel = new T.Vector2();
  group.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    if (mesh instanceof T.SkinnedMesh) mesh.skeleton.update();
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      if (headOnly && (point.y < 2.49 || Math.abs(point.x) > 0.5)) continue;
      point.project(camera);
      area.expandByPoint(pixel.set((1 + point.x) / 2, (1 - point.y) / 2));
    }
  });
  return area;
}

it.skipIf(!existsSync("../art/out/warrior.glb"))(
  "projects the actual combat pose clear of the first reminder at both window shapes",
  async () => {
    const preview = sceneWorld(null, -1.16);
    const hero = await model("warrior.glb", "idle_combat", preview.player.position.z);
    const dummy = await model("dummy_boss.glb", "idle", preview.target.position.z);
    const element = () => ({ style: {}, setAttribute() {}, append() {}, remove() {}, getContext: () => null });
    vi.stubGlobal("document", { createElement: element, createElementNS: element });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
      },
    );
    vi.stubGlobal("fetch", async () => ({ ok: false }));
    const view = vi.spyOn(T.PerspectiveCamera.prototype, "lookAt");
    for (const [clientWidth, clientHeight] of [
      [1728, 1117],
      [1600, 900],
    ]) {
      const container = { clientWidth, clientHeight, querySelectorAll: () => [] };
      const scene = await yard(container as unknown as HTMLElement, false, false);
      scene.home(false);
      const camera = view.mock.contexts.at(-1) as T.PerspectiveCamera;
      camera.updateMatrixWorld();
      const pose = bounds(hero, camera);
      expect(Math.abs(pose.getCenter(new T.Vector2()).x - 0.5)).toBeLessThan(0.01);
      expect(Math.abs(pose.min.y - 0.475)).toBeLessThan(0.01);
      expect(Math.abs(pose.max.y - 0.551)).toBeLessThan(0.01);
      expect(pose.max.y).toBeLessThan(layout.cluster.top);
      expect(pose.min.y).toBeGreaterThan(layout.nameplate.bottom);
      expect(bounds(dummy, camera).max.y).toBeLessThan(layout.cluster.top);
      const head = bounds(dummy, camera, true);
      expect(head.isEmpty()).toBe(false);
      expect(head.min.x).toBeGreaterThan(layout.plateDebuffs.right);
      expect(head.max.y).toBeLessThan(layout.nameplate.top);
    }
  },
);
