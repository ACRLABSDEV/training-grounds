import { Brush, type Point, clamp, ember, ink, white } from "./effectsBrush";

const sides = [-1, 1];

export function around(b: Brush, p: Point, angle: number, r: number, y = 0) {
  return b.point().set(p.x + r * Math.sin(angle), p.y + y, p.z + r * Math.cos(angle));
}

export function dust(b: Brush, p: Point, size: number, a: number, seed: number) {
  const q = b.point().copy(p);
  q.y += size * 0.37;
  b.poolLight(p, size * 1.46, 0x421e13, a * 0.81);
  b.cloud(q, size * 1.41, a * 0.92, seed);
  b.cloud(b.at(q, size * 0.42, size * 0.24), size * 0.89, a * 0.62, seed + 3);
}

export function chip(
  b: Brush,
  p: Point,
  angle: number,
  r: number,
  h: number,
  t: number,
  size: number,
  a: number,
  color: number,
) {
  const q = around(b, p, angle, r);
  b.poolLight(q, size * 1.91, ink, a * 0.61);
  q.y += 4 * h * t * (1 - t);
  const tilt = angle + 6 * t;
  const left = b.polar(q, tilt, size),
    right = b.polar(q, tilt, -size);
  const corner = b.polar(q, tilt + 1.83, size * 1.12);
  b.quad(left, corner, b.polar(q, tilt + 2.78, size * 1.1), right, 0x472111, a);
  b.triangle(left, right, b.polar(q, tilt - 1.13, size * 0.63), color, a * 0.76);
}

function scatter(
  b: Brush,
  p: Point,
  r: number,
  t: number,
  size: number,
  color: number,
  dir: number,
) {
  const a = clamp((1 - t) * 2.35);
  const spread = t * (2 - t);
  for (let i = 0; i < 16; i++) {
    const angle = dir + i * 2.4;
    const speed = 0.81 + 0.16 * Math.sin(i * 9.7);
    const q = around(b, p, angle, r * (0.43 + 0.66 * spread) * speed);
    if (i % 2 === 0) dust(b, q, (0.29 + 0.6 * spread) * speed * size, a, i);
    chip(
      b,
      p,
      angle,
      r * (0.35 + 0.76 * t) * speed,
      (0.36 + 0.24 * Math.sin(8 * i)) * size,
      t,
      (0.037 + 0.023 * Math.sin(i * 5.1) + 0.032 * speed) * size,
      a,
      color,
    );
  }
}

export function landingDust(b: Brush, p: Point, t: number, axis: number) {
  const reach = t * (2 - t);
  const fade = (1 - t * t) ** 1.5;
  for (const s of sides) {
    const angle = axis + s * 1.57;
    const heel = around(b, p, angle, 0.255);
    const base = around(b, heel, angle, 0.04 + reach * 0.37);
    const size = 0.264 + 0.206 * reach;
    base.y += 0.072 + 0.196 * reach;
    const front = b.surface(base, 0.26);
    b.cloud(front, size, fade, s + 3, 0xffdfa3);
    b.cloud(b.at(front, -s * 0.18 * reach, 0.053 + 0.125 * reach), size * 0.82, fade, s + 5, 0xfff8da);
    b.cloud(b.at(front, s * 0.18 * reach, -0.073), size * 0.89, 0.94 * fade, s + 7);
    b.cloud(b.at(front, 0, -0.042 + 0.08 * reach), size * 0.64, 0.92 * fade, s + 11, 0xffefd1);
    for (let i = 0; i < 3; i++)
      chip(b, heel, angle - 0.67 + 0.52 * i, 0.09 + reach * (0.35 + i * 0.12),
        0.136 + i * 0.07, t, 0.039 - 0.006 * i, fade, 0xffedb6);
  }
}

export function footfall(b: Brush, p: Point, t: number, axis: number, scale: number, tint: number) {
  const fade = (1 - t) ** 1.5 * scale;
  const reach = t * (2 - t);
  for (const s of sides) {
    const heel = around(b, p, axis + s * 1.57, 0.18);
    for (let i = 0; i < 2; i++) {
      const angle = axis + s * (0.84 + 1.31 * i);
      const r = (0.035 + reach * (i ? 0.24 : 0.33)) * scale;
      const size = (0.145 + 0.135 * reach) * (1 - i * 0.27);
      dust(b, around(b, heel, angle, r), size, fade * 0.71, i + 2 * s + 4);
      chip(b, heel, angle + 0.21, r + 0.14 * t, 0.092 + i * 0.043, t, 0.031, fade, tint);
    }
  }
}

export function pivot(b: Brush, p: Point, axis: number, t: number) {
  const a = (1 - t) * 0.43;
  for (let i = 0; i < 3; i++) {
    const angle = axis + (i - 1) * 0.63;
    const r = 0.11 + t * (0.29 + 0.05 * i);
    dust(b, around(b, p, angle, r), 0.12 + 0.14 * t, a, i + 6);
    chip(b, p, angle + 0.11, r + 0.12, 0.117 * (i + 1), t, 0.048, a, 0xedb477);
  }
}

export function finishBurst(b: Brush, p: Point, ground: Point, age: number, floor: Point) {
  const t = age / 0.55;
  if (t < 1) {
    const a = clamp((1 - t) * 2.2);
    b.poolLight(ground, 2.28, 0xf37018, 0.22 * a);
    b.glow(p, 1.65, ember, clamp(1 - 4 * t) * 0.52);
    for (let i = 0; i < 13; i++) {
      const axis = i * 2.4;
      const power = 0.63 + 0.36 * Math.sin(14 * i);
      const speed = 1.08 + 0.97 * power;
      const lift = 2.43 + 1.52 * Math.sin(8.3 * i);
      const path = (u: number) => {
        const r = 0.46 + power * 0.35 + speed * u * (2 - u);
        const q = around(b, p, axis, r, lift * u - 6.33 * u * u);
        q.y = Math.max(q.y, ground.y + 0.046);
        return q;
      };
      const q = path(t);
      const tail = path(t - 0.105 * power);
      const tint = i % 4 ? 0xff8418 : 0xff4321;
      if (q.y <= ground.y + 0.046) b.poolLight(q, 0.45, tint, a * 0.58);
      b.glow(q, 0.29, tint, 0.93 * a);
      b.stroke(q, tail, 0.074, tint, a, 0);
      b.stroke(q, tail, 0.038, white, a, 0);
      b.disc(q, 0.042, white, a);
      if (i % 3 === 2) {
        const twinkle = 1 - Math.abs(Math.sin(17 * t + i));
        b.spark(q, 1.57, 0.36 * twinkle, 0.063, white, a);
        b.spark(q, -1.57, 0.36 * twinkle, 0.063, white, a);
      }
    }
  }
  const landing = (age - 16 / 30) / 0.285;
  if (landing >= 0 && landing < 1) {
    scatter(b, floor, 1.42, landing, 0.68, 0xd68b54, 0.27);
  }
}
