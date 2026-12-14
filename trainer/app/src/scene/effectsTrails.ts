import * as T from "three";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { Brush, clamp, gold, ice, type Point, white } from "./effectsBrush";
import { churn, pivot } from "./effectsGround";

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

function edge(socket?: T.Object3D) {
  const item = socket?.children.find((node) => !("isBone" in node));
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

function ribbon(b: Brush, socket: T.Object3D | undefined, tint: number) {
  const samples: Sample[] = [];
  const pool: Sample[] = [];
  let mounted: T.Object3D | undefined;
  let read: ReturnType<typeof edge>;
  function clear() {
    while (samples.length) pool.push(samples.pop()!);
  }
  function draw(time: number, start: number, end: number) {
    const item = socket?.children.at(-1);
    if (mounted !== item) {
      clear();
      mounted = item;
      read = edge(socket);
    }
    if (!read || !item?.visible || time < start || time >= end) {
      clear();
      return;
    }
    const cutoff = Math.max(start, time - 0.113);
    while (samples.length && samples[0].time < cutoff) pool.push(samples.shift()!);
    if (samples.at(-1)?.time !== time)
      samples.push(pool.pop() ?? { base: new T.Vector3(), tip: new T.Vector3(), time });
    const head = samples.at(-1)!;
    head.time = time;
    read(head);
    const strength = clamp((end - time) / 0.045);
    const weight = (s: Sample) => strength * (1 - (time - s.time) / 0.113) ** 2;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1],
        c = samples[i];
      const from = weight(a),
        to = weight(c);
      const inset = (s: Sample, t: number) => b.point().lerpVectors(s.tip, s.base, t);
      b.quad(a.base, a.tip, c.tip, c.base, tint, from * 0.24, to * 0.24);
      b.quad(inset(a, 0.39), a.tip, c.tip, inset(c, 0.39), tint, from * 0.46, to * 0.46);
      b.quad(inset(a, 0.13), a.tip, c.tip, inset(c, 0.13), tint, from, to);
      b.stroke(a.tip, c.tip, 0.036 * from, white, to, 0.036 * to);
      b.stroke(inset(a, 0.55), inset(c, 0.55), 0.018, tint, to);
    }
    b.glow(head.tip, 0.165, tint, strength);
  }
  return { draw, clear };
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
  const right = ribbon(b, warrior.sockets.hand_r, gold);
  const left = ribbon(b, warrior.sockets.hand_l, ice);
  const counts = { r: 0, l: 0 };
  const windows: { start: number; end: number; hands: string[]; spin: boolean }[] = [];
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
        origin: new T.Vector3(),
        angle: 0,
      }));
  });

  function takeFor(id: string, side: Side) {
    const variants = groups.get(id);
    if (variants?.length) return variants[counts[side] % variants.length];
    return (
      takes.get(id) ??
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
      spin: id === "whirlwind",
    };
  }

  function receive(event: SceneEvent) {
    let id: string;
    let side: Side = "r";
    if (event.kind === "cast" && event.command !== "heroic_strike") id = event.command;
    else if (event.kind === "damage" && event.outcome !== "tick") {
      if (event.hand === "off" || /^(oh_white|whirlwind_oh)$/.test(event.source)) side = "l";
      id = event.source.replace(/^whirlwind_(mh|oh)$/, "whirlwind");
      if (/^(mh_white|oh_white|white|swing|auto_attack)$/.test(id))
        id = side === "r" ? "attack_mh" : "attack_oh";
    } else return;
    if (
      !/^(attack_[mo]h|bloodthirst|whirlwind|heroic_strike|execute|overpower|hamstring|rend|sunder_armor)$/.test(
        id,
      )
    )
      return;
    const next = window(id, side, event.contactTime);
    if (id.startsWith("attack_")) counts[side]++;
    if (
      !windows.some(
        (w) =>
          w.spin === next.spin &&
          w.start === next.start &&
          w.end === next.end &&
          w.hands.join() === next.hands.join(),
      )
    )
      windows.push(next);
  }

  function draw({ time, snapshot }: SceneFrame, center: Point, target: Point, main: Point) {
    for (let i = windows.length - 1; i >= 0; i--) if (time >= windows[i].end) windows.splice(i, 1);
    for (const side of ["r", "l"] as const) {
      const timer = side === "r" ? snapshot?.swing.main : snapshot?.swing.off;
      const next =
        side === "r" && snapshot?.heroicStrikeQueued
          ? "heroic_strike"
          : side === "r"
            ? "attack_mh"
            : "attack_oh";
      let remaining = timer?.remaining ?? Infinity;
      if (snapshot?.autoAttacking === false) remaining = Infinity;
      else if (snapshot?.travel) {
        const arrival = snapshot.travel.start + snapshot.travel.duration;
        remaining = side === "r" ? arrival - (snapshot.elapsed ?? snapshot.t) : Infinity;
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
      if (active && warrior.root.visible) stream.draw(time, active.start, active.end);
      else stream.clear();
    }
    const spin = windows.find((w) => w.spin && time >= w.start);
    if (!spin || !warrior.root.visible) return;
    const c = b.point().copy(center);
    c.y += (target.y - center.y) * 0.78;
    const r = Math.hypot(c.x - target.x, c.z - target.z) + 0.22;
    const angle = Math.atan2(main.x - center.x, main.z - center.z);
    const alpha = clamp((time - spin.start) / 0.06) * clamp((spin.end - time) / 0.095);
    churn(b, center, angle, r, alpha, (time - spin.start) / (spin.end - spin.start));
    for (const plant of plants) {
      const age = time - (spin.start + plant.start);
      if (age < 0 || age >= plant.life) continue;
      if (plant.lastSpin !== spin.start) {
        const p = plant.joint.getWorldPosition(plant.origin);
        p.y = center.y;
        plant.lastSpin = spin.start;
        plant.angle = Math.atan2(p.x - center.x, p.z - center.z);
      }
      pivot(b, plant.origin, plant.angle, age / plant.life);
    }
    for (let i = 0; i < 2; i++) {
      const a = angle + Math.PI * i;
      const color = i ? ice : gold;
      b.ring(c, r, 0.245, color, alpha * 0.25, a - 3.6, 3.6, 0.32);
      b.ring(c, r, 0.086, color, alpha, a - 3.23, 3.23, 0.32);
      b.ring(c, r - 0.02, 0.032, white, alpha, a - 2.53, 2.53, 0.32);
      b.ring(c, r + 0.13, 0.035, color, alpha * 0.92, a - 2.87, 2.23, 0.33);
    }
  }

  return {
    receive,
    draw,
    reset() {
      counts.l = counts.r = windows.length = 0;
      for (const plant of plants) plant.lastSpin = -Infinity;
      left.clear();
      right.clear();
    },
  };
}
