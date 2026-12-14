import { Brush, type Point, clamp, tau, ember, gold, ice, ink, rose, white } from "./effectsBrush";

const sides = [-1, 1];

function around(b: Brush, p: Point, angle: number, r: number, y = 0) {
  return b.point().set(p.x + r * Math.sin(angle), p.y + y, p.z + r * Math.cos(angle));
}

function dust(b: Brush, p: Point, size: number, a: number, seed: number) {
  const q = b.point().copy(p);
  q.y += size * 0.37;
  b.poolLight(p, size * 1.46, 0x421e13, a * 0.81);
  b.cloud(q, size * 1.41, a * 0.92, seed);
  b.cloud(b.at(q, size * 0.42, size * 0.24), size * 0.89, a * 0.62, seed + 3);
}

function chip(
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

export function concussion(b: Brush, p: Point, t: number, off: boolean, strength: number) {
  const a = clamp((1 - t) * 1.74);
  const spread = t * (2 - t);
  const r = 2.46 + strength * 1.14;
  const tint = off ? ice : 0xff9621;
  const angle = off ? -1.28 : 1.21;
  b.poolLight(
    p,
    r * 1.23,
    off ? 0x208aa8 : 0xf95a0c,
    a * (0.57 + 0.23 * strength) * (1 - 0.6 * spread),
  );
  for (const s of sides) {
    const axis = angle + (s > 0 ? 0 : Math.PI);
    const edge = r * (0.47 + 0.53 * spread) * (s === 1 ? 1 : 0.84);
    b.ring(p, edge + 0.37, 0.35, ink, a * 0.44, axis - 1.34, 2.68);
    b.ring(p, edge, 0.27, tint, a * 0.43, axis - 1.31, 2.62);
    b.ring(p, edge, 0.067, off ? 0xd3faff : 0xffdfb1, a * 0.94, axis - 1.24, 2.48);
    b.ring(p, edge + 0.17, 0.05, tint, a, axis - 0.68, 1.36);
  }
  scatter(b, p, r, t, 0.63 + strength * 0.35, tint, angle);
}

export function rupture(b: Brush, p: Point, t: number) {
  const a = clamp((1 - t) * 2);
  const reach = 1 - (1 - t) ** 4;
  b.poolLight(p, 3.75, 0xfc290e, a * 0.48, 2.58);
  for (const s of sides) {
    const angle = s === 1 ? 1.47 : -1.9;
    for (let i = -1; i <= 1; i++) {
      const axis = angle + i * 0.67;
      const r = (i === 0 ? 3.86 : 2.88 + 0.36 * s * i) * (0.6 + 0.4 * reach);
      const start = around(b, p, axis, 0.63);
      const joint = around(b, p, axis + 0.14 - i * 0.13, r * (0.5 + i * 0.054));
      const elbow = around(b, p, axis - 0.04, r * 0.62);
      const tip = around(b, p, axis + 0.11 + i * 0.18, r);
      b.poolLight(elbow, 0.93, ember, a * 0.65);
      for (let layer = 0; layer < 3; layer++) {
        const w = [0.23, 0.146, 0.055][layer];
        const color = [ink, ember, 0xffce8e][layer];
        b.stroke(start, joint, w * 1.35, color, a, w);
        b.stroke(joint, elbow, w, color, a, w * 0.83);
        b.stroke(elbow, tip, w * 0.86, color, a, 0);
      }
      const q = b.point().copy(elbow);
      q.y += 0.04;
      b.spark(q, 1.57 - s * 0.61, 0.38 * (1 - t), 0.084, ember, a);
      dust(b, tip, 0.34 + 0.36 * reach, a * 0.91, i + 2);
      chip(b, p, axis, r * (0.68 + 0.42 * t), i === 0 ? 0.83 : 0.46, t, 0.12, a, gold);
    }
  }
}

export function churn(
  b: Brush,
  feet: Point,
  angle: number,
  radius: number,
  alpha: number,
  t: number,
) {
  const r = radius - 0.17 * (1 - t);
  b.poolLight(feet, r * 1.51, 0x351a14, 0.76 * alpha);
  for (let i = 0; i < 2; i++) {
    const start = angle + i * Math.PI;
    const tint = i ? ice : gold;
    b.ring(feet, r, 0.48, 0x442315, alpha * 0.68, start - 2.86, 2.93);
    b.ring(feet, r, 0.097, 0xffb78e, alpha * 0.59, start - 2.6, 3.05);
    b.ring(feet, r + 0.18, 0.058, tint, alpha * 0.89, start - 2.71, 2.75, 0.078);
    for (let j = 0; j < 8; j++) {
      const lag = (j + 0.28 * Math.sin(j * 9 + i * 4)) / 8;
      const axis = start - 2.86 * lag;
      const edge = r - 0.13 + lag * 0.4 + 0.22 * Math.sin(7.6 * j + 2 * i);
      const q = around(b, feet, axis, edge);
      dust(b, q, 0.33 + lag * 0.42, alpha * (1 - lag * lag) * 0.83, i * 8 + j);
      chip(
        b,
        feet,
        axis + 0.13,
        edge - 0.1 + 0.42 * Math.sin(j * 4.7),
        0.48 + 0.28 * Math.cos(22.7 * j),
        lag,
        0.046 + 0.022 * Math.cos(3.7 * j + 2 * i),
        alpha,
        0xca8e59,
      );
    }
  }
}

export function footfall(b: Brush, p: Point, t: number) {
  const a = clamp((1 - t) * 1.85);
  const reach = t * (2 - t);
  for (const s of sides) {
    const start = s * 0.61;
    b.ring(p, 0.59 + 1.21 * reach, 0.146, 0xffdda7, a * 0.94, start - 1.1, 2.2);
    for (let i = 0; i < 5; i++) {
      const axis = s * (0.35 + i * 0.45);
      const r = (0.48 + 0.91 * reach) * (0.91 + 0.21 * Math.cos(17 * i));
      dust(b, around(b, p, axis, r), 0.26 + 0.41 * reach, a, i);
      chip(b, p, axis + 0.11, r + t * 0.63, 0.22 + 0.12 * Math.sin(i * 5), t, 0.075, a, 0xe4b380);
    }
  }
}

export function pivot(b: Brush, p: Point, axis: number, t: number) {
  const a = (1 - t * t) * 0.86;
  b.ring(p, 0.21 + 0.54 * t, 0.105, 0x512c17, a, axis - 0.96, 1.97);
  for (let i = 0; i < 3; i++) {
    const angle = axis + (i - 1) * 0.63;
    const r = 0.16 + t * (0.59 + 0.07 * i);
    dust(b, around(b, p, angle, r), 0.18 + 0.24 * t, a, i + 6);
    chip(b, p, angle + 0.11, r + 0.12, 0.117 * (i + 1), t, 0.048, a, 0xedb477);
  }
}

export function closing(b: Brush, p: Point, t: number) {
  const a = clamp((1 - t) * 2.8);
  const r = 1.23 + 2.04 * (1 - t) ** 3;
  b.poolLight(p, r + 0.85, 0xff003a, a * 0.36);
  for (let i = 0; i < 4; i++) {
    const axis = (i * tau) / 4;
    b.ring(p, r, 0.16, rose, a, axis - 0.71, 1.42);
    b.ring(p, r, 0.058, 0xffcec0, a, axis - 0.56, 1.12);
    const tip = around(b, p, axis, r - 0.43);
    b.triangle(
      around(b, p, axis - 0.14, r + 0.23),
      around(b, p, axis + 0.14, r + 0.23),
      tip,
      rose,
      a,
    );
    b.triangle(
      around(b, p, axis - 0.068, r + 0.13),
      around(b, p, axis + 0.068, r + 0.13),
      tip,
      white,
      a,
    );
  }
}

export function finishBurst(b: Brush, p: Point, ground: Point, age: number) {
  const t = age / 0.74;
  if (t < 1) {
    const a = clamp((1 - t) * 2.2);
    const reach = t * (2 - t);
    b.poolLight(ground, 4.19, 0xf37018, 0.35 * a);
    b.glow(p, 1.65, ember, clamp(1 - 4 * t) * 0.52);
    for (let i = 0; i < 17; i++) {
      const axis = i * 2.4;
      const outward = Math.cos(axis);
      const power = 0.63 + 0.36 * Math.sin(14 * i);
      const x = outward * (1.42 + power * 0.36 + reach * (1.23 + power * 1.04));
      const y = power * 0.65 - 0.17 + (2.79 + 1.18 * Math.sin(8.3 * i)) * t - 5.94 * t * t;
      if (y < -1.38) continue;
      const q = b.at(p, x, y);
      const tint = i % 4 ? 0xff8418 : 0xff4321;
      const len = (0.5 + 0.46 * power) * (1 - reach * 0.89);
      b.glow(q, 0.33, tint, 0.93 * a);
      b.spark(
        q,
        Math.atan2(11.88 * t - 2.79 - 1.18 * Math.sin(8.3 * i), -outward * (1 - t) * 4),
        len,
        0.096,
        tint,
        a,
      );
      b.disc(q, 0.042, white, a);
      if (i % 3 === 2) {
        const twinkle = 1 - Math.abs(Math.sin(17 * t + i));
        b.spark(q, 1.57, 0.36 * twinkle, 0.063, white, a);
        b.spark(q, -1.57, 0.36 * twinkle, 0.063, white, a);
      }
    }
  }
  const landing = (age - 16 / 30) / 0.49;
  if (landing >= 0 && landing < 1) {
    const a = clamp((1 - landing) * 2);
    const reach = landing * (2 - landing);
    b.ring(ground, 1.58 + 2.12 * reach, 0.23, 0xffc981, 0.81 * a);
    b.ring(ground, 1.61 + 2.12 * reach, 0.066, 0xffebbd, 0.94 * a);
    scatter(b, ground, 3.94, landing, 1.48, 0xd68b54, 0.27);
  }
}
