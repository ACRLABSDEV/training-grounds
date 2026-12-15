import { Vector3 } from "three";
import type { EffectsSetup, Footfall, SceneFrame } from "../../../contracts/scene";
import { Brush, type Point, clamp, gold, ice, white } from "./effectsBrush";
import { around, chip, dust, footfall, landingDust } from "./effectsGround";
import { METRES_PER_YARD } from "./travel";

type Stamp = Footfall & { origin: Point; axis: number; life: number; tint: number; heavy: boolean };
type Rush = {
  from: Point;
  head: Point;
  start: number;
  end: number;
  tint: number;
  height: number;
  soilAt: number;
  spacing: number;
};
const side = [-1, 1];
const dustDuration = 0.39;
const dustSteps = 14;

function scuff(b: Brush, { origin, axis, strength, side }: Stamp, t: number) {
  const a = (1 - t) * strength * 0.7;
  const spread = t * (2 - t);
  const heel = around(b, origin, axis, 0.1);
  const toe = around(b, origin, axis, -0.18);
  const normal = axis + Math.PI / 2;
  b.quad(
    around(b, heel, normal, 0.08), around(b, heel, normal, -0.08),
    around(b, toe, normal, -0.11), around(b, toe, normal, 0.11), 0x331b12, a * 0.83, a * 0.2,
  );
  for (let i = 0; i < 3; i++) {
    const theta = axis + (i - 1) * 0.75 + (side === "l" ? -0.29 : 0.29);
    const r = 0.1 + strength * spread * (i === 1 ? 0.42 : 0.24);
    const size = (0.105 + 0.19 * spread) * (i === 1 ? 1 : 0.72);
    dust(b, around(b, heel, theta, r), size, a, i + 3);
    chip(b, heel, theta + 0.17, r + t * 0.25, 0.08 + i * 0.083, t, 0.044, a, 0xffcd8b);
  }
}

function wake(b: Brush, { from, head, start, end, tint, height, soilAt, spacing }: Rush, now: number) {
  const length = head.distanceTo(from);
  if (length < 0.03 || now <= start) return;
  const dx = (head.x - from.x) / length;
  const dz = (head.z - from.z) / length;
  const point = (along: number, across: number, y: number) =>
    b.point().set(from.x + dx * along - dz * across, from.y + y, from.z + dz * along + dx * across);
  const duration = Math.min(end, now) - start;
  const strength = clamp((end - now + 0.135) / 0.135) * clamp(length / 0.71);
  const span = Math.min(3.8, length);
  for (const s of side) {
    for (let j = 0; j < 2 && strength > 0; j++) {
      const mid = (t: number) => {
        const drift = 0.04 * Math.sin(19 * now + 5 * t + s);
        const width = 0.5 + j * 0.16 + t * (0.34 + 0.37 * t) + drift;
        const lift = (0.77 - j * 0.36) * (1 - t) + 0.12 + 0.18 * t * t + drift;
        return point(length - span * t, s * width, height + lift);
      };
      let last = mid(0);
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const p = mid(t);
        const a = (1 - t) * strength * 0.7;
        const width = (1 - j * 0.41) * (1.16 - t);
        b.stroke(last, p, width * 0.23, tint, a * 0.24, width * 0.19);
        b.stroke(last, p, width * 0.091, tint, a * 0.92, width * 0.079);
        b.stroke(last, p, width * 0.032, white, a, width * 0.027);
        last = p;
      }
    }
    const count = Math.floor(length / spacing);
    for (let i = count; i > Math.max(count - dustSteps, 0); i--) {
      const at = i * spacing;
      const t = (now - start - duration * at / length) / dustDuration;
      if (t >= 1 || at < soilAt) break;
      const drift = Math.sin(i * 7.16 + s * 3.5);
      const a = (1 - t * t) * 0.91;
      const q = point(at - 0.28 * t, s * (0.23 + t * (0.62 + drift * 0.25)), 0);
      dust(b, q, 0.23 + 0.24 * t + drift * 0.068, a, i % 11);
      chip(b, q, Math.atan2(-dz * s, dx * s), 0.22 + 0.44 * t, 0.32 + drift * 0.24, t, 0.052, a, tint);
      const p = point(at - t * 0.53, s * (0.51 + 0.93 * t), (0.47 + 0.24 * drift) * 4 * t * (1 - t));
      const tail = point(at - t * 0.53 - 0.32, s * (0.59 + 0.93 * t), p.y - from.y + 0.055);
      b.stroke(p, tail, 0.057, tint, a, 0);
      b.disc(p, 0.032, white, a);
    }
  }
}

export function motionEffects({ warrior, animation }: EffectsSetup, b: Brush) {
  const stamps: Stamp[] = [];
  const last = new Vector3();
  let initialized = false;
  let airborne = false;
  let previousTravel: string | undefined;
  let rush: Rush | undefined;

  function reset() {
    stamps.length = 0;
    rush = undefined;
    previousTravel = undefined;
    initialized = airborne = false;
  }

  function draw({ time, snapshot, world }: SceneFrame, feet: Point, pull: boolean) {
    const travel = snapshot?.travel;
    const dash = travel && travel.kind !== "walk" ? travel : undefined;
    const air = snapshot?.airborne ?? world?.player.grounded === false;
    const velocity = world?.player.velocity;
    const axis = velocity && Math.hypot(velocity.x, velocity.z) > 0.01
      ? Math.atan2(-velocity.x, -velocity.z)
      : -(world?.player.facing ?? 0);
    const center = b.point().set(feet.x, 0.052, feet.z);
    const falls = animation.footfalls ?? [];
    const add = (fall: Footfall) => {
      const { side, time: at, gait } = fall;
      const launch = gait === "charge" || gait === "intercept";
      const landing = gait === "arrive" || gait === "land";
      const heavy = launch || landing || gait === "jump" || gait === "pull";
      if (air && gait !== "jump") return;
      if (stamps.some(s => s.time === at && (heavy || s.side === side) && s.gait === gait)) return;
      const foot = !heavy && warrior.bones.get("foot_" + side);
      const origin = foot ? foot.getWorldPosition(new Vector3()) : center.clone();
      if (launch && rush) origin.copy(rush.from);
      else if (velocity && at < time) {
        origin.x -= velocity.x * (time - at);
        origin.z -= velocity.z * (time - at);
      }
      origin.y = center.y;
      const tint = rush && (launch || gait === "arrive") ? rush.tint : 0xffdda7;
      const life = heavy ? (gait === "jump" ? 0.145 : 0.215) : 0.135 + fall.strength * 0.08;
      stamps.push({ ...fall, origin, life, tint, heavy, axis: axis + (landing ? Math.PI : 0) });
    };
    const fallback = (gait: string, strength: number, at = time) => {
      if (!falls.some(f => f.gait === gait)) add({ gait, side: "r", time: at, strength });
    };
    if (dash && dash.start !== rush?.start) {
      const from = initialized ? last.clone() : center.clone();
      if (velocity) {
        from.x = center.x - velocity.x * (time - dash.start);
        from.z = center.z - velocity.z * (time - dash.start);
      }
      const distance = Math.abs(dash.from - dash.to) * METRES_PER_YARD;
      const speed = dash.duration > 0 ? distance / dash.duration : 0;
      rush = {
        from, head: center.clone(), start: dash.start, end: dash.start + dash.duration,
        tint: dash.kind === "intercept" ? ice : gold,
        soilAt: air ? Infinity : 0, height: 0,
        spacing: Math.max(0.41, speed * dustDuration / dustSteps),
      };
      fallback(dash.kind, 0.9, dash.start);
    }
    if (rush) {
      if (dash) {
        rush.head.copy(center);
        rush.height = air ? Math.max(0, world?.player.position.y ?? (feet.y - 0.08)) : 0;
        if (!air && rush.soilAt === Infinity) rush.soilAt = center.distanceTo(rush.from);
      } else if (previousTravel === "charge" || previousTravel === "intercept") {
        rush.head.copy(center);
        rush.height = 0;
        rush.end = Math.min(time, rush.end);
        if (!air) fallback("arrive", 1, rush.end);
      }
      if (time - rush.end >= dustDuration) rush = undefined;
      else wake(b, rush, time);
    }
    if (initialized && air !== airborne && !dash) fallback(air ? "jump" : "land", air ? 0.69 : 1);
    if (!world && !air && !rush && (pull || !!previousTravel !== !!travel)) fallback("pull", 0.82);
    for (const f of falls) add(f);
    for (let i = stamps.length - 1; i >= 0; i--) {
      const stamp = stamps[i];
      const t = (time - stamp.time) / stamp.life;
      if (t >= 1) stamps.splice(i, 1);
      else if (t >= 0) {
        if (stamp.gait === "land") landingDust(b, stamp.origin, t, stamp.axis);
        else if (stamp.heavy) footfall(b, stamp.origin, t, stamp.axis, stamp.strength, stamp.tint);
        else scuff(b, stamp, t);
      }
    }
    last.copy(center);
    initialized = true;
    previousTravel = travel?.kind;
    airborne = air;
  }
  return { draw, reset };
}
