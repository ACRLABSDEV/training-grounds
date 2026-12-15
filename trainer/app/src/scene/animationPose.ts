import * as T from "three";
import type { SceneFrame, WarriorModule } from "../../../contracts/scene";
import { AUTHORED_METRES_PER_YARD, METRES_PER_YARD } from "./travel";
import { targetStroke } from "./targetReach";
import { continuity } from "./continuity";
import type { Brake, Gait, Plant } from "./animationMotion";

type Track = T.KeyframeTrack & { createInterpolant(): T.Interpolant };
type Pose = { p: T.Vector3; q: T.Quaternion };
type Side = "l" | "r";
type Stride = { plant?: Plant; brake?: Brake; compression: number; extension: number; pitch: number; bound: number; bank: number; strafe: number; swing: number };
export type Reach = { name: string; time: number; weight: number; until?: number; target?: T.Vector3; pressed?: boolean; windup?: number };

const yAxis = new T.Vector3(0, 1, 0);
const sides = ["l", "r"] as const;
const clamp = T.MathUtils.clamp;
const smooth = T.MathUtils.smoothstep;
const rotation = () => new T.Quaternion();
const point = () => new T.Vector3();

function rigPose({ bones, clips }: WarriorModule) {
  const requested = /^(hips|root|spine_0[1-4]|(thigh|shin|foot|toes|clavicle|upper_arm|forearm|hand)_[lr])$/;
  const curves = new Map<string, Map<string, T.Interpolant>>();
  function sample(name: string) {
    let tracks = curves.get(name);
    if (tracks) return tracks;
    tracks = new Map<string, T.Interpolant>();
    const clip = clips.find((entry) => entry.name === name);
    for (const track of clip?.tracks ?? []) {
      if (requested.test(track.name.split(".")[0])) tracks.set(track.name, (track as Track).createInterpolant());
    }
    curves.set(name, tracks);
    return tracks;
  }
  return (name?: string, time = 0) => {
    const tracks = name ? sample(name) : undefined;
    const cached = new Map<string, Pose>();
    function pose(boneName: string): Pose {
      const saved = cached.get(boneName);
      if (saved) return saved;
      const bone = bones.get(boneName)!;
      const parent = bone.parent && bones.has(bone.parent.name) ? pose(bone.parent.name) : undefined;
      const location = tracks?.get(boneName + ".position")?.evaluate(time);
      const orientation = tracks?.get(boneName + ".quaternion")?.evaluate(time);
      const p = location ? point().fromArray(location) : bone.position.clone();
      const q = orientation ? rotation().fromArray(orientation) : bone.quaternion.clone();
      if (parent) {
        p.applyQuaternion(parent.q).add(parent.p);
        q.premultiply(parent.q);
      }
      const result = { p, q };
      cached.set(boneName, result);
      return result;
    }
    return pose;
  };
}

function link(a: Pose, b: Pose, c: Pose, goal: T.Vector3, open: number) {
  const u = b.p.clone().sub(a.p);
  const v = c.p.clone().sub(b.p);
  const axis = goal.clone().sub(a.p);
  const reach = axis.length();
  const d = clamp(reach, Math.abs(u.length() - v.length()) + 1e-5, u.length() + v.length() - 1e-5);
  axis.normalize();
  const along = (u.lengthSq() - v.lengthSq() + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, u.lengthSq() - along * along));
  const original = c.p.clone().sub(a.p).normalize();
  const pole = u.clone().addScaledVector(original, -u.dot(original));
  if (pole.lengthSq() < 1e-9) return;
  pole.applyQuaternion(rotation().setFromUnitVectors(original, axis));
  if (open) {
    const out = new T.Vector3(Math.sign(open) * 0.78, 0, 1).projectOnPlane(axis);
    pole.normalize().lerp(out.normalize(), Math.abs(open));
  }
  const first = pole.setLength(height).addScaledVector(axis, along);
  const second = axis.clone().multiplyScalar(d).sub(first);
  const upper = rotation().setFromUnitVectors(u.normalize(), first.normalize()).multiply(a.q);
  const lower = rotation().setFromUnitVectors(v.normalize(), second.normalize()).multiply(b.q);
  return { upper, lower, residual: axis.multiplyScalar(reach - d) };
}

export function contactPose(warrior: WarriorModule, footwork = false) {
  const { bones } = warrior;
  if (!bones.has("spine_04") || !bones.has("toes_l") || !bones.has("toes_r")) return;
  const read = rigPose(warrior);
  const guard = read("idle_combat");
  const planted = { l: guard("toes_l").p, r: guard("toes_r").p };
  const originals = new Map<T.Bone, T.Quaternion>();
  const pelvis = bones.get("hips")!;
  let originalHeight: number | undefined;
  const motion = continuity(bones, read, set, (pose, side, goal, open) => {
    const ankle = pose("foot_" + side);
    const offset = goal.clone().sub(pose("toes_" + side).p);
    solve(pose, side, true, ankle.p.clone().add(offset), ankle.q, open);
  }, finishStrike, (pose, side, goal, q) => solve(pose, side, false, goal, q), planted);
  function restore() {
    motion.restore();
    if (originalHeight !== undefined) pelvis.position.y = originalHeight;
    originalHeight = undefined;
    for (const [bone, q] of originals) bone.quaternion.copy(q);
    originals.clear();
  }
  function set(name: string, q: T.Quaternion) {
    const bone = bones.get(name)!;
    if (!originals.has(bone)) originals.set(bone, bone.quaternion.clone());
    bone.quaternion.copy(q).normalize();
  }
  function reset() {
    restore();
    motion.reset();
  }
  function align(name: string, gait: Gait, side: Side) {
    const window = gait.plantWindows?.[side === "r" ? "foot_r" : "foot_l"]?.[0];
    if (!gait.direction || !gait.metersPerSecond || !window) return 0;
    const release = window[1] - window[0];
    const offset = read(name, window[0])("toes_" + side).p.sub(planted[side]);
    const seconds = offset.dot(point().fromArray(gait.direction)) / gait.metersPerSecond;
    return clamp(seconds, 0, release * 0.68) / gait.duration;
  }
  function edge(side: Side, orientation: T.Quaternion) {
    const hand = bones.get("hand_" + side);
    const socket = side === "l" ? warrior.sockets.hand_l : warrior.sockets.hand_r;
    const item = socket?.children.find((node) => node.userData.equippedSlot && node.visible);
    const tip = item?.children.find((node) => /^trail_tip(?:_\d+)?$/.test(node.name));
    if (!tip || !item || !hand) return;
    const v = tip.position.clone().multiplyScalar(0.81);
    let joint: T.Object3D | null = item;
    while (joint && joint !== hand) {
      v.multiply(joint.scale).applyQuaternion(joint.quaternion).add(joint.position);
      joint = joint.parent;
    }
    return joint ? v.applyQuaternion(orientation) : undefined;
  }
  function finishStrike(pose: ReturnType<typeof read>, side: Side, target: T.Vector3, weight: number, sweeping: boolean) {
    const wrist = pose("hand_" + side);
    const contact = edge(side, wrist.q);
    if (!contact) return;
    const name = "clavicle_" + side;
    const shoulder = pose(name);
    const from = contact.add(wrist.p).sub(shoulder.p).normalize();
    const to = target.clone().sub(shoulder.p).normalize();
    const correction = rotation().setFromUnitVectors(from, to);
    const angle = rotation().angleTo(correction);
    if (angle < 0.015) return;
    const turn = rotation().rotateTowards(correction, Math.min(sweeping ? 1.02 : 0.49, angle) * weight);
    const parent = pose("spine_04");
    set(name, parent.q.clone().invert().multiply(turn).multiply(shoulder.q));
  }
  function solve(pose: ReturnType<typeof read>, side: Side, leg: boolean, goal: T.Vector3, end: T.Quaternion, open = 0) {
    const upper = (leg ? "thigh_" : "upper_arm_") + side;
    const lower = (leg ? "shin_" : "forearm_") + side;
    const tip = (leg ? "foot_" : "hand_") + side;
    const parent = pose(leg ? "hips" : "clavicle_" + side);
    const result = link(pose(upper), pose(lower), pose(tip), goal, side === "l" ? open : -open);
    if (!result) return;
    if (!leg && result.residual.lengthSq() > 1e-6) {
      const blade = edge(side, end);
      if (blade) {
        const target = blade.clone().add(result.residual).normalize();
        const aim = rotation().setFromUnitVectors(blade.normalize(), target);
        end.premultiply(rotation().rotateTowards(aim, 0.22));
      }
    }
    set(upper, parent.q.clone().invert().multiply(result.upper));
    set(lower, result.upper.invert().multiply(result.lower));
    set(tip, result.lower.invert().multiply(end));
  }
  function clearBase(pose: ReturnType<typeof read>, radius: number, bearing: number, altitude: number, rail: number) {
    const outside = smooth(radius / METRES_PER_YARD, 3.1, 3.5);
    if (!outside) return;
    const center = new T.Vector3(-rail * Math.sin(bearing), 0, rail * Math.cos(bearing));
    for (const side of sides) {
      const ankle = pose("foot_" + side);
      const ball = pose("toes_" + side);
      const height = Math.min(ball.p.y - 0.07, ankle.p.y - 0.15) + altitude;
      if (height > 0.48) continue;
      const offset = point();
      for (const edge of [ball, ankle]) {
        const radial = edge.p.clone().add(offset).sub(center).setY(0);
        const depth = 0.31 + (edge === ball ? 0.22 : 0.17) - radial.length();
        if (depth > 0) offset.add(radial.setLength(depth));
      }
      if (offset.lengthSq() < 1e-8) continue;
      const push = outside * (1 - smooth(height, 0.22, 0.48));
      solve(pose, side, true, ankle.p.clone().addScaledVector(offset, push), ankle.q);
    }
  }
  function place(frame: SceneFrame, moving: number, spin: number, reaches: Partial<Record<Side, Reach>>, stride: Stride, gather: number, recoilStep: number, cross = 0) {
    const { plant, compression, bound } = stride;
    let pose = read();
    const travel = frame.snapshot?.travel;
    const dash = travel && travel.kind !== "walk" && !frame.snapshot?.airborne;
    const strength = Math.max(reaches.l?.weight ?? 0, reaches.r?.weight ?? 0);
    const load = (1 - strength) * (1 - spin);
    const sink = !travel ? compression * load : 0;
    const pitch = stride.pitch * load;
    const reach = bound * (1 - spin);
    if (sink > 1e-5 || reach > 1e-5 || pitch || stride.extension) {
      const spine = bones.get("spine_01")!;
      const lean = rotation().setFromAxisAngle(new T.Vector3(1, 0, 0), pitch + sink * 0.62 + reach * 0.14 * (1 - strength));
      set(spine.name, lean.multiply(spine.quaternion));
      originalHeight = pelvis.position.y;
      pelvis.position.y -= sink;
      for (const side of sides) {
        const foot = pose("foot_" + side);
        const goal = foot.p.clone();
        if (sink) goal.y += Math.max(sink, planted[side].y - pose("toes_" + side).p.y);
        if (stride.extension) {
          const height = pose("toes_" + side).p.y - planted[side].y;
          goal.y -= stride.extension * (1 - smooth(height, 0.075, 0.31));
        }
        goal.z += (side === "l" ? 0.13 : -0.23) * reach;
        goal.y += (side === "l" ? 0.045 : 0.11) * reach;
        solve(pose, side, true, goal, foot.q);
      }
      pose = read();
    }
    if (stride.brake && frame.snapshot?.started && moving > 0 && moving < 1) {
      const tuck = Math.sin(Math.PI * moving) * (1 - strength) * (1 - spin);
      const hip = pose("hips").p;
      for (const side of sides) {
        const hand = pose("hand_" + side);
        const close = hip.clone();
        close.x += side === "l" ? 0.64 : -0.64;
        close.y += 0.27;
        close.z += 0.64;
        solve(pose, side, false, hand.p.clone().lerp(close, 0.35 * tuck), hand.q.clone());
      }
      pose = read();
    }
    const bank = stride.bank * load;
    const strafe = stride.strafe * load;
    const swing = stride.swing * load;
    if (bank || strafe || swing) {
      const hip = pose("hips").q;
      const spine = pose("spine_01").q;
      const lean = rotation().setFromAxisAngle(new T.Vector3(0, 0, 1), bank);
      if (strafe || swing) {
        const twist = rotation().setFromAxisAngle(yAxis, 0.21 * (strafe + swing));
        lean.multiply(twist);
        const chest = pose("spine_04").q;
        set("neck", chest.clone().invert().multiply(twist.invert()).multiply(pose("neck").q));
        for (const side of sides) {
          const upper = "upper_arm_" + side;
          const clavicle = pose("clavicle_" + side).q;
          const phase = side === "l" ? strafe : -strafe;
          const drive = side === "l" ? swing : -swing;
          const arc = phase * (0.215 - 0.165 * phase) + drive * (0.45 - 0.12 * drive);
          const pump = rotation().setFromAxisAngle(new T.Vector3(1, 0, 0), arc);
          if (swing) pump.premultiply(rotation().setFromAxisAngle(new T.Vector3(0, 0, 1), -0.46 * swing));
          set(upper, clavicle.clone().invert().multiply(pump).multiply(pose(upper).q));
        }
      }
      set("spine_01", hip.clone().invert().multiply(lean).multiply(spine));
      pose = read();
    }
    if (dash || (moving < 1e-5 && spin < 1e-5)) {
      for (const side of sides) {
        const distance = dash && frame.snapshot?.distance !== undefined
          ? (frame.snapshot.distance - (side === "l" ? travel.to : travel.from)) * METRES_PER_YARD : 0;
        const pin = 1 - smooth(Math.abs(distance), 0.365, 0.68);
        if (!pin) continue;
        const ankle = pose("foot_" + side);
        const toe = pose("toes_" + side).p;
        const offset = planted[side].clone().sub(toe);
        if (footwork && !dash && side === "r") {
          offset.x = offset.z = 0;
          offset.y = Math.max(0, offset.y + recoilStep);
        }
        offset.z += distance;
        if (offset.lengthSq() > 1e-8) solve(pose, side, true, ankle.p.clone().addScaledVector(offset, pin), ankle.q);
      }
    }
    if (!frame.world || !frame.snapshot || travel) return;
    const { player, target } = frame.world;
    if (plant && spin < 1) {
      const { side, source } = plant;
      const initial = source ? read(source.name, source.time)("toes_" + side).p : planted[side];
      const anchor = initial.clone().applyAxisAngle(yAxis, Math.PI - plant.facing);
      anchor.y = planted[side].y;
      anchor.x += plant.x - player.position.x;
      anchor.z += plant.z - player.position.z;
      const offset = anchor.applyAxisAngle(yAxis, player.facing - Math.PI).sub(pose("toes_" + side).p);
      offset.y *= plant.height;
      const ankle = pose("foot_" + side);
      const goal = ankle.p.clone().addScaledVector(offset, plant.weight * (1 - spin));
      goal.y += (plant.lift ?? 0) * (1 - spin);
      solve(pose, side, true, goal, ankle.q);
      pose = read();
    }
    const x = target.position.x - player.position.x;
    const z = player.position.z - target.position.z;
    const bearing = Math.atan2(x, z) - player.facing;
    const radius = Math.hypot(x, z);
    const rail = radius - targetStroke(radius);
    if (gather && !reaches.r && !spin) {
      const fold = gather * (1 - 0.62 * smooth(radius / METRES_PER_YARD, 3.35, 4.75));
      const wrist = pose("hand_r");
      const goal = wrist.p.clone();
      goal.z -= 0.38 * fold;
      const tilt = rotation().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.8 * fold);
      solve(pose, "r", false, goal, tilt.multiply(wrist.q));
    }
    if ((moving >= 1e-5 || spin >= 1e-5) && rail < 2.45)
      clearBase(pose, radius, bearing, player.position.y - target.position.y, rail);
    if (!(reaches.r || reaches.l)) return;
    const close = 1 - smooth(radius, 0.14, 0.75);
    const yaw = -clamp(Math.atan2(Math.sin(bearing), Math.cos(bearing)), -Math.PI / 2, Math.PI / 2) * (1 - close);
    const tilt = rotation().setFromAxisAngle(yAxis, yaw);
    const spacing = clamp(rail - 4.5 * AUTHORED_METRES_PER_YARD, -0.62, 0.26);
    const fall = clamp(target.position.y - player.position.y, -0.68, 0.35);
    const delta = new T.Vector3(0, fall, spacing);
    const hips = pose("hips");
    const desired = hips.q.clone();
    const chest = pose("spine_04").p;
    const anchor = pose("spine_01").p;
    const destination = chest.clone();
    const source: Partial<Record<Side, ReturnType<typeof read>>> = {};
    let total = 0;
    for (const side of sides) {
      const reach = reaches[side];
      if (!reach || reach.weight <= 0) continue;
      const take = source[side] = read(reach.name, reach.time);
      total += reach.weight;
      desired.slerp(take("hips").q, reach.weight / total);
      destination.lerp(take("spine_04").p, reach.weight / total);
    }
    const whirling = reaches.l?.name === "whirlwind" || reaches.r?.name === "whirlwind";
    const drive = whirling ? 0 : spin;
    const turn = hips.q.clone().slerp(desired, moving * (1 - spin) + drive).premultiply(tilt).multiply(hips.q.clone().invert());
    const weight = smooth(strength, 0, 1);
    const forward = chest.clone().sub(anchor).applyQuaternion(turn);
    const extension = footwork && spacing < 0 ? new T.Vector3(0, fall, spacing * .29) : delta;
    const direction = destination.add(extension).applyQuaternion(tilt).sub(anchor);
    const lean = rotation().setFromUnitVectors(forward.normalize(), direction.normalize());
    const airborne = frame.snapshot.airborne ? smooth(-fall, 0.08, 0.65) : 0;
    const follow = (1 - 0.86 * drive) * (1 - 3 * cross * (1 - cross)) * (1 - 0.85 * airborne);
    const bend = 0.5 / Math.max(0.5, rotation().angleTo(lean)) * weight * follow;
    let previous = hips.q;
    for (let i = 1; i <= 4; i++) {
      const name = "spine_0" + i;
      const q = rotation().slerp(turn, weight * (0.5 + i / 8))
        .premultiply(rotation().slerp(lean, bend * (i === 4 ? 0.25 : 1))).multiply(pose(name).q);
      set(name, previous.clone().invert().multiply(q));
      previous = q;
    }
    const posed = read();
    for (const side of sides) {
      const reach = reaches[side];
      if (!reach || reach.weight <= 0) continue;
      const name = "hand_" + side;
      const hand = posed(name);
      const foreseen = source[side]!(name);
      const outside = moving && reach.name === "whirlwind"
        ? moving * smooth(side === "l" ? -yaw : yaw, 0.1, 0.48) : 0;
      if (outside) {
        const inward = side === "l" ? -1 : 1;
        foreseen.p.x += inward * 0.58 * outside;
        foreseen.q.premultiply(rotation().setFromAxisAngle(yAxis, inward * 0.44 * outside));
      }
      const spread = footwork && reach.name === "whirlwind" ? Math.max(0, spacing) : 0;
      if (spread && reach.until !== undefined && reach.until < 0) {
        const age = -reach.until;
        const tuck = smooth(age, 0, 0.01) * (1 - smooth(age, 0.01, 0.042));
        foreseen.p.x += (side === "l" ? -1 : 1) * spread * tuck;
      }
      if (airborne && !reach.pressed) {
        foreseen.p.y -= 0.38 * airborne;
        foreseen.q.premultiply(rotation().setFromAxisAngle(new T.Vector3(1, 0, 0), 1.14 * airborne));
      }
      if (close && !reach.pressed) {
        foreseen.p.z -= 0.93 * close;
        foreseen.p.x += (side === "l" ? 0.49 : -0.49) * close;
        foreseen.q.premultiply(rotation().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.6 * close));
      }
      const wrist = foreseen.p.add(delta).applyQuaternion(tilt);
      if (reach.weight > 0.6 && (reach.until ?? 0) >= 0) {
        const strike = edge(side, foreseen.q);
        if (strike) {
          strike.x += spread * (side === "l" ? 0.75 : -1.4) - 2.25 * Math.max(0, spread - 0.18);
          reach.target = strike.applyQuaternion(tilt).add(wrist);
        }
      }
      const offset = wrist.sub(hand.p).clampLength(0, 0.72 + 0.83 * spin + 0.93 * close + 0.86 * outside);
      const goal = hand.p.clone().addScaledVector(offset, reach.weight);
      const orientation = hand.q.clone().slerp(foreseen.q.premultiply(tilt), reach.weight);
      solve(posed, side, false, goal, orientation);
    }
  }
  return { restore, reset, align, place, settle: motion.settle };
}
