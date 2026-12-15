import * as T from "three";
import type { SceneWorld } from "../../../contracts/scene";
import { carriage } from "./targetCarriage";

function pivot(node?: T.Object3D) {
  const joint = new T.Group();
  if (node?.parent) {
    node.parent.add(joint);
    joint.add(node);
  }
  return joint;
}

const up = new T.Vector3(0, 1, 0);
const unit = new T.Vector3(1, 1, 1);
const { clamp, smoothstep } = T.MathUtils;

function hornTip(root: T.Group, side: number) {
  const bone = root.getObjectByName(side < 0 ? "shard_l" : "shard_r");
  if (!(bone instanceof T.Bone)) return;
  const carrier = pivot(bone);
  carrier.matrixAutoUpdate = false;
  const vertices: T.Vector3[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh)) return;
    const index = mesh.skeleton.bones.indexOf(bone);
    if (index === -1) return;
    const { position, skinIndex } = mesh.geometry.attributes;
    const bind = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    for (let i = 0; i < position.count; i++)
      if (skinIndex.getX(i) === index)
        vertices.push(new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(bind));
  });
  const start = new T.Vector3();
  const launch = new T.Quaternion();
  const atRest = new T.Quaternion();
  const axis = new T.Vector3();
  const path = new T.Vector3();
  const position = new T.Vector3();
  const spin = new T.Quaternion();
  const rotation = new T.Quaternion();
  const projected = new T.Vector3();
  const matrix = new T.Matrix4();
  const landing = new T.Matrix4();
  let detached = false;
  let settled = false;
  return (age: number) => {
    if (age < 0) {
      if (detached) {
        carrier.matrix.identity();
        carrier.matrixWorldNeedsUpdate = true;
      }
      detached = settled = false;
      return;
    }
    if (!detached) {
      bone.updateWorldMatrix(true, false);
      bone.matrixWorld.decompose(start, launch, position);
      path.set(side, 0, 0).applyQuaternion(launch);
      path.y = 0;
      path.normalize();
      axis.crossVectors(up, path).normalize();
      atRest.setFromAxisAngle(up, Math.atan2(path.x, path.z) - side * Math.PI / 2 + .27);
      atRest.multiply(new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, side * 1.07, 0)));
      path.multiplyScalar(1.72).addScaledVector(axis, -.67 * side);
      detached = true;
    }
    if (!settled) {
      const t = clamp(age / .79, 0, 1);
      const bounce = clamp((age - .79) / .21, 0, 1);
      const skip = clamp((age - 1) / .095, 0, 1);
      const roll = .81 * t + .15 * bounce + .04 * skip;
      position.copy(start).addScaledVector(path, roll);
      rotation.copy(launch).slerp(atRest, roll);
      spin.setFromAxisAngle(axis, Math.PI * 2 * roll);
      rotation.premultiply(spin);
      projected.copy(up).applyQuaternion(spin.copy(rotation).invert());
      let clearance = 0;
      for (const v of vertices) clearance = Math.max(clearance, -v.dot(projected));
      position.y = T.MathUtils.lerp(start.y, root.position.y + clearance + .002, t * t)
        + .56 * t * (1 - t) + .34 * bounce * (1 - bounce) + .059 * skip * (1 - skip);
      landing.compose(position, rotation, unit);
      settled = skip === 1;
    }
    carrier.parent!.updateWorldMatrix(true, false);
    carrier.matrix.copy(carrier.parent!.matrixWorld).invert()
      .multiply(landing)
      .multiply(matrix.copy(bone.matrix).invert());
    carrier.matrixWorldNeedsUpdate = true;
  };
}

export function rocker(root: T.Group, controlled = false) {
  const plate = pivot(root.getObjectByName("bearing") ?? root.getObjectByName("rock"));
  const slide = controlled && root.getObjectByName("bearing") ? carriage(root, plate) : undefined;
  const head = pivot(root.getObjectByName("mask"));
  const weights = ["l", "r"].map(side => pivot(root.getObjectByName("chain_" + side)));
  const left = hornTip(root, -1);
  const right = hornTip(root, 1);
  let yaw = 0;
  let look = 0;
  let turn = 0;
  let aligned = false;
  let latched = false;

  function clear() {
    aligned = latched = false;
    slide?.move(0, 0);
    plate.rotation.z = head.rotation.z = yaw = look = turn = 0;
    for (const weight of weights) weight.rotation.set(0, 0, 0);
    left?.(-1);
    right?.(-1);
  }

  function sample(world: SceneWorld | undefined, dt: number, fall: number, breaks: readonly number[]) {
    if (world && !latched) {
      const { player, target } = world;
      const x = player.position.x - target.position.x;
      const z = player.position.z - target.position.z;
      const r2 = x * x + z * z;
      const distance = slide?.move(x, z) ?? Math.sqrt(r2);
      const speed = ((player.velocity.x - target.velocity.x) * z - (player.velocity.z - target.velocity.z) * x)
        / Math.max(.04, r2);
      turn = T.MathUtils.damp(turn, clamp(speed, -3, 3), 18, dt);
      if (r2 > .0001) {
        const desired = Math.atan2(x, z) + target.facing - .033 * turn;
        if (aligned && distance < 1.2) {
          const delta = Math.atan2(Math.sin(desired - yaw), Math.cos(desired - yaw));
          const travel = 4 * Math.PI * dt;
          yaw += clamp(delta, -travel, travel);
        } else yaw = desired;
      }
      aligned = true;
      const offset = Math.PI - yaw;
      look = Math.atan2(Math.sin(offset), Math.cos(offset)) - .13 * Math.sin(offset);
    }
    if (fall >= 0) latched = true;
    const coast = 1 - smoothstep(fall, 0, .24);
    plate.rotation.z = yaw;
    head.rotation.z = look * (1 - smoothstep(fall, .105, .492));
    weights[0].rotation.x = turn * coast * .09;
    weights[1].rotation.x = -turn * coast * .09;
    left?.(breaks[0]);
    right?.(breaks[1]);
    return yaw;
  }
  return { clear, sample, offset: slide?.offset };
}
