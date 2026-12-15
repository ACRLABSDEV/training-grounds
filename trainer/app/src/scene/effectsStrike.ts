import * as T from "three";
import type { HitOutcome } from "../../../contracts/engine";
import {
  Brush,
  clamp,
  ember,
  gold,
  ice,
  ink,
  type Point,
  rose,
  white,
} from "./effectsBrush";

const sides = [-1, 1];
const motes = Array.from({ length: 32 }, (_, i) => ({
  size: (0.41 + i * 0.618) % 1,
  life: 0.48 + 0.52 * ((0.97 + i * 0.343) % 1),
  speed: 0.55 + 0.62 * ((0.76 + i * 0.271) % 1),
  heat: (0.9 + i * 0.416) % 1,
}));

function focusScale(b: Brush, p: Point) {
  return 0.7 + 0.3 * clamp(b.glowScale(p) * 1.8);
}

export const accents: Record<string, number> = {
  whirlwind: 0x29d3ff,
  whirlwind_oh: 0x37ecff,
  whirlwind_mh: 0x29d3ff,
  bloodthirst: 0xff3583,
  heroic_strike: 0xffb324,
  execute: 0xff5208,
  windfury: 0x55ffc1,
  extra_attack: 0xffdb54,
  item_proc: 0xb1a5ff,
  mocking_blow: 0xd780ff,
  spearing_strike: 0x98efff,
  rend: rose,
  sunder_armor: 0xffd794,
  overpower: 0x67aeff,
  deep_wounds: rose,
  cleave: ember,
};

export function scar(b: Brush, p: Point, id: string, outcome: HitOutcome, off: boolean, t: number, seed: number) {
  const blood = id === "bloodthirst" || id === "rend" || outcome === "tick";
  const s = off ? -1 : 1;
  const size = focusScale(b, p) *
    (outcome === "crit" ? 1.23 : outcome === "tick" ? 0.57 : outcome === "glance" ? 0.76 : 1);
  const a = (1 - t ** 3) ** 2;
  const edge = accents[id] ?? (off ? 0xffda74 : 0xff9e27);
  const at = (x: number, y: number) => b.at(p, x * s * size, y * size);
  const angle = 1.57 - s * (0.49 + 0.29 * motes[seed].heat);
  b.cloud(p, 0.35 * size, a * 0.58, seed, blood ? 0x61001a : 0x3a1316);
  b.nick(p, angle, size, edge, a);
  if (blood || outcome === "crit")
    b.nick(at(-0.164, 0.048), angle + 0.16 * s, size * 0.45, edge, a * 0.8);
  if (t > 0.8) return;
  const reach = t * (2 - t);
  const spray = blood ? 1.29 : 0.63;
  b.spray(p, 1.57 - s * (0.61 + t * 0.36), size * spray * (0.61 + reach),
    size * spray * (0.38 + reach * 0.46), blood ? 0xe71048 : edge, a * (blood ? 1 : 0.52), t);
  const count = blood ? 13 : outcome === "crit" ? 10 : 7;
  for (let i = 0; i < count; i++) {
    const { size: width, speed, life, heat } = motes[(i + seed) % motes.length];
    const age = t / (life * 0.8);
    if (age >= 1) continue;
    const angle = -0.37 + (i * 1.74 + heat * 0.38) % 3.81;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const d = (0.11 + reach) * speed * (blood ? 1.34 : 0.81);
    const q = at(x * d, y * d - t * t * 1.24);
    const direction = Math.atan2(y * speed * (1 - t) - t * 1.24, s * x * speed * (1 - t));
    const alpha = (1 - age * age) * (0.69 + 0.31 * heat);
    const r = (0.025 + width * 0.049) * size * (1 - 0.32 * age);
    if (blood)
      b.drop(q, direction, r * (1.63 + heat * 1.42), r * 1.23, heat > 0.52 ? 0xff1746 : 0xb30534, alpha, heat);
    else
      b.spark(q, direction, r * (1.21 + heat), r * 0.88, edge, alpha, heat);
  }
}

export function impact(
  b: Brush,
  p: Point,
  id: string,
  outcome: HitOutcome,
  off: boolean,
  t: number,
  seed: number,
  strength = 0,
) {
  const a = 1 - t * t;
  if (outcome === "tick") {
    const drip = b.at(p, -0.32, 0.3 - t * t * 0.43);
    const tint = accents[id] ?? rose;
    b.glow(drip, 0.204, tint, a);
    b.drop(drip, -1.57, 0.13 + 0.07 * t, 0.102, tint, a, motes[seed].size);
    return;
  }
  const glance = outcome === "glance";
  const crit = outcome === "crit";
  const minor = /^(rend|sunder_armor|windfury|extra_attack|item_proc|splash)$/.test(id);
  const scale = focusScale(b, p) * (crit ? 1.21 + 0.35 * strength : 1) * (minor || glance ? 0.67 : 1);
  const edge = accents[id] ?? (off ? 0xffce69 : 0xffa01b);
  const travel = t * (2 - t);
  const count = minor || glance ? 3 : crit ? 10 : 5;
  for (let i = 0; i < count; i++) {
    const { life, heat, speed, size } = motes[(seed + i * 7) % motes.length];
    const age = t / life;
    if (age >= 1) continue;
    const base = glance ? 0.17 + i * 0.24 : -0.32 + ((i * 2.41 + heat * 0.63) % 3.84);
    const angle = off ? Math.PI - base : base;
    const q = b.polar(p, angle, (0.11 + travel * 0.84) * speed * scale);
    q.y -= t * t * 0.31;
    const length = (0.11 + 0.43 * heat) * scale * (1 - age * 0.74) * (crit ? 1.18 : 0.81);
    const width = scale * (0.028 + size * 0.042) * (1 - age * 0.41);
    b.spark(q, angle - Math.cos(angle) * t * 0.8, length, width, edge,
      (0.72 + heat * 0.28) * (1 - age * age), 0.17 + heat * heat * 0.83);
  }
  b.flash(p, off ? 1.26 : 1.83, scale * (crit ? 0.76 : 0.62) * (1 - 0.33 * t), edge, a);
}

export function cut(b: Brush, p: Point, id: string, t: number, seed: number) {
  const a = (1 - t) * (1 + 0.76 * t);
  const travel = t * (2 - t);
  const size = focusScale(b, p);
  const at = (x: number, y: number) => b.at(p, x * size, y * size);
  const tint = accents[id];
  switch (id) {
    case "whirlwind":
    case "whirlwind_mh":
    case "whirlwind_oh": {
      const s = id === "whirlwind_oh" ? -1 : 1;
      const y = 0.14 + s * (0.19 - travel * 0.2);
      const length = 1.37 + travel * 0.22;
      b.arc(at(-s * (0.69 - t * 0.59), -0.08), at(s * (length + 0.64), y - 0.32),
        at(s * (length - 0.29), y + 0.5), size * (0.16 - 0.064 * t), tint, a);
      b.arc(at(s * 0.06, 0.11), at(s * (length + 0.25), y + 0.02),
        at(s * (length - 0.46), y + 0.41), size * 0.046, 0xcffcff, 0.71 * a);
      break;
    }
    case "bloodthirst": {
      const x = -1.44 - 0.31 * travel;
      const fang = at(x + 0.04, -0.83 - travel * 0.23);
      const crest = at(x - 0.22, 0.73);
      const tip = at(0.29 - t * 0.39, 0.03);
      b.arc(fang, at(x - 0.87, 1.36), tip, size * (0.39 - 0.17 * t), 0x650d42, a);
      b.arc(fang, at(x - 0.81, 1.31), tip, size * (0.3 - 0.112 * t), tint, a);
      b.arc(fang, at(x - 0.72, 1.22), at(0.17, 0), size * (0.106 - 0.041 * t), 0xffcfac, a);
      b.arc(at(x + 0.46, -0.38 - travel * 0.23), crest, at(-0.19, 0.16), size * (0.164 - 0.064 * t), tint, a);
      for (let i = 0; i < 9; i++) {
        const { life, heat, speed, size: width } = motes[(seed + 5 * i) % motes.length];
        const age = t / life;
        if (age >= 1) continue;
        const dx = Math.sin(i * 13.9) * 0.43;
        const drop = at(x + dx - speed * 0.83 * travel,
          0.57 + 0.29 * Math.cos(2.39 * i) + (0.31 + dx) * travel - t * t * 0.86);
        const angle = Math.atan2((0.31 + dx) * (1 - t) - t * 0.86, -(speed * 0.83 + 0.31) * (1 - t));
        const r = size * (0.027 + 0.049 * width) * (1 - age * 0.4);
        b.drop(drop, angle, r * (1.5 + heat), r * 1.21, heat > 0.56 ? 0xff1e46 : 0xa40429,
          (0.84 + 0.16 * heat) * (1 - age * age), heat);
      }
      break;
    }
    case "execute": {
      const y = -0.41 - 0.48 * travel;
      b.arc(at(0.07, 1.29 - 0.32 * t), at(-0.09, 0.31), at(0, y),
        0.258 - 0.075 * t, tint, a);
      for (const s of sides) {
        b.arc(at(s * (0.45 + 0.22 * travel), 0.89 - 0.37 * travel), at(s * 0.07, 0.43),
          at(s * 0.06, y), 0.106, 0xff8221, a);
        for (let i = 0; i < 3; i++) {
          const q = at(s * (0.15 + travel * (0.29 + 0.17 * i)), 0.28 - t * (0.54 + i * 0.18));
          b.spark(q, -1.57 + s * (0.12 + i * 0.17), 0.28 - 0.17 * t, 0.049, gold, a);
        }
      }
      break;
    }
    case "heroic_strike": {
      const tip = at(0.71 + 0.46 * travel, 0.74 + 0.37 * travel);
      b.arc(at(-0.91 + 0.48 * t, -0.55), at(0.2, -0.09), tip,
        0.194 - t * 0.046, tint, a);
      b.arc(at(-0.54, -0.14), at(0.02, 0.14), at(0.61 + 0.31 * travel, 0.85 + 0.16 * travel),
        0.064, 0xffdf7f, a * 0.91);
      b.spark(b.at(tip, -0.21, -0.25), 0.89, 0.29, 0.05, white, a);
      break;
    }
    case "cleave":
      for (const s of sides) {
        const h = 0.22 + travel * 0.17;
        b.slash(at(-1.28, 0.28 + s * h), at(1.14 + travel * 0.33, s * h - 0.18), -0.13, 0.19, ember, a);
        b.slash(at(-1.22, 0.29 + s * h), at(1.14 + travel * 0.33, s * h - 0.18), -0.14, 0.093, gold, a);
      }
      break;
    case "slam":
      for (const s of sides) {
        const x = s * (0.22 + 0.21 * travel);
        b.slash(at(x, 1.04), at(x, -0.61 - 0.34 * travel), -s * 0.13, 0.2, gold, a);
        b.spark(at(x, -0.49 - 0.38 * travel), -1.57 + s * 1.45, 0.65, 0.18, ember, a);
      }
      break;
    case "mocking_blow":
      b.arc(at(-0.86, 0.46), at(0.43, 0.02), at(0.66 + travel * 0.35, -0.48),
        0.174, tint, a);
      b.arc(at(0.02, -0.78), at(0.88, -0.23), at(0.72 + 0.08 * t, 0.52),
        0.106, tint, a);
      break;
    case "spearing_strike":
      b.slash(at(-1.12 + 0.59 * travel, -0.06), at(0.96 + 0.51 * travel, 0.14),
        0, 0.13, tint, a);
      for (const s of sides)
        b.spark(at(0.37 + 0.29 * travel, 0.19 * s), 0.09 - 0.23 * s, 0.64, 0.073, tint, a);
      break;
    case "pummel":
      for (let i = -1; i <= 1; i++) {
        const height = 0.29 * i + t * 0.16;
        const x = 0.39 + 0.44 * travel - i * i * 0.11;
        b.slash(at(x + 0.63, height - 0.21), at(x - 0.37, height), 0.035, 0.13, rose, a);
        b.spark(at(x, height), 2.93, 0.47, 0.15, ember, a);
      }
      break;
    case "shield_bash":
      for (const s of sides) {
        const low = at(0, -0.79 - 0.17 * travel);
        const side = at(s * (0.62 + 0.29 * travel), 0.47);
        b.slash(side, low, -s * 0.31, 0.22, 0x2964dc, a);
        b.slash(side, low, -s * 0.33, 0.11, ice, a);
        b.stroke(side, at(0, 0.58), 0.14, ice, a, 0.03);
      }
      break;
    case "thunder_clap":
      for (const s of sides) {
        const x = s * (0.69 + 0.31 * travel);
        const high = at(x, 0.83);
        const joint = at(x * 0.5, 0.02 + t * 0.12);
        const elbow = at(x, 0.18 + t * 0.07);
        const tip = at(x * 0.61, -0.89 - 0.46 * travel);
        for (const width of [0.17, 0.061]) {
          const color = width > 0.1 ? 0x7683ff : white;
          b.stroke(high, joint, width * 0.17, color, a, width);
          b.stroke(joint, elbow, width, color, a);
          b.stroke(elbow, tip, width, color, a, 0);
        }
        b.spark(tip, -1.57 + s * 0.72, 0.31, 0.086, ice, a);
      }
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
        const start = at(0.12 + i * 0.36 + t * 0.23, 1.04 + i * 0.04);
        const end = at(1.23 + i * 0.37 + 0.34 * travel, -0.49 - 0.34 * travel + 0.19 * i);
        const claw = b.at(end, -0.15, 0.23);
        b.slash(start, end, 0.159, 0.244, 0x4b051d, a);
        b.slash(start, end, 0.158, 0.17, rose, a);
        b.slash(start, claw, 0.116, 0.085, 0xffb799, a);
        b.drop(end, -0.97, 0.19 - t * 0.1, 0.106, 0xed1846, a, (i + 1) / 3);
        b.spark(b.at(end, -0.12, 0.11), -0.86, 0.35, 0.069, rose, a);
      }
      break;
    case "sunder_armor":
      for (const s of sides) {
        const near = 0.23 + 1.03 * travel;
        const piece = (x: number, y: number) =>
          at(s * (near + x + 0.52 * travel * y), 0.46 + y + t * 0.78 - t * t * 1.42 - travel * x * 0.55);
        const top = piece(0.07 * s, 0.65);
        const corner = piece(0.62, 0.45);
        const rim = piece(0.55, -0.19);
        const bottom = piece(-0.11 * s, -0.66);
        const notch = piece(-0.13 * s, 0.08);
        const crack = piece(0.13 * s, 0.01);
        b.quad(top, corner, rim, notch, 0x203356, a);
        b.quad(notch, rim, bottom, crack, 0x14213b, a);
        b.triangle(top, corner, notch, 0x84bddf, a);
        b.triangle(bottom, rim, corner, 0x56719b, a);
        b.triangle(piece(0.17, 0.33), piece(0.44, 0.27), piece(0.33, -0.12), 0xcde5ff, a);
        for (const [start, end] of [[top, corner], [corner, rim], [rim, bottom]]) {
          b.stroke(start, end, 0.106, ink, a);
          b.stroke(start, end, 0.07, 0xffc666, a);
        }
        for (const [start, end] of [[top, notch], [notch, crack], [crack, bottom]]) {
          b.stroke(start, end, 0.136, 0xff9621, a);
          b.stroke(start, end, 0.074, white, a);
        }
        for (let i = 0; i < 3; i++) {
          const shard = piece(0.74 + 0.18 * i + 0.32 * travel, 0.41 - i * 0.29 + 0.51 * travel);
          b.spark(shard, 1.57 - s * 0.96, 0.21, 0.097, 0xb9e3ff, a);
          b.spark(shard, 1.57 - s * (0.39 + 0.43 * i), 0.46 * (1 - t), 0.072, gold, a);
        }
      }
      break;
    case "windfury":
      b.arc(at(0.07, 0.04), at(0.81 + t * 0.28, 0.31), at(0.5 + t * 0.25, 0.52 + travel * 0.24),
        0.1, tint, a);
      break;
  }
}

export function wound(b: Brush, p: Point) {
  for (let i = -1; i <= 1; i++) {
    const base = b.at(p, -0.16 + i * 0.093, 0.055);
    b.stroke(b.at(base, -0.18, 0.26), base, 0.006, ink, 0.8, 0.055);
    b.stroke(b.at(base, -0.145, 0.22), base, 0.009, rose, 0.7, 0.026);
  }
}

const barrelCuts = `
  uniform float sunderStacks;
  varying vec3 padPosition;
  void gouge(inout vec3 light, vec3 surfaceNormal) {
    vec3 p = padPosition;
    float aa = clamp(.55 * fwidth(p.x), .001, .012);
    if (sunderStacks < 1. || p.x < .747 || p.x > 1.176 || p.z < .23 || abs(p.y - 2.073) > .3) return;
    float arc = .39 * atan(p.y - 2.073, p.z + .015);
    float fray = .0014 * sin(173. * arc + 81. * p.x) + .0011 * sin(491. * arc - 53. * p.x);
    float depth = 0.;
    float ridge = 0.;
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      if (n >= sunderStacks) break;
      float v = (arc - .027 * n + .024) / (.16 + .034 * sin(4.1 * n));
      float u = p.x - .818 - .072 * n - (.062 - .006 * n) * v - .018 * v * v + fray;
      float taper = max(0., 1. - v * v);
      float width = .013 * taper;
      depth = max(depth, (1. - smoothstep(width - aa, width + aa, abs(u))) * min(1., 4. * taper));
      float lip = abs(u - width - .005);
      ridge = max(ridge, taper * (1. - smoothstep(.001, .012 + aa, lip)));
    }
    float sun = clamp(.67 + .7 * dot(surfaceNormal, viewMatrix[1].xyz), .29, 1.);
    vec3 leather = vec3(.31, .112, .036) + light * vec3(1.73, 1.31, .81);
    light *= 1. - .87 * depth;
    light += ridge * sun * leather;
  }
`;

export function sunderGrooves(root: T.Group) {
  const stacks = { value: 0 };
  const surfaces = new Set<T.MeshStandardMaterial>();
  root.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh)) return;
    for (const mat of [mesh.material].flat()) {
      if (!(mat instanceof T.MeshStandardMaterial) || surfaces.has(mat)) continue;
      surfaces.add(mat);
      const prepare = mat.onBeforeCompile;
      const key = mat.customProgramCacheKey() + "/sunder";
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = function (shader, renderer) {
        prepare.call(this, shader, renderer);
        shader.uniforms.sunderStacks = stacks;
        shader.vertexShader = "varying vec3 padPosition;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", `
            #include <begin_vertex>
            padPosition = position;
          `);
        shader.fragmentShader = barrelCuts + shader.fragmentShader.replace("#include <opaque_fragment>", `
          gouge(outgoingLight, normal);
          #include <opaque_fragment>
        `);
      };
    }
  });
  return stacks;
}

export function glint(b: Brush, p: Point, t: number) {
  const a = 1 - t * t;
  for (const s of sides) {
    const q = b.at(p, s * 0.18 * t, 0.14 * t);
    b.spark(q, 1.57 + s * 0.68, 0.32 * (1 - t), 0.068, gold, a);
  }
}

export function blast(b: Brush, p: Point, t: number) {
  const a = (1 - t) * (1 + 0.86 * t);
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
