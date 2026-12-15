import { MathUtils } from "three";
import type { Footfall, MotionSample, SceneActor, SceneFrame } from "../../../contracts/scene";
import { METRES_PER_YARD } from "./travel";

export interface Gait {
  duration: number;
  loop: boolean;
  metersPerSecond?: number;
  radiansPerSecond?: number;
  direction?: [number, number, number];
  markers?: { travel?: number; arrive?: number; foot_l?: number[]; foot_r?: number[] };
  plantWindows?: { foot_l?: number[][]; foot_r?: number[][] };
}

type Pose = { name: string; time: number; weight: number; from: number };
export type Brake = {
  at: number;
  support?: "l" | "r";
  direction: [number, number, number];
};
export type Plant = {
  side: "l" | "r";
  x: number;
  z: number;
  facing: number;
  weight: number;
  height: number;
  source?: { name: string; time: number };
  lift?: number;
};
const dash = (name: string) => name === "charge" || name === "intercept";
const jumping = (name: string) => name === "jump" || name === "jump_stand";
const landing = (name: string) => name === "arrive" || name === "land";
const directions = ["run", "run_r", "strafe_r", "backpedal_r", "backpedal", "backpedal_l", "strafe_l", "run_l"];
const slow = ["walk", "walk_r", "walk_strafe_r", "walk_back_r", "walk_back", "walk_back_l", "walk_strafe_l", "walk_l"];
const opposite: Record<string, string> = {
  strafe_l: "strafe_r", strafe_r: "strafe_l",
  walk_strafe_l: "walk_strafe_r", walk_strafe_r: "walk_strafe_l",
};
const smooth = MathUtils.smoothstep;

function stride(actor: SceneActor, speed: number, turn: number) {
  if (speed < 0.025) return Math.abs(turn) < 0.01 ? "" : turn < 0 ? "turn_l" : "turn_r";
  const { x, z } = actor.velocity;
  const angle = Math.atan2(x, -z) - actor.facing;
  const sector = MathUtils.euclideanModulo(Math.round(angle * 4 / Math.PI), 8);
  return (speed < 3.5 * METRES_PER_YARD ? slow : directions)[sector];
}

function dashTime(gait: Gait, elapsed: number, duration: number) {
  const launch = gait.markers?.travel ?? 0;
  const brace = gait.markers?.arrive ?? gait.duration;
  if (duration < gait.duration) {
    const release = Math.min(duration * 0.25, gait.plantWindows?.foot_r?.[0]?.[1] ?? 0);
    const touch = Math.min(duration * 0.25, gait.duration - (gait.markers?.foot_l?.[0] ?? gait.duration));
    const progress = smooth(elapsed, release, duration - touch);
    return elapsed + progress * (gait.duration - duration);
  }
  const landing = duration - (gait.duration - brace);
  if (elapsed <= launch) return elapsed;
  if (elapsed >= landing) return brace + elapsed - landing;
  return MathUtils.mapLinear(elapsed, launch, landing, launch, brace);
}

export function motionPlayer(gaits: Record<string, Gait>, align?: (name: string, gait: Gait, side: Plant["side"]) => number) {
  const footfalls: Footfall[] = [];
  const poses = new Map<string, Pose>();
  let current = "";
  let start = 0;
  let crossfade = 0;
  let fade = 0;
  let phase = 0;
  let heading: number | undefined;
  let mouseTurn = 0;
  let turnUntil = 0;
  let bank = 0;
  let strafe = 0;
  let swing = 0;
  let strideWeight = 0;
  let plant: Plant | undefined;
  let supportPhase = 0;
  let stopAt: number | undefined;
  let brake: Brake | undefined;
  let loadAt = -Infinity;
  let loadDepth = 0;
  let compression = 0;
  let extension = 0;
  let takeoff = 0;
  let pitch = 0;
  let push = 0;
  let landingAt = -Infinity;
  let previousX = 0;
  let previousZ = 0;

  function reset() {
    poses.clear();
    footfalls.length = 0;
    phase = fade = start = crossfade = mouseTurn = turnUntil = supportPhase = 0;
    heading = undefined;
    bank = strafe = swing = strideWeight = 0;
    plant = undefined;
    stopAt = undefined;
    brake = undefined;
    loadAt = landingAt = -Infinity;
    takeoff = compression = pitch = push = extension = 0;
    current = "";
  }

  function update({ time, dt, world, snapshot, motion }: SceneFrame) {
    footfalls.length = 0;
    if (!world || !snapshot) {
      reset();
      return;
    }
    let cursor = time - dt;
    if (motion) for (const sample of motion) {
      const end = Math.min(time, sample.time);
      if (end <= cursor) continue;
      step(end, end - cursor, sample.player, sample);
      cursor = end;
    }
    step(time, Math.max(0, time - cursor), world.player, snapshot);
    const lateral = current.startsWith("strafe_") ? smooth(time - start, 0.5, 0.74) * Math.cos(2 * Math.PI * phase) : 0;
    strafe = MathUtils.damp(strafe, lateral, 22, dt);
    if (Math.abs(strafe) < 1e-4) strafe = 0;
    const direction = current === "backpedal" ? -1 : current === "run" ? 1 : 0;
    const pump = snapshot.started ? direction * Math.cos(2 * Math.PI * phase + 0.36) : 0;
    swing = MathUtils.damp(swing, pump, 24, dt);
    if (Math.abs(swing) < 1e-4) swing = 0;
    const age = time - loadAt;
    const peak = brake ? 0.108 : 0.078;
    const pressure = smooth(age, 0, peak) * (1 - smooth(age, peak, brake ? 0.3 : 0.235));
    const landed = time - landingAt;
    strideWeight = smooth(landed, 0.26, 0.42);
    const impact = smooth(landed, 0, 0.092) * (1 - smooth(landed, 0.092, 0.26));
    compression = Math.max(loadDepth * pressure, 0.255 * impact);
    extension = 0;
    if (jumping(current)) {
      const launch = smooth(age, 0, 0.014) * (1 - smooth(age, 0.014, 0.054));
      compression = 0.057 * launch;
      pitch = 0.081 * launch;
      extension = Math.min(age * 5.6, 0.175) * (1 - smooth(age, 0.035, 0.095));
    } else {
      const recoil = smooth(age, 0.145, 0.237) * (1 - smooth(age, 0.237, 0.34));
      const settle = brake && brake.direction[2] > 0 ? 0.36 : 0.065;
      pitch = brake ? brake.direction[2] * (0.205 * pressure - settle * recoil)
        : push * pressure;
    }
    if (brake && time >= brake.at + 0.32) brake = undefined;
    if (footfalls.length > 1) footfalls.sort((a, b) => a.time - b.time);
  }

  function support(side: Plant["side"], pose: Pose): Plant {
    return {
      side, x: previousX, z: previousZ, facing: heading ?? 0, weight: 1, height: 1,
      source: { name: pose.name, time: pose.time },
    };
  }

  function loadFoot() {
    if (plant && plant.weight > 0.95) return plant;
    const old = poses.get(current);
    const windows = gaits[current]?.plantWindows;
    if (!old || !windows || old.weight < 0.7 || current === "prepull_idle") return;
    for (const side of ["l", "r"] as const) {
      const spans = windows[side === "l" ? "foot_l" : "foot_r"];
      if (spans?.some(([a, b]) => old.time >= a - 1e-7 && old.time <= b + 1e-7)) return support(side, old);
    }
  }

  function step(time: number, dt: number, player: SceneActor, snapshot: Omit<MotionSample, "player" | "time">) {
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const turn = player.facing - (heading ?? player.facing);
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(angle) > 1e-8 && !player.turn) {
      mouseTurn = angle / Math.max(dt, 1 / 240);
      turnUntil = time + 0.08;
    }
    const air = snapshot.airborne ?? !player.grounded;
    const travel = snapshot.travel;
    const steering = player.turn || (time < turnUntil ? mouseTurn : 0);
    const moving = snapshot.finished ? "" : stride(player, speed, steering);
    const bend = !air && !travel && moving ? smooth(speed, 1.2, 6.4) * MathUtils.clamp(steering, -1, 1) : 0;
    bank = MathUtils.damp(bank, bend * 0.32, bend ? 13 : 16, dt);
    if (Math.abs(bank) < 1e-4) bank = 0;
    const touchdown = jumping(current) && !air && !travel && !!gaits[moving]?.metersPerSecond && !!gaits[moving]?.loop;
    let next = moving;
    if (travel && dash(travel.kind)) next = travel.kind;
    else if (air) next = jumping(current) ? current : speed < 0.025 && gaits.jump_stand ? "jump_stand" : "jump";
    else if (jumping(current) && !touchdown) next = "land";
    else if (dash(current)) next = "arrive";
    else if (landing(current) && time < start + (moving ? 0.055 : gaits[current].duration)) next = current;
    else if (!moving && snapshot.phase === "prepull") next = "prepull_idle";
    const lateral = opposite[next];
    const resume = (!current || current === "prepull_idle") && !!lateral && time - start < 0.06;
    const retrace = !!(lateral && gaits[lateral]?.plantWindows?.foot_r && gaits[lateral]?.plantWindows?.foot_l &&
      (current === lateral || (resume && poses.has(lateral))));
    const pivot = retrace && !!gaits[next]?.direction && !!gaits[next]?.plantWindows?.foot_l?.length;
    const reverse = retrace && !pivot;
    if (reverse) next = lateral;
    const gait = gaits[next];
    if (!gait) next = "";
    const changed = next !== current;
    const starting = (!current || current === "prepull_idle") && (!start || poses.size === 0 || time - start > 0.14);
    if (changed) {
      const initial = poses.size === 0 && !current && !time;
      const stopped = !next || next === "prepull_idle";
      const prev = gaits[current];
      loadAt = touchdown ? time : time - dt;
      if (touchdown) landingAt = time;
      else if (air || travel) landingAt = -Infinity;
      push = starting && next.startsWith("run") ? 0.22 : 0;
      loadDepth = stopped && prev?.loop && current !== "prepull_idle" ? (prev.radiansPerSecond ? 0.046 : 0.093)
        : gait?.metersPerSecond && gait.loop ? (starting ? 0.055 : 0.038) : 0;
      const old = resume ? plant : current ? loadFoot() : plant;
      const retaining = resume && poses.has(next);
      brake = stopped && prev?.loop && prev.direction && prev.metersPerSecond
        ? { at: time - dt, support: old?.side, direction: prev.direction } : undefined;
      if (stopped) {
        stopAt = time - dt;
        plant = old;
      } else {
        stopAt = undefined;
        if (pivot) {
          const [touch, release] = gait.plantWindows!.foot_l![0];
          phase = MathUtils.euclideanModulo((release - touch) / gait.duration - phase, 1);
          plant = old;
          if (plant) {
            plant.lift = 0;
            supportPhase = MathUtils.euclideanModulo(phase - (plant.side === "r" ? 0.5 : 0), 1);
          } else {
            const departing = poses.get(lateral);
            supportPhase = phase % 0.5 - 0.5;
            const wait = -supportPhase * gait.duration;
            if (departing && wait < 0.118) {
              plant = support(phase < 0.5 ? "r" : "l", departing);
              plant.x += player.velocity.x * wait;
              plant.z += player.velocity.z * wait;
            }
          }
        } else if (!retaining) {
          plant = undefined;
          if (old && gait?.loop && (gait.radiansPerSecond || gait.direction)) {
            const windows = gait.plantWindows?.[old.side === "r" ? "foot_r" : "foot_l"];
            if (windows?.length) {
              plant = old;
              plant.lift = 0;
              const duty = (windows[0][1] - windows[0][0]) / gait.duration;
              supportPhase = gait.radiansPerSecond ? 0 : MathUtils.clamp(phase % 0.5, duty * 0.45, duty);
              phase = windows[0][0] / gait.duration + supportPhase;
            }
          }
        }
      }
      start = landing(next) ? time : time - dt;
      crossfade = loadAt;
      fade = initial && next === "prepull_idle" ? 0 : dash(next) ? 0.05 :
        jumping(next) ? 0.08 : touchdown ? 0.115 : brake ? 0.178 : stopped ? 0.1 : pivot ? 0.17 :
        starting && lateral ? 0.162 : 0.09;
      if (resume && !pivot && (poses.get(next)?.weight ?? 0) > 0.8) fade = 0;
      for (const pose of poses.values()) pose.from = pose.weight;
      if (next && !poses.has(next)) poses.set(next, { name: next, time: 0, weight: 0, from: 0 });
      if ((jumping(next) && !dash(current)) || (dash(next) && !air)) {
        footfalls.push({ side: "r", gait: jumping(next) ? "jump" : next, time, strength: dash(next) ? 0.9 : 0.72 });
      } else if (landing(next) || touchdown) {
        footfalls.push({ side: "l", gait: touchdown ? "land" : next, time, strength: 1 });
        phase = 0;
      }
      if (jumping(next)) {
        const forward = player.velocity.x * Math.sin(player.facing) - player.velocity.z * Math.cos(player.facing);
        takeoff = smooth(forward / METRES_PER_YARD, 0, 7);
      }
      current = next;
    }
    if (!changed && !plant && gait?.loop && gait.direction && gait.metersPerSecond &&
        Math.abs(angle) > 1e-8 && Math.abs(angle) < Math.max(dt, 1 / 120) * Math.PI * 2) {
      plant = loadFoot();
      if (plant) supportPhase = MathUtils.euclideanModulo(phase - (plant.side === "r" ? 0.5 : 0), 1);
    }
    heading = player.facing;
    previousX = player.position.x;
    previousZ = player.position.z;
    if (gait?.loop && next !== "prepull_idle") {
      const rate = gait.radiansPerSecond || gait.metersPerSecond;
      const elapsed = touchdown ? 0 : dt;
      const distance = gait.radiansPerSecond ? Math.abs(angle) : speed * elapsed;
      const advance = rate ? distance / (gait.duration * rate) : dt / gait.duration;
      const strength = next.startsWith("turn") ? 0.36 : next.startsWith("walk") ? 0.48 :
        next.startsWith("backpedal") ? 0.68 : 0.84;
      if (touchdown || (starting && !retrace && !gait.radiansPerSecond)) {
        const side = !touchdown && next.endsWith("strafe_l") && gait.plantWindows?.foot_r ? "r" : "l";
        supportPhase = align?.(next, gait, side) ?? 0;
        phase = supportPhase + (side === "r" ? 0.5 : 0);
        if (gait.plantWindows?.[side === "r" ? "foot_r" : "foot_l"]) plant = {
          side,
          x: player.position.x - player.velocity.x * elapsed,
          z: player.position.z - player.velocity.z * elapsed,
          facing: player.facing,
          weight: 1,
          height: 1,
        };
        if (!touchdown) footfalls.push({ side, gait: next, time: time - dt, strength: strength * 0.56 });
      }
      const from = reverse ? -phase : phase;
      for (const side of ["l", "r"] as const) {
        const foot = side === "l" ? "foot_l" : "foot_r";
        const markers = reverse ? gait.plantWindows?.[foot]?.map((span) => -span[1]) : gait.markers?.[foot];
        for (const marker of markers ?? [side === "l" ? 0 : gait.duration / 2]) {
          if (marker >= gait.duration - 1e-6) continue;
          const at = marker / gait.duration;
          const first = Math.floor(from - at + 1e-8) + 1 + at;
          for (let crossing = first; crossing <= from + advance + 1e-8; crossing++) {
            const stamp = time - dt * (from + advance - crossing) / advance;
            const scale = gait.metersPerSecond ? speed / gait.metersPerSecond : 1;
            footfalls.push({ side, time: stamp, gait: moving, strength: Math.min(1, strength * scale) });
          }
        }
      }
      const step = reverse ? -advance : advance;
      if (plant) {
        const window = gait.plantWindows![plant.side === "r" ? "foot_r" : "foot_l"]![0];
        const release = window[1] - window[0];
        supportPhase += step;
        const seconds = supportPhase * gait.duration;
        plant.height = smooth(seconds, -0.024, 0) * (1 - smooth(seconds, release, release + 0.024));
        plant.weight = smooth(seconds, -0.118, -0.018) * (1 - smooth(seconds, release + 0.018, release + 0.118));
        if (!plant.weight) plant = undefined;
      }
      phase = MathUtils.euclideanModulo(phase + step, 1);
    }
    if (plant && stopAt !== undefined) {
      const age = time - stopAt;
      const progress = smooth(age, 0.04, 0.19);
      plant.weight = 1 - progress;
      plant.lift = 0.075 * Math.sin(Math.PI * progress);
      if (progress === 1) plant = undefined;
    }
    if (landing(next) && dt > 0) {
      for (const at of gait.markers?.foot_r ?? []) {
        const stamp = start + at;
        if (at > 0 && stamp > time - dt + 1e-8 && stamp <= time + 1e-8)
          footfalls.push({ side: "r", gait: next, time: stamp, strength: 0.48 });
      }
    }
    const blend = fade ? smooth(time - crossfade, 0, fade) : 1;
    for (const pose of poses.values()) {
      const step = gaits[pose.name];
      const primary = pose.name === next;
      pose.weight = pose.from * (1 - blend) + (primary ? blend : 0);
      if (pose.weight <= 0 && !primary) {
        poses.delete(pose.name);
        continue;
      }
      if (pose.name === "prepull_idle") pose.time = time % step.duration;
      else if (step.loop) {
        if (primary) pose.time = phase * step.duration;
      }
      else if (primary && travel && dash(next) && travel.duration > 0) {
        const elapsed = MathUtils.clamp(time - travel.start, 0, travel.duration);
        const distance = (travel.from - travel.to) * METRES_PER_YARD;
        const rate = step.metersPerSecond && distance > 0 ? distance / (travel.duration * step.metersPerSecond) : 1;
        pose.time = Math.max(1 / 60, dashTime(step, elapsed * rate, travel.duration * rate));
      } else if (primary && jumping(next)) {
        const progress = 0.5 - player.velocity.y / (15 * METRES_PER_YARD);
        const lead = 0.058 * (1 - smooth(progress, 0.042, 0.245));
        pose.time = Math.max(1 / 60, MathUtils.clamp(progress, 0, 1) * step.duration + lead);
      } else pose.time = Math.min(step.duration, primary ? time - start : pose.time + dt);
    }
  }
  return {
    update, reset, poses, footfalls,
    get plant() { return brake ? undefined : plant; },
    get brake() { return brake; },
    get bank() { return bank; },
    get strafe() { return strafe; },
    get swing() { return swing * strideWeight; },
    get strideWeight() { return strideWeight; },
    get compression() { return compression; },
    get extension() { return extension; },
    get pitch() { return pitch; },
    get bound() {
      const jump = poses.get("jump");
      return jump && takeoff ? takeoff * jump.weight * Math.sin(Math.PI * jump.time / gaits.jump.duration) ** 2 : 0;
    },
  };
}
