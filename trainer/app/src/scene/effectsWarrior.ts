import * as T from "three";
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
import { around } from "./effectsGround";

const sides = [-1, 1];

export interface Body {
  feet: Point;
  chest: Point;
  head: Point;
  main: Point;
  off: Point;
  rightEdge?: Point;
  leftEdge?: Point;
}

const wishMark = `
  float brand(vec2 p, vec2 a, vec2 b, float endWidth) {
    vec2 axis = b - a;
    float t = clamp(dot(p - a, axis) / dot(axis, axis), 0., 1.);
    vec2 delta = p - a - t * axis;
    float width = mix(.017, endWidth, t);
    return dot(delta, delta) / (width * width);
  }
  void wishMark(inout vec3 light, vec3 position, float power) {
    if (power <= 0.) return;
    vec2 p = vec2(abs(position.x), position.y - 1.99);
    float back = smoothstep(.04, .18, -position.z) * (1. - smoothstep(.21, .25, p.x));
    if (back <= 0. || abs(p.y) > .46) return;
    float brow = brand(p, vec2(.04, .008), vec2(.23, .163), .006);
    float cheek = brand(p, vec2(.16, .01), vec2(.12, -.082), .014);
    float fang = brand(p, vec2(.12, -.082), vec2(.079, -.255), .003);
    float tooth = brand(p, vec2(.042, -.069), vec2(.029, -.176), .005);
    float d = min(min(brow, cheek), min(fang, tooth));
    float core = exp2(-1.54 * d);
    float halo = exp2(-.073 * d);
    light *= 1. - vec3(.08, .93, .92) * halo * back * power;
    light += back * power * (vec3(1.53, .005, .001) * halo + vec3(2.43, .48, .029) * core);
  }
`;

const weaponEdges = `
  void weaponEdges(inout vec3 light, vec3 p, float rim, float power, float spin) {
    if (power + spin <= 0. || p.z < .24) return;
    float head = smoothstep(.44, .63, p.z + .84 * max(0., p.x - .08));
    float radius = length(p.xy - vec2(.044, -.024));
    float thickness = abs(p.y + .072 * p.x);
    float band = abs(abs(p.z - .755) - .105);
    float ridge = smoothstep(.19, .235, radius) * (1. - smoothstep(.25, .31, radius))
      * smoothstep(.061, .095, thickness) * (1. - smoothstep(.002, .016, band));
    float blade = smoothstep(.246, .358, p.x) * (1. - smoothstep(.001, .017, thickness));
    float edge = head * max(max(blade, ridge), .78 * pow(rim, 4.));
    float ember = power * edge * (1. - min(1., spin));
    light *= 1. - vec3(.09, .48, .63) * min(1., ember);
    light += vec3(1.4, .084, .009) * ember;
    light += vec3(.11, 1.28, 2.11) * edge * spin;
  }
`;

export function impactLight(root: T.Group) {
  const source = new T.Vector3();
  const radiance = new T.Color(0);
  const glow = new T.Vector3();
  const materials = new Set<T.MeshStandardMaterial>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    for (const mat of [mesh.material].flat()) {
      if (!(mat instanceof T.MeshStandardMaterial) || materials.has(mat)) continue;
      materials.add(mat);
      const prepare = mat.onBeforeCompile;
      const skinned = mesh instanceof T.SkinnedMesh;
      const key = mat.customProgramCacheKey() + (skinned ? "/strike-skin" : "/strike-metal");
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = function (shader, renderer) {
        prepare.call(this, shader, renderer);
        shader.uniforms.strikeSource = { value: source };
        shader.uniforms.strikeRadiance = { value: radiance };
        shader.uniforms.combatGlow = { value: glow };
        shader.vertexShader = "varying vec3 wishPosition;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", `
            #include <begin_vertex>
            wishPosition = position;
          `);
        shader.fragmentShader = `
          uniform vec3 strikeSource, strikeRadiance;
          uniform vec3 combatGlow;
          varying vec3 wishPosition;
          ${skinned ? wishMark : weaponEdges}
        ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
          vec3 toStrike = (viewMatrix * vec4(strikeSource, 1.)).xyz + vViewPosition;
          float dist2 = dot(toStrike, toStrike);
          float facingStrike = max(0., dot(normal, toStrike) * inversesqrt(.02 + dist2));
          float edgeStrike = 1. - clamp(dot(nonPerturbedNormal, geometryViewDir), 0., 1.);
          float scatter = (1. - smoothstep(.09, 2.85, dist2)) / (1. + .87 * dist2);
          vec3 bounceStrike = .02 + .42 * edgeStrike * edgeStrike
            + (.16 + .83 * facingStrike) * (.085 + sqrt(diffuseColor.rgb));
          outgoingLight += strikeRadiance * bounceStrike * scatter;
          ${skinned ? "wishMark(outgoingLight, wishPosition, combatGlow.x);" :
            "weaponEdges(outgoingLight, wishPosition, edgeStrike, combatGlow.y, combatGlow.z);"}
          #include <opaque_fragment>
        `);
      };
    }
  });
  let peak = 0;
  return {
    clear() {
      peak = 0;
      radiance.setHex(0);
      glow.set(0, 0, 0);
    },
    deathWish(t: number) {
      glow.x = 1 - T.MathUtils.smoothstep(t, 0.32, 1);
      glow.y = glow.x * 0.51;
    },
    heat(power: number) {
      glow.y += power;
    },
    whirlwind(power: number) {
      glow.z = Math.max(glow.z, power);
    },
    flash(body: Body, color: number, power: number, off?: boolean) {
      if (power <= peak) return;
      peak = power;
      radiance.setHex(color).multiplyScalar(power);
      source.copy(body.chest);
      if (off !== undefined) source.lerp(off ? body.off : body.main, 0.43);
      source.y += 0.38;
    },
  };
}

export function selection(b: Brush, ground: Point, execute: boolean, time: number, facing?: number) {
  const light = execute ? 0xff4031 : 0xf05728;
  const pulse = (1 + Math.sin(time * 7)) / 2;
  b.ring(ground, 1.204, 0.116, 0x370a12, 0.75);
  b.ring(ground, 1.175, 0.059, light, 0.96);
  const front = Math.PI - (facing ?? 0);
  if (facing !== undefined) {
    b.ring(ground, 1.325, 0.145, ink, 0.74, front - Math.PI / 2, Math.PI);
    b.ring(ground, 1.29, 0.066, 0xffbc70, 0.92, front - Math.PI / 2, Math.PI);
    const mark = (angle: number, radius: number) => around(b, ground, front + angle, radius);
    for (const s of sides) {
      const a = s * Math.PI / 2;
      const rail = mark(a, 1.46);
      const flank = (width: number, lead: number) =>
        around(b, around(b, rail, a + front, width), front, lead);
      for (const k of sides) {
        b.triangle(flank(0, 1.22), flank(k * 0.23, 0.08), flank(0, 0.27), ink, 1);
        b.triangle(flank(0, 1.10), flank(k * 0.18, 0.12), flank(0, 0.33), 0xf5903a, 0.87);
        b.triangle(flank(0, 1.02), flank(k * 0.116, 0.23), flank(0, 0.35), 0xffebc4, 0.78);
      }
      b.quad(mark(a - 0.045, 1.02), mark(a + 0.045, 1.02), mark(a + 0.03, 1.29), mark(a - 0.03, 1.29), 0xffebc4, 0.78);
      b.triangle(mark(0, 1.97), mark(s * 0.38, 1.24), mark(0, 1.41), ink, 1);
      b.triangle(mark(0, 1.86), mark(s * 0.28, 1.29), mark(0, 1.49), 0xffb043, 1);
      b.triangle(mark(0, 1.77), mark(s * 0.23, 1.31), mark(0, 1.49), 0xffebc4, 0.78);
    }
  }
  if (!execute) return;
  for (let i = 0; i < 4; i++) {
    const a = front + ((i + 0.5) * tau) / 4;
    const mark = (offset: number, r: number) => around(b, ground, a + offset, r);
    const tip = mark(0, 0.86 + 0.11 * pulse);
    b.quad(mark(-0.15, 1.44), mark(0, 1.32), mark(0.15, 1.44), tip, rose, 1);
    b.quad(mark(-0.07, 1.35), mark(0, 1.29), mark(0.07, 1.35), tip, white, 0.9);
  }
}

export function threshold(b: Brush, ground: Point, t: number) {
  b.poolLight(ground, 1.79 - t * 0.48, rose, (1 - t) * 0.42);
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

const tints: Record<string, number> = {
  enrage: ember,
  battle_shout: 0xffdf79,
  berserker_rage: ember,
  bloodrage: rose,
  reckless_swings: 0xffbd43,
  recklessness: gold,
  racial: 0x58ffbc,
  potion: 0x55ffcf,
  death_wish: 0xff2b17,
  flurry: ice,
  shield_block: ice,
  shield_wall: 0x87a6ff,
};

export const bursts: Record<string, number> = {
  death_wish: 0xff2811,
  reckless_swings: 0xffbe32,
  berserker_rage: 0xff530d,
  racial: 0x41ff9a,
};

function powerUp(b: Brush, body: Body, id: string, t: number) {
  const a = (1 - t) * (1 + 0.84 * t);
  const reach = t * (2 - t);
  for (const s of sides) {
    const hand = s > 0 ? body.main : body.off;
    const q = b.surface(hand, 0.56);
    const at = (x: number, y: number) => b.at(q, s * x, y);
    b.glow(q, 0.68 - 0.21 * t, bursts[id], a);
    if (id === "reckless_swings") {
      for (const d of sides) {
        const base = at(-0.23 + 0.43 * reach, d * -0.59);
        const point = at(0.73 + 0.41 * reach, d * 0.67);
        const hilt = b.point().lerpVectors(base, point, 0.22);
        b.slash(base, point, -s * d * 0.09, 0.225 - t * 0.096, 0xff9309, a);
        b.slash(base, point, -s * d * 0.12, 0.092, 0xffe990, a);
        b.spark(hilt, 1.57 - d * s * 2.2, 0.38, 0.107, gold, a);
        b.spark(hilt, 1.57 + d * s * 0.94, 0.26, 0.074, gold, a);
      }
      b.disc(at(0.31 + reach * 0.41, 0.04), 0.17, white, a, 0);
    } else if (id === "berserker_rage") {
      for (let i = 0; i < 5; i++) {
        const x = i * 0.18 - 0.15;
        const lift = 0.73 + 0.54 * Math.sin(i * 2.4 + 0.1);
        const tip = at(x * 1.42 + 0.19 + t * 0.21, lift + reach * 0.46);
        const flick = at(x + 0.19 * Math.sin(i * 2.4 + t * 4), 0.24 + reach * 0.38);
        const start = at(x * 0.6, -0.27 + t * 0.58);
        b.arc(start, flick, tip, 0.189 - 0.084 * t, i % 2 ? 0xffb213 : 0xff3d0a, a);
        b.spark(b.at(tip, -0.05 * s, 0.044), 1.57 - 0.32 * s, 0.21, 0.064, ember, a);
      }
      b.glow(at(0.18, 0.12), 0.64, 0xff530a, a);
    } else if (id === "racial") {
      for (let i = 0; i < 2; i++) {
        const h = 0.44 * i + 0.41 * reach;
        const tip = at(0.68 + 0.38 * reach, h + 0.33);
        b.arc(at(-0.33, h - 0.46), at(1.23, h - 0.51), tip, 0.17 - t * 0.061, jade, a);
        b.arc(tip, at(0.16, h + 0.58), at(-0.23, h + 0.05), 0.082, 0x3bdfae, a * 0.74);
        b.spark(tip, 1.57 + s * 0.24, 0.31, 0.086, 0xcbff94, a);
      }
    }
    b.disc(q, 0.17, white, a, 0);
  }
}

function extinguish(b: Brush, focus: Point, s: number, t: number, tint: number) {
  const a = 4 * t * (1 - t);
  const p = b.surface(focus, 0.42);
  const radius = 0.49 * (1 - t) + 0.04;
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.57 + t * s * 1.81;
    const start = b.polar(p, angle, radius);
    const end = b.polar(p, angle + 1.21, radius);
    b.slash(start, end, 0.063, 0.124, tint, a);
    const q = b.at(p, s * (0.09 + 0.16 * i) * t,
      0.06 * i - (0.57 + 0.21 * Math.cos(i * 2.31)) * t * t);
    b.spark(q, -1.57 + s * 0.27, 0.29 * (1 - t), 0.081, tint, a);
  }
}

export function spent(b: Brush, point: Point, s: number, id: string, t: number) {
  const p = b.surface(point, 0.43);
  const tint = tints[id];
  for (let i = 0; i < 5; i++) {
    const angle = -1.57 + s * (0.7 * i - 0.68);
    const travel = (0.16 + t * (1.6 - t)) * (0.82 + 0.26 * Math.sin(i * 4.19));
    const q = b.polar(p, angle, travel);
    q.y -= t * t * 0.4;
    const age = t / (0.64 + 0.09 * ((3 * i) % 5));
    if (age < 1)
      b.spark(q, angle - t * s * 0.49, 0.26 - age * 0.18, 0.112 - age * 0.06, tint, 1 - age * age);
  }
}

export function buff(b: Brush, body: Body, id: string, time: number, left: number, count: number, flare: number) {
  const fade = clamp(left / 0.105);
  const pulse = 0.87 + 0.13 * Math.sin(time * 5);
  const tint = tints[id];
  if (!tint) return;
  for (const s of sides) {
    const hand = s > 0 ? body.main : body.off;
    const edge = (s > 0 ? body.rightEdge : body.leftEdge) ?? hand;
    const scale = 0.23 + b.glowScale(hand) * 0.94;
    const at = (u: number) => b.surface(b.point().lerpVectors(hand, edge, u), 0.26);
    const a = pulse * fade;
    if (left < 0.266 && (bursts[id] || id === "enrage" || id === "flurry")) {
      const u = id === "death_wish" || id === "flurry" ? 1 : 0.23;
      extinguish(b, b.point().lerpVectors(hand, edge, u), s, 1 - left / 0.266, tint);
    }
    switch (id) {
      case "death_wish": {
        for (let i = 0; i < 3; i++) {
          const u = (time * (2.36 + 0.39 * i) + 0.37 * i + s * 0.17 + 1) % 1;
          const p = b.at(at(0.83 + i * 0.13), s * (i - 1) * (0.13 + u * 0.09), 0.04 + u * (0.32 + 0.23 * flare));
          b.spark(p, 1.51 - s * (i - 1) * 0.27, scale * (0.13 + 0.18 * flare), scale * 0.058,
            i === 1 ? 0xff7a16 : tint, a * Math.sin(Math.PI * u), 0.64);
        }
        break;
      }
      case "flurry": {
        const p = at(1.11);
        b.flash(p, 1.33, scale * 0.164, ice, fade);
        b.spark(p, 1.33, scale * 0.22 * pulse, scale * 0.074, 0x65edff, fade);
        break;
      }
      case "racial": {
        const p = at(0.15);
        const speed = (time * 1.9 + 0.19 * s + 1) % 1;
        b.disc(p, 0.34 * scale, 0x00ff87, a * 0.51, 0);
        b.glow(p, 0.27 * scale, tint, a);
        b.disc(at(0.12 + speed * 0.56), 0.103 * scale, 0xd7ffb6, fade * Math.sin(Math.PI * speed), 0);
        break;
      }
      case "enrage": {
        const p = at(0);
        b.disc(p, scale * 0.4, 0xff3400, a * 0.64, 0);
        b.glow(p, scale * 0.285, 0xff690d, a);
        for (let i = 0; i < 2; i++) {
          const u = (time * 2.4 + i * 0.47) % 1;
          const q = b.at(p, scale * s * (0.043 + i * 0.11 + u * 0.06), u * scale * 0.37);
          b.spark(q, 1.57 - 0.26 * s, scale * 0.19, 0.074 * scale, 0xff8c2e, fade * (1 - u * u));
        }
        break;
      }
      case "reckless_swings": {
        const p = at(0.48);
        b.glow(p, scale * 0.25, 0xff960d, 0.77 * fade);
        for (let i = 0; i < Math.max(1, Math.min(4, count)); i++) {
          const q = at(0.35 + i * 0.161);
          b.disc(q, scale * 0.042, 0xff8f18, fade, 0);
          b.flash(q, s * 0.48, scale * 0.084, 0xffcf52, a);
        }
        break;
      }
      case "shield_block":
      case "shield_wall":
        if (s < 0 || id === "shield_wall") {
          const p = at(0);
          b.glow(p, scale * 0.36, tint, 0.72 * a);
          b.slash(b.at(p, 0, 0.22), b.at(p, 0, -0.22), -s * 0.16, 0.065, tint, a);
        }
        break;
      case "battle_shout":
        b.disc(at(0.25), 0.13 * scale, tint, (left < 10 ? 0.52 * pulse : 0.23) * fade, 0);
        break;
      case "bloodrage":
        b.disc(at(0.05), 0.24 * scale, 0xff0e32, 0.56 * a, 0);
        break;
      case "berserker_rage":
        b.glow(at(0.32), 0.28 * scale, tint, 0.73 * a);
        break;
      case "recklessness":
        b.stroke(at(0.28), at(1.08), scale * 0.084, 0xffda6c, a, 0.025);
        break;
      case "potion":
        b.glow(at(0), 0.18 * scale, tint, 0.56 * a);
        break;
    }
  }
}

export function cast(b: Brush, body: Body, id: string, t: number) {
  if (bursts[id]) return powerUp(b, body, id, t);
  const { chest, feet, head, main, off } = body;
  const a = (1 - t) * (1 + 0.66 * t);
  const reach = t * (2 - t);
  switch (id) {
    case "shield_block":
    case "shield_wall": {
      const p = id === "shield_wall" ? chest : off;
      for (const s of sides) {
        const d = (0.42 + reach * 0.72) * (id === "shield_wall" ? 1.27 : 0.76);
        const edge = b.at(p, s * d, 0.39);
        const low = b.at(p, 0, -d);
        b.slash(edge, low, -s * 0.41, 0.159, tints[id], a);
        b.stroke(edge, b.at(p, 0, 0.64), 0.117, tints[id], a, 0);
      }
      break;
    }
    case "heal":
      for (const hand of [main, off]) {
        const p = b.surface(hand, 0.18);
        b.glow(p, 0.23 + 0.09 * reach, jade, a * 0.88);
        b.disc(b.at(p, 0, 0.19 * reach), 0.07, 0xe0ffbf, a, 0);
      }
      break;
    case "hurt":
      for (const s of sides) {
        const q = b.at(chest, s * (0.48 + reach * 0.11), 0, 0.44);
        b.glow(q, 0.39, rose, 0.76 * a);
        b.spark(q, -1.57 + s * 0.44, 0.29 - 0.1 * t, 0.067, rose, a);
      }
      break;
    case "piercing_howl":
    case "challenging_shout":
    case "intimidating_shout":
      waves(b, head, 0.91 + 0.89 * reach, a, id === "piercing_howl" ? ice : rose);
      break;
    case "battle_shout":
    case "demoralizing_shout":
    case "shout":
      waves(b, head, 0.96 + 0.9 * reach, a, id === "demoralizing_shout" ? violet : gold);
      break;
    case "bloodrage":
    case "recklessness":
      for (const s of sides) {
        const hand = s > 0 ? main : off;
        const p = b.surface(hand, 0.2);
        b.glow(p, 0.29 + 0.17 * reach, tints[id], a);
        b.disc(p, 0.12, white, a * 0.76, 0);
      }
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
      for (let i = 0; i < 4; i++) {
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
    return q;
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
