import * as T from "three";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { Brush, clamp, gold, type Point } from "./effectsBrush";
import { pivot } from "./effectsGround";

interface Take {
  markers: {
    contact: number;
    trail_start: number;
    trail_end: number;
    contact_oh?: number;
    foot_l?: number[];
    foot_r?: number[];
  };
  trailHands: string[];
  group?: string;
  command?: string;
}

type Side = "r" | "l";
type Sample = { base: Point; tip: Point; time: number };

const fallbackTips: Record<string, number> = {
  axe: 0.678,
  mace: 0.745,
  mace_2h: 1.324,
  dagger: 0.581,
  sword: 0.961,
};

function edge(item?: T.Object3D) {
  if (!item || /shield/i.test(item.name)) return;
  let base: T.Object3D | undefined, tip: T.Object3D | undefined;
  item.traverse((node) => {
    if (/trail_base/i.test(node.name)) base = node;
    if (/trail_tip/i.test(node.name)) tip = node;
  });
  const length = fallbackTips[item.name];
  if (!length && !(base && tip)) return;
  return (sample: Sample) => {
    if (base && tip) {
      base.getWorldPosition(sample.base);
      tip.getWorldPosition(sample.tip);
    } else {
      item.localToWorld(sample.base.set(0, 0.09, 0));
      item.localToWorld(sample.tip.set(0, length, 0));
    }
  };
}

function ribbon(b: Brush, socket: T.Object3D | undefined) {
  const samples: Sample[] = [];
  const pool: Sample[] = Array.from({ length: 24 }, () => ({
    base: new T.Vector3(),
    tip: new T.Vector3(),
    time: 0,
  }));
  let mounted: T.Object3D | undefined;
  let read: ReturnType<typeof edge>;
  function clear() {
    while (samples.length) pool.push(samples.pop()!);
  }
  function blade() {
    const item = socket?.children.find(
      node => !("isBone" in node) && !/^(dynamite|potion)$/i.test(node.name),
    );
    if (mounted !== item) {
      clear();
      mounted = item;
      read = edge(item);
    }
    return item?.visible ? read : undefined;
  }
  function metal() {
    const sample = blade();
    if (!sample) return;
    const base = b.point();
    const tip = b.point();
    sample({ base, tip, time: 0 });
    return base.lerp(tip, 0.81);
  }
  function contact(pad: T.Object3D) {
    const head = metal();
    if (!head) return;
    const spot = pad.worldToLocal(head);
    if (Math.abs(spot.x) > 1.11 || Math.abs(spot.y) > 1.39 || Math.abs(spot.z) > 0.73) return;
    return new T.Vector3(T.MathUtils.clamp(spot.x, -0.23, 0.23), T.MathUtils.clamp(spot.y, 0.17, 0.73), 0);
  }
  function draw(time: number, start: number, end: number, id: string) {
    const sample = blade();
    if (!sample || time < start || time >= end) {
      clear();
      return;
    }
    const tint = id === "whirlwind" ? 0x62e4ff : id === "bloodthirst" ? 0xff3583 :
      id === "execute" ? 0xff641b : id === "heroic_strike" ? gold : 0xffedc0;
    const strong = !id.startsWith("attack_");
    const life = strong ? 0.086 : 0.065;
    const cutoff = Math.max(start, time - life);
    while (samples.length && samples[0].time < cutoff) pool.push(samples.shift()!);
    if (samples.at(-1)?.time !== time)
      samples.push(pool.pop() ?? { base: new T.Vector3(), tip: new T.Vector3(), time });
    const head = samples.at(-1)!;
    head.time = time;
    sample(head);
    const strength = clamp((end - time) / 0.054) * (strong ? 0.93 : 0.59);
    const weight = (s: Sample) => strength * (1 - (time - s.time) / life) ** 2;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const c = samples[i];
      const before = samples[i - 2] ?? a;
      const after = samples[i + 1] ?? c;
      const from = weight(a);
      const to = weight(c);
      const distance = a.tip.distanceToSquared(c.tip);
      if (distance > 3.2) continue;
      if (distance < 0.04 || samples.length < 3) {
        b.ribbon(a.base, a.tip, c.tip, c.base, tint, from, to);
        continue;
      }
      const mid = (key: "tip" | "base") => b.point().lerpVectors(a[key], c[key], 0.5)
        .multiplyScalar(1.125).addScaledVector(before[key], -0.0625).addScaledVector(after[key], -0.0625);
      const base = mid("base");
      const tip = mid("tip");
      const strength = (from + to) * 0.5;
      b.ribbon(a.base, a.tip, tip, base, tint, from, strength);
      b.ribbon(base, tip, c.tip, c.base, tint, strength, to);
    }
    b.glow(head.tip, 0.165, tint, strength);
  }
  blade();
  return { draw, clear, contact, metal };
}

export function trails({ assets, warrior }: EffectsSetup, b: Brush) {
  const legacy = (contact: number, start: number, end: number, hands: string): Take => ({
    markers: { contact, trail_start: start / 30, trail_end: end / 30 },
    trailHands: [...hands],
  });
  const takes = new Map<string, Take>([
    ["attack_mh", legacy(0.262, 5, 11, "r")],
    ["attack_oh", legacy(assets.manifest.weapons?.forward === "+Z" ? 0.263 : 0.279, 5, 11, "l")],
    ["strike_heavy", legacy(0.42, 9, 16, "r")],
    [
      "whirlwind",
      {
        trailHands: ["r", "l"],
        markers: {
          contact: assets.manifest.weapons?.forward === "+Z" ? 0.285 : 0.288,
          contact_oh: 0.619,
          trail_start: 5 / 30,
          trail_end: 23 / 30,
        },
      },
    ],
  ]);
  const groups = new Map<string, Take[]>();
  const definitions =
    warrior.bones.has("pivot") && !warrior.rig
      ? undefined
      : (assets.manifest.warriorClips?.clips as Record<string, Take> | undefined);
  for (const clip of warrior.clips.slice().sort((a, c) => a.name.localeCompare(c.name))) {
    const take = definitions?.[clip.name];
    if (!take?.markers) continue;
    takes.set(clip.name, take);
    if (take.command) takes.set(take.command, take);
    if (take.group) {
      if (!groups.has(take.group)) groups.set(take.group, []);
      groups.get(take.group)!.push(take);
    }
  }
  const right = ribbon(b, warrior.sockets.hand_r);
  const left = ribbon(b, warrior.sockets.hand_l);
  const counts = { r: 0, l: 0 };
  const windows: { start: number; end: number; hands: string[]; id: string }[] = [];
  const markers = takes.get("whirlwind")!.markers;
  const plants = ["foot_l", "foot_r"].flatMap((name) => {
    const joint = warrior.bones.get(name);
    const times = name === "foot_l" ? markers.foot_l : markers.foot_r;
    if (!joint || !times) return [];
    return times
      .filter((t) => t >= markers.trail_start && t < markers.trail_end)
      .map((t) => ({
        joint,
        start: t - markers.trail_start,
        life: Math.min(0.143, markers.trail_end - t),
        lastSpin: -Infinity,
        grounded: false,
        origin: new T.Vector3(),
        angle: 0,
      }));
  });

  function takeFor(id: string, side: Side) {
    const variants = groups.get(id);
    if (variants?.length) return variants[counts[side] % variants.length];
    return (
      takes.get(id) ?? (id === "cleave" ? takes.get("heroic_strike") : undefined) ??
      takes.get(id === "hamstring" || id === "rend" ? "attack_mh" : "strike_heavy")!
    );
  }

  function window(id: string, side: Side, due: number) {
    const { markers, trailHands } = takeFor(id, side);
    const contact = side === "l" ? (markers.contact_oh ?? markers.contact) : markers.contact;
    return {
      start: due + markers.trail_start - contact,
      end: due + markers.trail_end - contact,
      hands: trailHands ?? [side],
      id,
    };
  }

  function receive(event: SceneEvent) {
    let id: string;
    let side: Side = "r";
    if (event.kind === "cast" && !event.queued && !/^(heroic_strike|cleave)$/.test(event.command)) id = event.command;
    else if (event.kind === "damage" && event.outcome !== "tick") {
      if (event.hand === "off" || /^(oh_white|whirlwind_oh)$/.test(event.source)) side = "l";
      id = event.source.replace(/^whirlwind_(mh|oh)$/, "whirlwind");
      if (/^(mh_white|oh_white|white|swing|auto_attack)$/.test(id))
        id = side === "r" ? "attack_mh" : "attack_oh";
    } else return;
    if (
      !/^(attack_[mo]h|bloodthirst|whirlwind|heroic_strike|cleave|slam|execute|overpower|hamstring|rend|sunder_armor)$/.test(
        id,
      )
    )
      return;
    if (id === "slam" && event.kind === "cast") return;
    const next = window(id, side, event.contactTime);
    if (id.startsWith("attack_")) counts[side]++;
    if (
      !windows.some(
        (w) =>
          w.id === next.id &&
          w.start === next.start &&
          w.end === next.end &&
          w.hands.join() === next.hands.join(),
      )
    )
      windows.push(next);
  }

  function draw({ time, snapshot, world }: SceneFrame, center: Point) {
    for (let i = windows.length - 1; i >= 0; i--) if (time >= windows[i].end) windows.splice(i, 1);
    for (const side of ["r", "l"] as const) {
      const timer = side === "r" ? snapshot?.swing.main : snapshot?.swing.off;
      const next =
        side === "r" && snapshot?.heroicStrikeQueued
          ? "heroic_strike"
          : side === "r" && snapshot?.cleaveQueued
            ? "cleave"
          : side === "r"
            ? "attack_mh"
            : "attack_oh";
      let remaining = timer?.remaining ?? Infinity;
      if (snapshot?.autoAttacking === false) remaining = Infinity;
      else if (snapshot?.travel) {
        const arrival = snapshot.travel.start + snapshot.travel.duration;
        remaining = side === "r" ? arrival - (snapshot.elapsed ?? snapshot.t) : Infinity;
      } else if (snapshot?.inMelee === false || snapshot?.facingTarget === false) {
        remaining = Infinity;
      } else if (snapshot && !snapshot.started) {
        remaining = snapshot.phase === "prepull" ? Infinity : remaining + Math.max(0, 3 - time);
      }
      let active =
        snapshot && remaining <= 0.4 && remaining + snapshot.t <= snapshot.duration
          ? window(next, side, time + remaining)
          : undefined;
      for (const w of windows) {
        if (
          time >= w.start &&
          w.hands.includes(side) &&
          (!active || time < active.start || active.end < w.end)
        )
          active = w;
      }
      const stream = side === "r" ? right : left;
      if (active && warrior.root.visible) stream.draw(time, active.start, active.end, active.id);
      else stream.clear();
    }
    const spin = windows.find((w) => w.id === "whirlwind" && time >= w.start);
    if (!spin || !warrior.root.visible) return;
    const airborne = snapshot?.airborne ?? world?.player.grounded === false;
    for (const plant of plants) {
      const age = time - (spin.start + plant.start);
      if (age < 0 || age >= plant.life) continue;
      if (plant.lastSpin !== spin.start) {
        plant.lastSpin = spin.start;
        plant.grounded = !airborne;
        if (airborne) continue;
        const p = plant.joint.getWorldPosition(plant.origin);
        p.y = center.y;
        plant.angle = Math.atan2(p.x - center.x, p.z - center.z);
      }
      if (plant.grounded) pivot(b, plant.origin, plant.angle, age / plant.life);
    }
  }

  return {
    receive,
    draw,
    metal: (off: boolean) => (off ? left : right).metal(),
    contact: (off: boolean, pad: T.Object3D) => (off ? left : right).contact(pad),
    reset() {
      counts.l = counts.r = windows.length = 0;
      for (const plant of plants) plant.lastSpin = -Infinity;
      left.clear();
      right.clear();
    },
  };
}
