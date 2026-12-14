import {
  Brush,
  clamp,
  ember,
  gold,
  ice,
  ink,
  jade,
  type Point,
  rose,
  tau,
  violet,
  white,
} from "./effectsBrush";
import { bead } from "./effectsStrike";

const sides = [-1, 1];

export interface Body {
  feet: Point;
  chest: Point;
  head: Point;
  main: Point;
  off: Point;
}

export function selection(b: Brush, ground: Point, execute: boolean, time: number) {
  const light = execute ? 0xff4841 : 0xff7241;
  const pulse = (1 + Math.sin(time * 7)) / 2;
  b.ring(ground, 1.204, 0.141, 0x370a12, 0.83);
  b.ring(ground, 1.175, 0.08, light, 0.96);
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4;
    b.ring(ground, 1.26, 0.046, light, 0.87, a - 0.62, 1.24);
    b.ring(ground, 1.174, 0.035, 0xffedb1, 0.82, a - 0.55, 1.1);
    if (!execute) continue;
    const mark = (offset: number, r: number) =>
      b
        .point()
        .set(ground.x + r * Math.sin(a + offset), ground.y, ground.z + r * Math.cos(a + offset));
    const tip = mark(0, 0.86 + 0.11 * pulse);
    b.quad(mark(-0.15, 1.44), mark(0, 1.32), mark(0.15, 1.44), tip, rose, 1);
    b.quad(mark(-0.07, 1.35), mark(0, 1.29), mark(0.07, 1.35), tip, white, 0.9);
  }
}

export function threshold(b: Brush, p: Point, t: number) {
  for (const s of sides) {
    const q = b.at(p, s * (1.08 + 0.97 * (1 - t) ** 3), 0, 0.39);
    const a = clamp(2.6 - 2.6 * t);
    b.glow(q, 0.54, rose, a);
    for (const d of sides)
      b.slash(b.at(q, s * 0.61, d * 0.9), q, -s * d * 0.14, 0.217, rose, a, 0xffb199);
    b.stroke(b.at(q, s * 0.18), b.at(q, -s * 0.34), 0.2, rose, a, 0);
    b.stroke(b.at(q, s * 0.14), b.at(q, -s * 0.29), 0.096, 0xffd4b9, a, 0);
  }
}

function waves(b: Brush, p: Point, extent: number, alpha: number, color: number) {
  for (const s of sides)
    for (let i = 0; i < 3; i++) {
      const r = extent * (0.71 + i * 0.23);
      b.slash(
        b.at(p, s * r * 0.66, r * 0.62),
        b.at(p, s * r * 0.66, -r * 0.62),
        -s * 0.28 * r,
        0.09 - i * 0.012,
        color,
        alpha * (1 - 0.19 * i),
      );
    }
}

function mantle(b: Brush, p: Point, size: number, alpha: number) {
  for (const s of sides) {
    const q = b.at(p, s * 0.34, -size * 0.41);
    for (let i = 0; i < 3; i++) {
      const end = b.at(p, s * size * (0.85 + i * 0.21), size * (1.04 - i * 0.39));
      b.slash(q, end, s * 0.31 * size, 0.18 * size, ink, alpha, ink);
      b.slash(q, end, s * 0.26 * size, 0.098 * size, violet, alpha, 0xead8ff);
    }
  }
}

function tusks(b: Brush, p: Point, size: number, alpha: number, color = jade) {
  for (const s of sides) {
    const q = b.at(p, 0.29 * s, -0.18);
    const tip = b.at(q, 0.28 * s * size, 0.79 * size);
    b.slash(q, tip, 0.29 * s * size, 0.222, 0x17231a, alpha, 0x17231a);
    b.slash(q, tip, 0.29 * s * size, 0.143, color, alpha, 0xe2ffcd);
    b.slash(q, b.at(q, 0.52 * s * size, 0.4 * size), 0.15 * s * size, 0.077, color, alpha);
  }
}

function mark(b: Brush, body: Body, id: string, s: number) {
  const { chest, feet, head } = body;
  switch (id) {
    case "recklessness":
      return b.crest(head, 0, 0.514, 0.88, 0.58);
    case "battle_shout":
      return b.crest(head, -1.08, 0.47, 0.86, 0.54);
    case "bloodrage":
      return b.at(chest, 0, -0.29, 1.06);
    case "potion":
      return b.at(feet, 0.865, 0.418, 0.89);
    case "reckless_swings":
      return b.at(feet, -0.97, 0.82, 0.91);
    case "berserker_rage":
      return b.at(feet, 0, -0.046, 0.84);
    case "racial":
      return b.at(feet, s * 0.48, 0.51, 0.48);
    case "flurry":
      return b.at(feet, s * 0.15, 0.66, 1.05);
    case "enrage":
      return b.at(chest, s * 0.355, 0.133, 1.01);
    default:
      return b.at(chest, s * 0.85, 0.26, 0.67);
  }
}

const tints: Record<string, number> = {
  enrage: ember,
  battle_shout: 0xffdf79,
  berserker_rage: ember,
  bloodrage: rose,
  reckless_swings: 0xff4394,
  recklessness: gold,
  racial: 0x75ff59,
  potion: 0x55ffcf,
  death_wish: violet,
  flurry: ice,
};

function gust(b: Brush, q: Point, pulse: number) {
  const center = b.at(q, 0.106, 0.054);
  const from = b.at(q, -0.368, -0.033);
  const tail = b.at(q, -0.265, -0.237);
  b.glow(center, 0.259, 0x046afa, 0.82);
  for (const [width, color] of windBands) {
    let left = from;
    let right = from;
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const theta = -1.62 + t * (5.82 + 0.35 * pulse);
      const r = 0.178 - t * t * 0.112;
      const half = width * (1 - 0.21 * t) * (1 - t ** 4);
      const outer = b.polar(center, theta, r + half);
      const inner = b.polar(center, theta, r - half);
      b.quad(left, right, inner, outer, color, 0.96);
      left = outer;
      right = inner;
    }
  }
  b.slash(tail, b.at(q, 0.266, -0.157), 0.04, 0.073, 0x1357d1, 0.96, 0x97eaff);
}

const windBands = [
  [0.099, 0x061936],
  [0.064, 0x1269d5],
  [0.026, 0xc4faff],
];

function flame(b: Brush, p: Point, time: number) {
  const size = clamp((b.bottomRoom(p) + 0.37) / 0.662);
  if (!size) return;
  const at = (x: number, y: number) => b.at(p, x * size, y * size + (1 - size) * 0.37);
  const coal = at(0, -0.045);
  b.glow(coal, 0.525 * size, ember, 0.87);
  b.disc(coal, 0.241 * size, ink, 0.96, 0.96, 0.199 * size);
  b.disc(coal, 0.195 * size, 0xff7a16, 1, 1, 0.155 * size);
  for (let i = -1; i <= 1; i++) {
    const flicker = Math.sin(i * 2.31 + time * 6);
    const root = at(i * 0.11, -0.07);
    const end = at(i * 0.214 + 0.044 * flicker, (i === 0 ? 0.37 : 0.205) + 0.032 * flicker);
    b.stroke(root, b.at(end, i * 0.019 * size, 0.049 * size), 0.204 * size, ink, 0.98, 0);
    b.stroke(root, end, 0.171 * size, ember, 1, 0);
    b.stroke(root, b.point().lerpVectors(root, end, 0.75), 0.125 * size, 0xffb219, 1, 0);
  }
  b.disc(coal, 0.142 * size, 0xffdf57, 1, 1, 0.124 * size);
  b.stroke(coal, at(0.026, 0.17), 0.216 * size, 0xffdf57, 1, 0);
  b.disc(at(0, -0.081), 0.069 * size, white, 1);
}

export function buffEnd(b: Brush, body: Body, id: string, t: number) {
  for (const s of sides) {
    const p = mark(b, body, id, s);
    for (let i = 0; i < 3; i++) {
      const q = b.at(p, s * (0.06 + 0.38 * t) * (0.65 + 0.21 * i), 0.14 * (i - 1) - 0.34 * t * t);
      b.spark(q, Math.atan2(1 - i + t, -s), 0.19 * (1 - t), 0.094, tints[id], 1 - t * t);
    }
  }
}

export function buff(b: Brush, body: Body, id: string, time: number, left: number) {
  const { chest, feet } = body;
  const pulse = (Math.sin(time * 5) + 1) / 2;
  switch (id) {
    case "enrage":
      for (const s of sides) {
        const q = mark(b, body, id, s);
        b.glow(q, 0.48, ember, 0.97);
        for (let i = 0; i < 4; i++) {
          const t = (time * 1.75 + 0.34 * i) % 1;
          const spark = b.at(q, (i - 1) * 0.076, 0.38 * t - 0.14);
          b.spark(spark, 1.56 - s * (0.2 + 0.28 * t), 0.51 * (1 - t), 0.137, ember, 1 - t * t);
        }
      }
      break;
    case "flurry": {
      for (const hand of sides) {
        const q = b.at(hand > 0 ? body.main : body.off, 0, -0.08, 0.48);
        b.glow(q, 0.31, ice, 0.59);
        for (const s of sides) {
          const start = time * 10 + s * 1.57;
          b.ring(q, 0.39, 0.114, ice, 0.88, start, 2.82, 0.19);
          b.ring(q, 0.38, 0.046, white, 0.93, start + 0.16, 2.66, 0.19);
        }
      }
      gust(b, mark(b, body, id, 0), pulse);
      break;
    }
    case "death_wish":
      mantle(b, b.at(chest, 0, 0, 0.52), 0.79 + 0.035 * pulse, 0.89);
      break;
    case "racial":
      tusks(b, b.at(feet, 0, 0.429, 0.65), 0.795 + 0.065 * pulse, 0.93, tints.racial);
      break;
    case "battle_shout": {
      const warning = left <= 10;
      const beat = warning ? (10 - left) % 1 : 0;
      const p = mark(b, body, id, 0);
      for (let i = 0; i < (warning ? 4 : 3); i++) {
        const x = 0.12 - 0.137 * i - 0.26 * beat,
          h = 0.115 + 0.089 * i + 0.081 * beat;
        const a = b.at(p, x, h),
          z = b.at(p, x, -h);
        const alpha = i === 3 ? 1 - beat : 1;
        b.slash(a, z, h * 0.52, 0.171, ink, 0.94 * alpha, ink);
        b.slash(a, z, h * 0.52, 0.093, warning ? ember : 0xffdda8, alpha, 0xffecd1);
      }
      break;
    }
    case "recklessness": {
      const root = mark(b, body, id, 0);
      b.glow(b.at(root, 0, 0.13), 0.49, gold, 0.59);
      b.stroke(b.at(root, -0.328), b.at(root, 0.328), 0.185, ink, 0.97);
      for (let i = -2; i <= 2; i++) {
        const p = b.at(root, i * 0.116, Math.abs(i) * 0.018);
        const q = b.at(
          root,
          i * 0.2,
          (i === 0 ? 0.479 : i % 2 === 0 ? 0.38 : 0.228) + pulse * 0.034,
        );
        b.stroke(p, b.at(q, i * 0.014, 0.068), 0.211, ink, 0.97, 0);
        b.stroke(p, q, 0.132, gold, 1, 0);
        b.stroke(p, q, 0.051, white, 1, 0);
      }
      b.stroke(b.at(root, -0.279), b.at(root, 0.279), 0.095, gold, 1);
      b.spark(root, -1.57, 0.126, 0.153, 0xffc032, 1);
      break;
    }
    case "bloodrage": {
      const p = mark(b, body, id, 0);
      b.glow(p, 0.39, rose, 0.81);
      bead(b, p, 0.169 + 0.016 * pulse, 1);
      break;
    }
    case "reckless_swings": {
      const p = mark(b, body, id, 0);
      const tip = b.at(p, 0.12, 0.38),
        base = b.at(p, -0.14, -0.35);
      const left = b.at(p, -0.135, -0.04),
        right = b.at(p, 0.128, 0.066);
      for (let i = 0; i < 3; i++) {
        const tint = [ink, 0xff3984, white][i];
        const w = [0.197, 0.142, 0.05][i];
        b.stroke(left, tip, w, tint, 1, 0);
        b.stroke(left, right, w, tint, 1);
        b.stroke(right, base, w, tint, 1, 0);
      }
      break;
    }
    case "potion": {
      const p = mark(b, body, id, 0);
      for (let i = 0; i < 3; i++) {
        const q = b.at(p, i === 1 ? 0.17 : -0.017, (i - 1) * 0.18 + 0.036 * Math.sin(time * 3 + i));
        const r = [0.144, 0.089, 0.065][i];
        b.disc(q, r + 0.044, 0x04212b, 0.91);
        b.disc(q, r, 0x43ffd1, 0.46, 1);
        b.disc(b.at(q, -r * 0.28, r * 0.38), r * 0.4, white, 1);
      }
      break;
    }
    case "berserker_rage":
      flame(b, mark(b, body, id, 0), time);
      break;
  }
}

export function cast(b: Brush, body: Body, id: string, t: number) {
  const { chest, feet, head, main, off } = body;
  const a = clamp((1 - t) * 1.6);
  const reach = t * (2 - t);
  switch (id) {
    case "battle_shout":
    case "demoralizing_shout":
    case "shout":
      waves(b, head, 0.61 + 1.25 * reach, a, id === "demoralizing_shout" ? violet : gold);
      break;
    case "bloodrage":
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4 + t * 0.52;
        const from = b.polar(chest, angle, (1.19 + 0.23 * Math.cos(i)) * (1 - t));
        b.spark(from, angle + Math.PI - 0.52, 0.47 * (1 - t), 0.097, rose, a);
        b.disc(from, 0.075, rose, a);
      }
      b.glow(b.at(chest, 0, 0, 0.32), 0.57, rose, reach * a);
      break;
    case "berserker_rage":
      for (const s of sides) {
        const root = b.at(feet, s * 0.34, 0.32);
        for (let i = 0; i < 3; i++) {
          const end = b.at(root, s * (0.22 + i * 0.38), 1.18 + reach * 1.19 - i * 0.38);
          b.slash(root, end, s * 0.31, 0.206 - i * 0.025, ember, a);
          b.glow(end, 0.29, gold, a * 0.57);
        }
      }
      break;
    case "death_wish":
      mantle(b, chest, 0.77 + reach * 0.53, a);
      break;
    case "reckless_swings":
      for (const hand of [main, off]) {
        const s = hand === main ? 1 : -1;
        for (let i = 0; i < 2; i++) {
          const base = b.at(hand, s * (i * 0.32 + reach * 0.21), -0.68);
          const elbow = b.at(base, -s * 0.2, 0.54);
          const tip = b.at(elbow, s * 0.5, 0.76);
          b.spark(elbow, Math.atan2(tip.y - elbow.y, s * 0.5), 0.88, 0.12, rose, a);
          b.stroke(elbow, base, 0.13, rose, a, 0);
          b.stroke(elbow, base, 0.051, white, a, 0);
        }
      }
      break;
    case "recklessness":
      for (let i = 0; i < 13; i++) {
        const angle = ((i - 1) * Math.PI) / 10;
        const start = b.polar(head, angle, 0.49 + reach * 0.27);
        b.spark(start, angle, i % 2 ? 0.24 : 0.51, 0.104, gold, a);
        b.glow(start, 0.185, gold, a);
      }
      break;
    case "racial":
      tusks(b, chest, 1.39 + 0.42 * reach, a);
      break;
    case "battle_stance":
    case "defensive_stance":
    case "berserker_stance": {
      const tint = id === "battle_stance" ? gold : id === "defensive_stance" ? ice : ember;
      const radius = 0.57 + 0.64 * reach;
      const center = b.at(feet, 0, 0.14 + t * 0.32, 0.68);
      b.ring(feet, radius, 0.11, tint, a);
      for (const s of sides) {
        const start = b.at(center, s * 0.76, 0.29, 0.13);
        const tip =
          id === "berserker_stance"
            ? b.at(center, -s * 0.61, 1.18, 0.16)
            : b.at(center, 0, id === "defensive_stance" ? -0.13 : 0.91, 0.16);
        b.stroke(start, tip, 0.23, ink, 0.84 * a, 0.098);
        b.stroke(start, tip, 0.17, tint, a, 0.065);
        b.stroke(start, tip, 0.071, white, a, 0.015);
      }
      break;
    }
    case "potion":
      for (let i = 0; i < 10; i++) {
        const q = b.at(head, Math.sin(i * 3.9 + t * 2) * 0.71, -0.79 + i * 0.131 + t * 0.95, 0.51);
        const r = 0.087 + 0.031 * Math.cos(i * 9);
        b.glow(q, 0.25, jade, a);
        b.disc(q, r * 1.26, 0x043942, a * 0.72, a);
        b.disc(q, r, jade, a * 0.2, a);
        b.disc(b.at(q, -r * 0.32, r * 0.48), r * 0.32, white, a);
      }
      break;
  }
}

export function projectile(b: Brush, from: Point, to: Point, t: number) {
  const path = (u: number) => {
    const q = b.point().lerpVectors(from, to, u);
    const bend = 4 * u * (1 - u);
    q.y += 1.09 * bend;
    return b.at(q, 0.94 * bend, 0, 0.36 * bend);
  };
  const p = path(t);
  const angle = t * 8;
  const rear = b.polar(p, angle, -0.24);
  const end = b.polar(p, angle, 0.24);
  b.stroke(rear, end, 0.254, ink, 1);
  b.stroke(rear, end, 0.187, ember, 1);
  b.stroke(b.polar(p, angle, -0.063), b.polar(p, angle, 0.063), 0.22, gold, 1);
  b.glow(end, 0.32, gold, 1);
  b.disc(end, 0.071, white, 1);
  b.spark(end, angle, 0.31, 0.086, gold, 1);
  for (let i = 1; i <= 8; i++) {
    const u = t - 0.032 * i;
    if (u < 0) break;
    const trail = path(u);
    b.disc(trail, 0.096, ink, 0.45 - 0.048 * i, 0);
    b.spark(trail, i * 2.4, 0.091, 0.056, gold, 1 - i / 9);
  }
}
