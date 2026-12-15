import * as T from "three";
import type { SceneFrame, WarriorModule } from "../../../contracts/scene";
import type { Reach } from "./animationPose";
import type { Brake } from "./animationMotion";

type Side = "l" | "r";
type Pose = (name: string) => { p: T.Vector3; q: T.Quaternion };
type Reaches = Partial<Record<Side, Reach>>;
type Pin = (pose: Pose, side: Side, goal: T.Vector3, open: number) => void;
const sides = ["l", "r"] as const;
const smooth = T.MathUtils.smoothstep;
const vector = () => new T.Vector3();

function fraction(distance: number, limit: number) {
  if (distance <= limit * 0.7) return 1;
  if (limit <= 0) return 0;
  return limit * (1 - 0.3 * Math.exp((0.7 - distance / limit) / 0.3)) / distance;
}

function deadline(reach?: Reach) {
  if (reach?.until === undefined || reach.until < -1e-6) return 0;
  return (1 - smooth(reach.until, 0, 0.06)) * smooth(reach.weight, 0, 0.3);
}

function group(name: string): Side | "hips" | "leg" | "body" {
  if (name === "hips") return "hips";
  if (/^(thigh|shin|foot|toes|toe_)/.test(name)) return "leg";
  if (/^(clavicle|upper_arm|forearm|hand|weapon|pauldron|middle|thumb|index|ring)/.test(name))
    return name.endsWith("_r") ? "r" : "l";
  return "body";
}

function guardSteps(planted: Record<Side, T.Vector3>) {
  const marks = { l: vector(), r: vector() };
  const from = vector();
  const to = vector();
  const sets = {
    l: [[0.57, 0.49], [0.25, 0.18], [0.53, 0.22], [0.32, 0.54]],
    r: [[-0.34, 0.08], [-0.63, -0.21], [-0.41, -0.28], [-0.58, 0.06]],
  };
  const next = { l: 0, r: 0 };
  let stepping: Side = "r";
  let at = -Infinity;
  let due = 0;
  let entered = false;
  function reset() {
    entered = false;
    next.l = next.r = 0;
  }
  function update(time: number, feet: Record<Side, T.Vector3>, reaches: Reaches, swing: number) {
    if (!entered) {
      entered = true;
      at = -Infinity;
      due = time + 0.08;
      stepping = "r";
      for (const side of sides) marks[side].copy(feet[side]).setY(planted[side].y);
    }
    const hand = sides.find(side => {
      const reach = reaches[side];
      const until = reach?.until ?? Infinity;
      return reach?.name !== "whirlwind" && until <= 0 && until > -0.06;
    });
    const waiting = time >= due && (swing > 0.39 || time > due + 0.42);
    if (time >= at + 0.47 && (hand || waiting)) {
      stepping = hand ?? (stepping === "r" ? "l" : "r");
      from.copy(marks[stepping]);
      const poses = sets[stepping];
      do {
        const [x, z] = poses[next[stepping]];
        next[stepping] = (next[stepping] + 1) % poses.length;
        to.set(x, planted[stepping].y, z);
      } while (to.distanceTo(from) < 0.21);
      at = time;
      due = time + (hand ? 0.72 : 0.89);
    }
    if (at === -Infinity) return 0;
    const age = time - at;
    const progress = smooth(age, 0.12, 0.36);
    const lift = Math.sin(Math.PI * smooth(age, 0.075, 0.38));
    const foot = marks[stepping].lerpVectors(from, to, progress);
    const sign = stepping === "r" ? 1 : -1;
    foot.y += 0.153 * lift;
    foot.x -= sign * 0.056 * lift;
    return sign * (smooth(age, 0, 0.16) - 1.6 * smooth(age, 0.23, 0.49) + 0.6 * smooth(age, 0.5, 0.83));
  }
  return { marks, update, reset };
}

export function continuity(
  bones: WarriorModule["bones"],
  read: () => Pose,
  set: (name: string, q: T.Quaternion) => void,
  pin: Pin,
  finishStrike: (pose: Pose, side: Side, target: T.Vector3, weight: number, sweeping: boolean) => void,
  guide: (pose: Pose, side: Side, goal: T.Vector3, q: T.Quaternion) => void,
  planted: Record<Side, T.Vector3>,
) {
  const joints = [...bones.values()].map(bone => ({
    bone, group: group(bone.name), last: new T.Quaternion(), applied: new T.Quaternion(), turn: 0,
  }));
  const hips = bones.get("hips")!;
  const rawHips = vector();
  const guard = guardSteps(planted);
  function pose() {
    return {
      hips: vector(), head: vector(), hands: { l: vector(), r: vector() }, feet: { l: vector(), r: vector() },
      grip: { l: new T.Quaternion(), r: new T.Quaternion() },
    };
  }
  let previous = pose();
  let current = pose();
  const goals = { l: vector(), r: vector() };
  const departure = { l: vector(), r: vector() };
  let stopping: Brake | undefined;
  let support: Side = "l";
  const blend = { hips: 1, body: 1, leg: 1, l: 1, r: 1 };
  const rotation = new T.Quaternion();
  const vertical = new T.Vector3(0, 1, 0);
  let previousTime = -Infinity;
  let period = 0;
  let wasDashing = false;
  let restoreHips = false;
  let dashing = false;

  function restore() {
    if (restoreHips) hips.position.copy(rawHips);
    restoreHips = false;
  }

  function reset() {
    guard.reset();
    previousTime = -Infinity;
    stopping = undefined;
    period = 0;
    dashing = false;
  }

  function record(time: number) {
    const applied = read();
    for (const joint of joints) joint.applied.copy(joint.bone.quaternion).normalize();
    current.hips.copy(hips.position);
    current.head.copy(applied("head").p);
    for (const side of sides) {
      current.feet[side].copy(applied("toes_" + side).p);
      current.hands[side].copy(applied("hand_" + side).p);
      current.grip[side].copy(applied("hand_" + side).q);
    }
    previousTime = time;
  }

  function brakeStep(brake: Brake, side: Side, time: number, toe: T.Vector3) {
    const start = departure[side];
    const second = support === side;
    const age = time - brake.at;
    const [x, , z] = brake.direction;
    const lateral = Math.abs(x);
    const outward = side === "l" ? 1 : -1;
    const span = x * (departure[support].x - start.x);
    const cross = !second && outward * x > 0 && span > 0;
    const u = second ? smooth(age, 0.12, 0.298) : smooth(age, 0, cross ? 0.199 : 0.173);
    const swing = Math.sin(Math.PI * u);
    const target = toe.clone().sub(hips.position).add(rawHips);
    if (!second && side === "l") target.copy(planted.l);
    const goal = goals[side].lerpVectors(start, target, u);
    const around = cross ? smooth(age, 0, 0.117) * (1 - smooth(age, 0.117, 0.199)) : 0;
    goal.x += x * (0.275 + Math.min(0.35, 0.7 * span)) * around;
    goal.x += (x * 0.06 + outward * (second ? 0.04 + lateral * 0.16 : 0.04)) * swing;
    const push = second ? 0.045 : 0.125;
    goal.z += (z * push + outward * lateral * 0.155) * swing;
    const height = second ? smooth(age, 0, 0.069) : u;
    const ground = planted[side].y;
    goal.z += outward * 0.116 * around;
    const lift = second ? 0.163 + lateral * 0.05 : 0.082;
    goal.y = T.MathUtils.lerp(start.y, ground, height) + lift * swing
      + Math.max(0, toe.y - ground) * smooth(age, 0.155, 0.265);
  }

  function limitTurn(group: Side | "leg", budget: number) {
    for (const joint of joints) {
      if (joint.group !== group) continue;
      const { bone, last } = joint;
      const turn = last.angleTo(bone.quaternion);
      if (turn > budget) set(bone.name, rotation.slerpQuaternions(last, bone.quaternion, budget / turn));
    }
  }

  function settle(frame: SceneFrame, moving: number, spin: number, reaches: Reaches, brake?: Brake, cross = 0) {
    const { time } = frame;
    if (time !== previousTime) {
      period = time - previousTime;
      wasDashing = dashing;
      const swap = previous;
      previous = current;
      current = swap;
      for (const joint of joints) joint.last.copy(joint.applied);
    }
    const dt = period;
    const { hips: lastHips, head, hands, feet } = previous;
    const travel = frame.snapshot?.travel;
    const dash = !!travel && travel.kind !== "walk";
    const arrival = wasDashing && !dash;
    dashing = dash;
    if (dt < 0 || dt >= 0.125) return record(time);
    rawHips.copy(hips.position);
    restoreHips = true;
    if (brake && brake !== stopping) {
      for (const side of sides) departure[side].copy(feet[side]);
      support = brake.support ?? (feet.l.y < feet.r.y ? "l" : "r");
    }
    stopping = brake;
    if (brake) {
      const age = time - brake.at;
      const carry = Math.sin(Math.PI * smooth(age, 0, 0.245));
      const shift = Math.sin(2 * Math.PI * smooth(age, 0, 0.313));
      const effort = 1 - Math.max(reaches.l?.weight ?? 0, reaches.r?.weight ?? 0, spin);
      hips.position.x += effort * (brake.direction[0] * 0.242 * carry + (support === "l" ? 0.073 : -0.073) * shift);
      hips.position.z += effort * brake.direction[2] * 0.206 * carry;
    }
    const { snapshot } = frame;
    const inGuard = !brake && !moving && !spin && !travel && frame.world && snapshot?.started &&
      snapshot.autoAttacking && snapshot.inMelee && !snapshot.finished;
    if (inGuard) {
      const weight = 1 - Math.max(reaches.l?.weight ?? 0, reaches.r?.weight ?? 0);
      const swing = snapshot.swing;
      const next = Math.min(swing.main?.remaining ?? Infinity, swing.off?.remaining ?? Infinity);
      const shift = guard.update(time, feet, reaches, next) * weight;
      hips.position.x += 0.19 * shift + 0.21 * (guard.marks.l.x + guard.marks.r.x) * weight;
      hips.position.y -= 0.064 * Math.abs(shift);
      hips.position.z += 0.15 * weight * (guard.marks.l.z + guard.marks.r.z - 0.2);
      const spine = bones.get("spine_01")!;
      set(spine.name, rotation.setFromAxisAngle(new T.Vector3(0, 0, 1), 0.11 * shift).multiply(spine.quaternion));
    } else guard.reset();
    const left = deadline(reaches.l);
    const right = deadline(reaches.r);
    const phase = reaches.r?.windup ?? reaches.l?.windup;
    const stride = read();
    if (phase !== undefined && !dash && !spin) {
      for (const side of sides) stride("toes_" + side);
      const side = reaches.r?.windup !== undefined ? -1 : 1;
      const load = smooth(phase, -0.075, 0.27) * (1 - Math.max(left, right));
      const coil = load * (1 - smooth(phase, 0.235, 0.63));
      const shoulders = load * (1 - smooth(phase, 0.345, 0.755));
      hips.position.x += side * 0.19 * coil;
      hips.position.y -= (moving ? 0.23 : 0.16) * coil;
      hips.position.z -= 0.1 * coil;
      set("hips", rotation.setFromAxisAngle(vertical, side * 0.47 * coil).multiply(hips.quaternion));
      const spine = bones.get("spine_01")!;
      const twist = side * (0.78 * shoulders - 0.47 * coil);
      set(spine.name, rotation.setFromAxisAngle(vertical, twist).multiply(spine.quaternion));
      const neck = bones.get("neck")!;
      set(neck.name, rotation.setFromAxisAngle(vertical, -side * 0.42 * shoulders).multiply(neck.quaternion));
    }
    const source = phase === undefined ? stride : read();
    const strike = Math.max(left, right);
    const ballistic = dash || arrival;
    const hipLimit = 5.4 + spin * 3;
    const hipMove = lastHips.distanceTo(hips.position);
    blend.hips = ballistic ? 1 : fraction(hipMove, dt * hipLimit);
    blend.body = ballistic ? 1 : fraction(head.distanceTo(source("head").p), dt * (8.4 + spin * 6));
    blend.leg = 1;
    for (const side of sides) {
      const speed = 25 + 11 * spin;
      blend[side] = ballistic ? 1 : fraction(hands[side].distanceTo(source("hand_" + side).p), dt * speed);
      const raw = stride("toes_" + side).p;
      if (brake) brakeStep(brake, side, time, raw);
      else goals[side].copy(inGuard ? guard.marks[side] : raw);
      const goal = goals[side];
      if (spin) {
        const swing = moving * Math.sin(Math.PI * spin);
        goal.y = Math.max(goal.y, planted[side].y + 0.16 * swing);
      }
      const maxStep = dt * (11.5 + 4.5 * moving + 6 * spin);
      if (!ballistic) goal.lerp(feet[side], 1 - fraction(feet[side].distanceTo(goal), maxStep));
    }
    for (const joint of joints) {
      const arc = joint.last.angleTo(rotation.copy(joint.bone.quaternion).normalize());
      joint.turn = arc;
      if (ballistic || joint.group === "leg") continue;
      const rate = joint.group === "hips" ? 15 + 31 * spin : joint.group === "body" ? 15 : 26;
      blend[joint.group] = Math.min(blend[joint.group], fraction(arc, dt * rate));
    }
    const commit = cross ? right : strike;
    blend.hips += (1 - blend.hips) * commit;
    blend.body += (1 - blend.body) * commit;
    blend.l += (1 - blend.l) * left;
    blend.r += (1 - blend.r) * right;
    const budget = Math.max(dt * Math.PI * 16, strike * 1.02);
    if (blend.hips < 1) hips.position.lerp(lastHips, 1 - blend.hips);
    for (const { bone, group, turn, last } of joints) {
      const mix = turn > budget ? Math.min(blend[group], budget / turn) : blend[group];
      if (mix < 1 && turn > 1e-6) set(bone.name, rotation.slerpQuaternions(last, bone.quaternion, mix));
    }
    if (!ballistic) {
      const adjusted = read();
      const age = brake ? time - brake.at : 0;
      const open = brake ? Math.abs(brake.direction[0]) * 0.8 * smooth(age, 0, 0.117) * (1 - smooth(age, 0.125, 0.286)) : 0;
      for (const side of sides) {
        const reach = reaches[side];
        if (reach?.target) finishStrike(adjusted, side, reach.target, deadline(reach), !!moving && reach.name === "whirlwind");
        if (open || adjusted("toes_" + side).p.distanceToSquared(goals[side]) > 1e-10)
          pin(adjusted, side, goals[side], open);
      }
      limitTurn("leg", budget);
    }
    if ((spin || reaches.l?.pressed || reaches.r?.pressed) && !ballistic && dt) {
      const adjusted = read();
      for (const side of sides) {
        const reach = reaches[side];
        const until = reach?.until ?? Infinity;
        if (until <= 0 || (!reach?.pressed && !spin)) continue;
        const wrist = adjusted("hand_" + side);
        const speed = reach?.windup !== undefined ? 42 : reach?.pressed ? 32 : 47;
        const turn = reach?.windup !== undefined ? 34 : reach?.pressed ? 27 : 35;
        const mix = Math.min(fraction(hands[side].distanceTo(wrist.p), dt * speed),
          fraction(previous.grip[side].angleTo(wrist.q), dt * turn));
        const returning = spin && side === "r" && !reach?.pressed && until < 0.1;
        if (mix >= 1 && !returning) continue;
        const goal = hands[side].clone().lerp(wrist.p, mix);
        const aim = previous.grip[side].clone().slerp(wrist.q, mix);
        if (returning) {
          const rise = 1 - smooth(until, 0.008, 0.094);
          const high = adjusted("spine_04").p.y + 0.18;
          goal.y = Math.max(goal.y, high - (1 - rise) * 0.57);
          const sweep = smooth(until, 0, 0.09) * Math.PI;
          goal.x = Math.min(goal.x, -1.25 * Math.sin(sweep));
          goal.z = Math.max(goal.z, 1.32 * Math.cos(sweep));
          aim.premultiply(rotation.setFromAxisAngle(new T.Vector3(1, 0, 0), -0.22 * rise));
        }
        guide(adjusted, side, goal, aim);
        if (returning) limitTurn(side, budget);
      }
    }
    record(time);
  }
  return { settle, restore, reset };
}
