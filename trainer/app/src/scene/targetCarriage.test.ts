import * as T from "three";
import { expect, it } from "vitest";
import { rocker } from "./targetRig";
import { sceneWorld, METRES_PER_YARD } from "./travel";

function fixture() {
  const root = new T.Group();
  function bone(parent: T.Object3D, name: string, height: number) {
    const joint = new T.Bone();
    joint.name = name;
    joint.position.z = height;
    parent.add(joint);
    return joint;
  }
  const base = bone(root, "plinth", 0);
  base.rotation.x = -Math.PI/2;
  const bearing = bone(base, "bearing", .702);
  const plate = bone(base, "nameplate", 4.55);
  const rig = rocker(root, true);
  const world = sceneWorld(null);
  root.position.set(2.4, 0, -4.5);
  world.target.position = root.position;
  const player = new T.Vector3();
  world.player.position = player;
  const local = (node: T.Object3D) => node.getWorldPosition(new T.Vector3()).sub(root.position);
  return { root, base, bearing, plate, rig, world, player, local };
}

it("holds the front and lands the roller below the bearing from every direction", () => {
  const { root, base, bearing, plate, rig, world, player, local } = fixture();
  const wheel = root.getObjectByName("Roller")!;
  const tip = root.getObjectByName("FixedFront") as T.Mesh;
  const vertices = tip.geometry.attributes.position;
  const point = new T.Vector3();
  for (let i = 0; i < vertices.count; i++)
    if (vertices.getY(i) > point.y) point.fromBufferAttribute(vertices, i);
  expect(point.y).toBeGreaterThan(1);
  for (const facing of [0, .415, Math.PI]) {
    root.rotation.y = -facing;
    world.target.facing = facing;
    for (let a = 0; a < 12; a++) {
      const direction = new T.Vector3(Math.sin(a*Math.PI/6), 0, Math.cos(a*Math.PI/6));
      for (const yards of [0, 3.5, 4.5, 5, 15]) {
        player.copy(root.position).addScaledVector(direction, METRES_PER_YARD*yards);
        rig.sample(world, 1/60, -1, [-1, -1]);
        const slide = direction.clone().multiplyScalar(Math.min(5, yards)*(METRES_PER_YARD - 2.32/4.5));
        expect(local(base).length()).toBeLessThan(1e-7);
        expect(local(bearing).distanceTo(slide.clone().setY(.702))).toBeLessThan(1e-7);
        expect(local(plate).distanceTo(slide.clone().setY(4.55))).toBeLessThan(1e-7);
        expect(local(wheel).distanceTo(slide.clone().setY(.176))).toBeLessThan(1e-7);
        const marker = tip.localToWorld(point.clone()).sub(root.position).setY(0);
        expect(marker.angleTo(new T.Vector3(Math.sin(facing), 0, -Math.cos(facing)))).toBeLessThan(.005);
      }
    }
  }
});

it("keeps the return smooth through coincidence and locks the carriage on collapse", () => {
  const { root, plate, rig, world, player, local } = fixture();
  let last = 0;
  for (let frame = -24; frame <= 24; frame++) {
    player.copy(root.position);
    player.z -= frame * 7 * METRES_PER_YARD/60;
    const yaw = rig.sample(world, 1/60, -1, [-1, -1]);
    const turn = Math.atan2(Math.sin(yaw-last), Math.cos(yaw-last));
    expect(Math.abs(turn)).toBeLessThan(.21);
    expect(local(plate).z).toBeCloseTo(-frame*7*(METRES_PER_YARD - 2.32/4.5)/60, 6);
    last = yaw;
  }
  rig.sample(world, 0, 0, [-1, -1]);
  const stop = local(plate);
  player.copy(root.position);
  rig.sample(world, .6, .6, [-1, -1]);
  expect(local(plate).distanceTo(stop)).toBeLessThan(1e-6);
  rig.clear();
  expect(local(plate).z).toBeCloseTo(0);
});
