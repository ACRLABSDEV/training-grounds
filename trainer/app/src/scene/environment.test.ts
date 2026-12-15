import * as T from "three";
import { expect, it } from "vitest";
import { environment } from "./environment";
import { standins } from "./standins";
import { AUTHORED_METRES_PER_YARD, METRES_PER_YARD } from "./travel";

async function yardScene(rowans: unknown = [[-20.94, 0, -21.46, 5.5], [25.1, 0, -16.1, 6.2]]) {
  const yard = new T.Group();
  const sky = new T.Group();
  const tarn = new T.MeshBasicMaterial({ map: new T.Texture() });
  sky.add(new T.Mesh(new T.BufferGeometry(), tarn));
  const wheel = new T.Mesh();
  wheel.name = "Millwheel";
  wheel.position.set(34.6, 1.37, 6.4);
  const leaves = new T.Mesh();
  leaves.morphTargetDictionary = { Crosswind: 0, Leeward: 1 };
  leaves.morphTargetInfluences = [0, 0];
  yard.add(wheel, leaves);
  const product = await environment({
    renderer: null,
    scene: new T.Scene(),
    canvas: {} as HTMLCanvasElement,
    container: {} as HTMLElement,
    assets: {
      manifest: { yard: { path: "yard.glb", rowans } },
      model: async key => ({ scene: key === "yard" ? yard : sky, animations: [] }),
      rig: async () => undefined,
      standins,
    },
  });
  const flight = sky.getObjectByName("Rowan fall and swifts") as T.InstancedMesh;
  function pose(time: number, dt: number, frozen: boolean) {
    product.update({ time, dt, frozen, snapshot: null, events: [], hudVisible: true });
    wheel.updateMatrixWorld();
    return {
      axle: wheel.matrixWorld.toArray(),
      wind: leaves.morphTargetInfluences!.slice(),
      bird: Array.from(flight.instanceMatrix.array.slice(0, 16)),
      mote: Array.from(flight.instanceMatrix.array.slice(-16)),
    };
  }
  return { pose, flight, tarn, yard, sky, wheel };
}

it("aligns the yard and the lake to the same world scale before camera setup", async () => {
  const { yard, sky, wheel } = await yardScene();
  const pier = new T.Vector3(-34, 0, -22);
  const world = yard.localToWorld(pier.clone().multiplyScalar(AUTHORED_METRES_PER_YARD));
  expect(world.distanceTo(pier.multiplyScalar(METRES_PER_YARD))).toBeLessThan(1e-6);
  const axle = wheel.getWorldPosition(new T.Vector3());
  expect(sky.localToWorld(wheel.position.clone()).distanceTo(axle)).toBeLessThan(1e-6);
  expect(axle.y).toBeCloseTo(1.37 * METRES_PER_YARD / AUTHORED_METRES_PER_YARD);
});

it("moves the yard on exact frozen steps and rewinds everything to the same pose", async () => {
  const { pose, flight } = await yardScene();
  const start = pose(0, 0, true);
  const first = pose(1.25, 1.25, true);
  expect(first.axle.slice(12, 15)).toEqual(start.axle.slice(12, 15));
  expect(first.axle).not.toEqual(start.axle);
  expect(first.wind).not.toEqual(start.wind);
  expect(first.bird).not.toEqual(start.bird);
  expect(first.mote).not.toEqual(start.mote);
  const version = flight.instanceMatrix.version;
  expect(pose(1.25, 0, true)).toEqual(first);
  expect(flight.instanceMatrix.version).toBe(version);
  expect(pose(0, 0, false)).toEqual(start);
  for (let n = 1; n < 75; n++) pose(n / 60, 1 / 60, false);
  expect(pose(1.25, 1 / 60, false)).toEqual(first);
});

it("keeps particle motion outside the open combat floor", async () => {
  const { pose, flight } = await yardScene();
  const m = new T.Matrix4();
  let nearest = Infinity;
  for (let frame = 0; frame < 120; frame++) {
    pose(frame * 0.5, 0.5, true);
    for (let index = 0; index < flight.count; index++) {
      flight.getMatrixAt(index, m);
      const [x, y, z] = m.elements.slice(12, 15);
      if (y < 9) nearest = Math.min(nearest, Math.hypot(x, z));
    }
  }
  expect(nearest).toBeGreaterThan(18);
  expect(nearest).toBeLessThan(29);
});

it("omits floating leaves without a matching tree", async () => {
  const { flight } = await yardScene([[27, 0, 9], [27, 0, 9, NaN], null]);
  expect(flight.count).toBe(33);
});

it("shares wind and water time and preserves the renderer's material setup", async () => {
  const { pose, tarn } = await yardScene();
  tarn.onBeforeCompile = (shader) => {
    shader.uniforms.grade = { value: 0.32 };
  };
  pose(5, 5, true);
  const program = { ...T.ShaderLib.basic, uniforms: {} } as Parameters<T.Material["onBeforeCompile"]>[0];
  tarn.onBeforeCompile(program, {} as T.WebGLRenderer);
  expect(program.uniforms.grade?.value).toBe(0.32);
  expect(program.uniforms.mill?.value).toEqual(new T.Vector2(34.6, 6.4));
  expect(program.uniforms.tarnTime?.value).toBe(5);
  pose(5.25, 0.25, true);
  expect(program.uniforms.tarnTime?.value).toBe(5.25);
  pose(0, 0, true);
  expect(program.uniforms.tarnTime?.value).toBe(0);
});
