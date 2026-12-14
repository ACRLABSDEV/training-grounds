import type { HitOutcome } from "../../../contracts/engine";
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
  white,
} from "./effectsBrush";

const crimson = 0x90001f;
const sides = [-1, 1];

export function bead(b: Brush, p: Point, r: number, alpha: number) {
  b.stroke(p, b.at(p, 0, r * 2.6), r * 1.8, crimson, alpha, 0);
  b.disc(p, r * 1.15, ink, alpha);
  b.disc(p, r, crimson, alpha);
  b.disc(b.at(p, 0, r * 0.28), r * 0.8, rose, alpha);
  b.disc(b.at(p, -r * 0.3, r * 0.55), r * 0.28, 0xffeee0, alpha);
}

export function impact(
  b: Brush,
  p: Point,
  outcome: HitOutcome,
  off: boolean,
  t: number,
  strength = 0,
  focus = 1,
) {
  const a = clamp((1 - t) * 1.75);
  const sign = off ? -1 : 1;
  const color = off ? ice : gold;
  if (outcome === "miss") {
    const x = sign * (0.37 + 1.1 * t);
    for (let i = 0; i < 2; i++) {
      const start = b.at(p, x + sign * 0.14 * i, 0.52 - i * 0.12);
      b.slash(
        start,
        b.at(start, 0.48 * sign, -1.08 + i * 0.25),
        -0.18 * sign,
        0.086 - 0.035 * i,
        0xffbd9f,
        a * 0.91,
      );
    }
    return;
  }
  if (outcome === "dodge") {
    for (let i = 0; i < 3; i++) {
      const x = -sign * (0.32 + i * 0.23 + 0.72 * t);
      const y = 0.25 + t * 0.35;
      const tip = b.at(p, x - 0.29 * sign, y + 0.04);
      for (const side of sides)
        b.slash(
          b.at(p, x, y + side * (0.45 - i * 0.058)),
          tip,
          side * sign * 0.014,
          0.113,
          jade,
          a * (0.52 + i * 0.24),
        );
    }
    return;
  }
  if (outcome === "parry" || outcome === "block") {
    const block = outcome === "block";
    const tint = block ? gold : 0xff73cb;
    const tip = b.at(p, sign * (0.57 + 0.44 * t), 0.47);
    b.glow(p, 0.47, tint, a);
    for (const s of sides) {
      const x = block ? 0.34 * s : 0.52 * s;
      b.slash(
        b.at(p, block ? x : -x, -0.45),
        b.at(p, x, 0.55),
        block ? 0.06 * s : 0,
        0.14,
        tint,
        a,
      );
    }
    if (!block) b.spark(p, 0.35 + (off ? 2.45 : 0), p.distanceTo(tip), 0.08, tint, a);
    return;
  }
  if (outcome === "tick") {
    const drop = b.at(p, -0.21, -0.23 - t * t * 0.75);
    b.glow(drop, 0.34, rose, a);
    bead(b, drop, 0.144 - 0.052 * t, a);
    for (const s of sides) bead(b, b.at(p, -0.24 + s * 0.31 * t, -0.56 * t * t), 0.044, a);
    return;
  }
  if (outcome === "glance") {
    b.glow(p, 0.23, 0xc2cdff, a);
    for (let i = 0; i < 4; i++) {
      const angle = (off ? Math.PI : 0) + sign * (i * 0.21 - 0.2);
      b.spark(
        b.polar(p, angle, 0.04 + t * 0.44),
        angle,
        (1 - t) * (0.66 - 0.078 * i),
        0.08,
        0x9bafff,
        a,
      );
    }
    return;
  }
  const crit = outcome === "crit";
  const scale = crit ? 1.73 + 0.48 * strength : 1.13;
  const flash = clamp((1 - t) * (crit ? 2.1 : 3.45));

  const spread = t * (2 - t);
  const edge = off ? ice : crit ? 0xff8721 : gold;
  const core = off ? 0xb7f5ff : 0xffd496;
  b.glow(
    p,
    scale * (0.44 + 0.07 * spread),
    crit ? (off ? 0x149fff : ember) : color,
    flash * 0.83 * focus,
  );
  for (let i = 1; i <= (crit ? 12 : 6); i++) {
    const angle = i * 5.32 + 0.73;
    const q = b.polar(p, angle, (0.08 + spread) * (0.54 + 0.35 * Math.sin(i * 7)) * scale);
    q.y -= 0.61 * t * t;
    b.disc(q, (crit ? 0.023 : 0.038) * scale, edge, flash);
  }
  if (crit) {
    for (let i = 0; i < 4; i++) {
      const angle = (i * tau) / 4 + 0.27;
      b.spark(p, angle, (i % 2 ? 0.53 : 0.77) * scale * (1 - t), 0.1, edge, a, core);
    }
  }
  for (let i = 0; i < (crit ? 15 : 9); i++) {
    const angle = (off ? 2.8 : 0.29) + i * 2.4;
    const speed = 0.43 + 0.24 * Math.sin(i * 8.7);
    const distance = (0.08 + spread) * speed * scale;
    const q = b.polar(p, angle, distance);
    q.y -= 0.23 * t * t;
    b.spark(
      q,
      angle - Math.cos(angle) * t * t,
      speed * scale * (0.66 - t * 0.4),
      (crit ? 0.047 : 0.068) * scale * (1 - t * 0.32) * focus,
      edge,
      flash * (1 - t * 0.17),
      crit ? core : white,
    );
  }
  const flare = clamp((0.96 - t) * 3.45);
  if (flare > 0) {
    const size = (crit ? scale * 0.82 : scale) * (1 - t * 0.44);
    for (let i = 0; i < 6; i++) {
      const angle = sign * (i * 1.047 + 0.31 + 0.16 * spread);
      const tip = b.polar(p, angle, size * (i % 2 ? 0.39 : 0.59));
      b.stroke(p, tip, (crit ? 0.164 : 0.218) * size * focus, edge, flare, 0);
      b.stroke(p, tip, (crit ? 0.087 : 0.129) * size * focus, white, flare, 0);
    }
  }
  b.disc(p, 0.15 * scale * focus, white, flash, 0);
  b.disc(p, (crit ? 0.088 : 0.12) * scale * (1 - t * 0.49) * focus, white, flash);
}

export function cut(b: Brush, p: Point, id: string, t: number, focus = 1) {
  const a = clamp((1 - t) * 1.62);
  const travel = t * (2 - t);
  const at = (x: number, y: number) => b.at(p, x, y);
  switch (id) {
    case "bloodthirst":
      for (const s of sides) {
        const left = at(s * (0.68 + travel * 0.21), 0.62);
        const bottom = at(s * 0.04, -0.68 - t * 0.24);
        b.slash(left, bottom, -0.27 * s, 0.18, crimson, a);
        b.slash(left, bottom, -0.21 * s, 0.115, rose, a);
      }
      bead(b, at(0, -0.35 - 0.23 * t), 0.159, a);
      break;
    case "execute":
      for (const s of sides) {
        const x = s * (0.19 + 0.24 * travel);
        b.slash(at(x, 1.04), at(0, -1.02 - 0.49 * travel), s * 0.16, 0.23, ember, a, 0xffcca3);
        b.slash(
          at(s * 0.95, 0.59 - travel * 0.51),
          at(0, -0.97 - travel * 0.48),
          s * 0.34,
          0.13,
          rose,
          a,
        );
      }
      b.spark(at(0, 0.28), -Math.PI / 2, 1.81, 0.16, 0xffc99c, a);
      break;
    case "heroic_strike":
      for (let i = 0; i < 3; i++) {
        const x = i * 0.18 - 0.13;
        b.slash(
          at(-0.9 + x, -0.89),
          at(0.83 + x + t * 0.3, 0.74 - i * 0.13),
          -0.24,
          i === 0 ? 0.2 : 0.057,
          gold,
          a,
        );
      }
      b.spark(at(0.46 + t * 0.4, 0.62 + t * 0.17), 0.8, 0.4, 0.1, white, a);
      break;
    case "overpower":
      for (const s of sides) {
        const elbow = at(s * (0.72 + travel * 0.13), -0.2 + 0.31 * travel);
        b.stroke(at(s * 0.08, -0.68), elbow, 0.02, 0x4491ff, a, 0.22);
        b.stroke(elbow, at(s * 0.78, 0.58 + 0.52 * travel), 0.22, 0x4491ff, a, 0);
        b.stroke(elbow, at(s * 0.11, -0.64), 0.096, white, a, 0);
        b.spark(at(s * (0.63 + 0.2 * t), 0.14 + t * 0.42), 1.57 - s * 0.19, 0.69, 0.12, ice, a);
      }
      b.spark(p, 1.57, 1.22, 0.16, ice, a);
      break;
    case "hamstring": {
      const y = -0.78 - t * 0.31;
      b.slash(at(-1.12, y + 0.18), at(1.05, y - 0.07), 0.21, 0.13, gold, a);
      for (const s of sides)
        for (let i = 0; i < 4; i++) {
          const link = at(s * (0.18 + 0.31 * travel + 0.145 * i), y + i * 0.025);
          b.disc(link, 0.108, ink, a, a, 0.08);
          b.disc(link, 0.092, gold, a, a, 0.056);
          if (i % 2 === 0) b.disc(link, 0.049, ink, a, a, 0.025);
        }
      break;
    }
    case "rend":
      for (let i = -1; i <= 1; i++) {
        const end = at(0.32 + i * 0.24, -0.49 - 0.38 * travel + 0.11 * i);
        b.slash(at(-0.42 + i * 0.23, 0.59), end, 0.11, 0.104, crimson, a);
        bead(b, end, 0.062, a);
      }
      break;
    case "sunder_armor":
      for (const s of sides) {
        const x = s * (0.23 + 0.57 * travel);
        const plate = at(x, 0.11 - t * t * 0.74);
        const tip = b.at(plate, s * 0.33, 0.37);
        b.quad(
          plate,
          b.at(plate, -s * 0.17, -0.34),
          b.at(plate, s * 0.23, -0.19),
          tip,
          0x493547,
          a,
        );
        b.stroke(plate, tip, 0.089, gold, a, 0.03);
        b.stroke(plate, b.at(plate, -s * 0.17, -0.34), 0.08, white, a, 0);
      }
      break;
    case "windfury":
      for (let i = 0; i < 3; i++) {
        const y = i * 0.27 + t * 0.54 - (1 - focus) * 0.74;
        const corner = at(0.64 + t * 0.57, -0.45 + y);
        const opacity = a * (0.36 + 0.64 * focus);
        b.slash(at(-0.89, -0.6 + y), corner, 0.32, 0.114 * focus, 0x51e5ce, opacity, 0xc7ffed);
        b.slash(corner, at(0.16, 0.06 + y), 0.23, 0.074 * focus, ice, opacity, 0xc7ffed);
      }
      break;
  }
}

export function wound(b: Brush, p: Point, time: number) {
  for (let i = -1; i <= 1; i++) {
    const base = b.at(p, i * 0.165, -0.21);
    b.stroke(b.at(base, -0.26, 0.42), base, 0.01, ink, 0.94, 0.081);
    b.stroke(b.at(base, -0.21, 0.35), base, 0.016, rose, 1, 0.046);
    const t = (time * 0.97 + i * 0.36 + 1) % 1;
    bead(b, b.at(base, 0, -0.51 * t * t), 0.076, clamp(3 * (1 - t)));
  }
}

export function stacks(b: Brush, p: Point, count: number) {
  for (let i = 0; i < Math.min(5, count); i++) {
    const q = b.at(p, 0.16 * i, -0.055 * (i - 1) ** 2);
    for (const s of sides) {
      b.stroke(q, b.at(q, 0.03 * s, 0.154 * s), 0.179, ink, 0.95, 0.045);
      b.stroke(q, b.at(q, 0.024 * s, 0.119 * s), 0.122, s > 0 ? white : gold, 1, 0.018);
    }
  }
}

export function blast(b: Brush, p: Point, t: number) {
  const a = clamp((1 - t) * 1.65);
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.4;
    const q = b.polar(p, angle, (0.28 + t * (2 - t)) * (0.8 + 0.19 * Math.cos(i * 4)));
    q.y += 0.52 * t * t;
    b.disc(q, 0.22 + 0.34 * t, ink, 0.81 * a, 0);
    b.glow(q, 0.32, ember, a * (1 - t));
    b.spark(q, angle, 0.59 * (1 - t), 0.108, gold, a);
  }
  b.glow(p, 1.01, ember, a * (1 - t));
  b.disc(p, 0.65, white, clamp(1 - t * 3), 0);
}
