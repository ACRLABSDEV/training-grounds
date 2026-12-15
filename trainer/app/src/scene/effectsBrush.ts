import * as T from "three";

export type Point = T.Vector3;
export const tau = Math.PI * 2;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const ink = 0x290f20;
export const white = 0xfffce2;
export const gold = 0xffac2c;
export const ice = 0x51dfff;
export const ember = 0xff5021;
export const rose = 0xf61d50;
export const jade = 0x35ffb4;
export const violet = 0xb473ff;

const capacity = 32766;
const channel = new T.Color();
const linear = Float32Array.from({ length: 256 }, (_, i) => channel.setHex(i).b);

export class Brush {
  private positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  private rgba = new T.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    T.DynamicDrawUsage,
  );
  private falloff = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  private vertices = 0;
  private cursor = 0;
  private pool = Array.from({ length: 2048 }, () => new T.Vector3());
  private right = new T.Vector3();
  private up = new T.Vector3();
  private front = new T.Vector3();
  private eye = new T.Vector3();
  private slope = 1;
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;

  constructor(scene: T.Scene) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("tint", this.rgba);
    geometry.setAttribute("falloff", this.falloff);
    const material = new T.ShaderMaterial({
      vertexShader: `
        attribute vec4 tint;
        attribute vec3 falloff;
        varying vec4 vTint;
        varying vec3 vFalloff;
        void main() {
          vTint = tint;
          vFalloff = falloff;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec4 vTint;
        varying vec3 vFalloff;
        float grain(vec2 uv) {
          vec3 q = fract(uv.xyx * vec3(0.1017, 0.1081, 0.0963));
          q += dot(q, q.yzx + 31.7);
          return fract((q.y + q.z) * q.x);
        }
        float noise2d(vec2 p) {
          vec2 base = floor(p);
          vec2 f = smoothstep(vec2(0.0), vec2(1.0), fract(p));
          return mix(mix(grain(base), grain(base + vec2(1,0)), f.x),
                     mix(grain(base + vec2(0,1)), grain(base + vec2(1,1)), f.x), f.y);
        }
        float droplets(vec2 p) {
          float seed = grain(floor(p));
          vec2 f = fract(p) - .5 - .53 * (fract(seed * vec2(13.3, 29.7)) - .5);
          float r = dot(f, f);
          return smoothstep(.27, .76, seed) * exp2(-(49. - 31. * seed) * r) *
            (1. - smoothstep(.31, .5, max(abs(f.x), abs(f.y))));
        }
        void main() {
          gl_FragColor = vTint;
          if (vFalloff.z > 1.5) {
            vec2 uv = vFalloff.xy;
            vec2 p = uv * 3.8 + vFalloff.z;
            float cloud = noise2d(p) * .61 + noise2d(p * 2.3) * .25 + noise2d(p * 5.2) * .14;
            float fringe = smoothstep(.0, .72, .62 + cloud * .55 - length(uv));
            gl_FragColor.rgb *= .4 + .74 * cloud + .29 * uv.y;
            gl_FragColor.a *= fringe * (.24 + cloud);
          } else if (vFalloff.z >= 0.0) {
            float r = length(vFalloff.xy);
            gl_FragColor.a = mix(vTint.a, vFalloff.z, min(1.0, r)) *
              (1.0 - smoothstep(0.89, 1.0, r));
          } else if (vFalloff.z < -10.5) {
            vec2 q = vFalloff.xy * vFalloff.xy;
            float r = q.x + q.y;
            float light = exp2(-43. * r);
            float glow = exp2(-7.6 * r);
            float streak = max(exp2(-3.5 * q.x - 1230. * q.y), .67 * exp2(-1070. * q.x - 11. * q.y));
            gl_FragColor.rgb = mix(vTint.rgb, vec3(1., .995, .94), max(light, .91 * streak));
            gl_FragColor.a *= (1. - (1. - light) * (1. - .61 * glow) * (1. - .94 * streak))
              * (1. - smoothstep(.68, 1., r));
          } else if (vFalloff.z < -9.5) {
            vec2 uv = vFalloff.xy;
            float g = noise2d(uv * vec2(7., 24.));
            float x = uv.x + (g - .5) * .078 - uv.y * uv.y * .21;
            float d = x / (1. - .87 * abs(uv.y));
            float lip = smoothstep(.01, .13, d) * (1. - smoothstep(.25, .45, d));
            float core = exp2(-140. * (d - .19) * (d - .19));
            vec3 tint = mix(vTint.rgb, vec3(1., .8, .42), .57 * core * (.57 + .43 * g));
            gl_FragColor.rgb = mix(vec3(.028, .002, .004), tint, lip * (.78 + .22 * g));
            float split = 1. - smoothstep(.31, .48, abs(d));
            gl_FragColor.a *= (1. - smoothstep(.61, 1., abs(uv.y))) * split;
          } else if (vFalloff.z < -8.5) {
            vec2 uv = vFalloff.xy;
            float seed = -vFalloff.z - 9.;
            float g = noise2d(uv * vec2(2.6, 4.2) + seed * 33.);
            float x = (uv.x + (g - .5) * .27) / (.78 + .39 * uv.y);
            float y = uv.y - .18;
            float mass = x * x + y * y * (.32 + .58 * seed);
            float gleam = exp2(-41. * (x + .22) * (x + .22) - 17. * y * y);
            gl_FragColor.rgb = mix(vTint.rgb * (.22 + .86 * g), vec3(1., .18, .22), gleam * g);
            gl_FragColor.a *= (1. - smoothstep(.064, .36, mass)) *
              (1. - smoothstep(.64, 1., abs(uv.y))) * (.79 + .21 * g);
          } else if (vFalloff.z < -7.5) {
            vec2 uv = vFalloff.xy;
            float heat = (-vFalloff.z - 8.) * 2.5;
            float x = uv.x / (.72 + .34 * uv.y);
            float y = uv.y - .38;
            float thread = exp2(-35. * x * x - 1.6 * y * y);
            float tip = exp2(-13. * x * x - 16. * y * y);
            float corona = exp2(-5.5 * x * x - 1.9 * uv.y * uv.y);
            gl_FragColor.rgb = mix(vTint.rgb, vec3(1., .99, .88), heat * max(thread, tip));
            gl_FragColor.a *= min(1., .54 * thread + .36 * tip + .51 * corona)
              * (1. - smoothstep(.62, 1., abs(uv.y))) * (1. - smoothstep(.75, 1., abs(uv.x)));
          } else if (vFalloff.z < -5.5) {
            float t = -vFalloff.z - 6.;
            vec2 uv = vFalloff.xy;
            float along = uv.y * .5 + .5;
            float edge = abs(uv.x) / (.23 + .8 * along);
            vec2 p = vec2(uv.x / (.79 + .37 * uv.y), uv.y);
            float mist = noise2d(p * vec2(8., 4.2));
            float beads = droplets(p * vec2(19.3, 10.6));
            float flecks = droplets(p * vec2(43.7, 25.2) + mist * .39);
            float density = .23 * mist + beads + .83 * flecks;
            gl_FragColor.a *= (1. - smoothstep(.49, 1., max(edge, along))) * smoothstep(.0, .1, along) *
              min(1., density * smoothstep(.08, .52, mist + .19 - .25 * t));
            gl_FragColor.rgb *= .39 + .72 * beads + .89 * flecks;
          } else if (vFalloff.z < -4.5) {
            float u = vFalloff.x;
            gl_FragColor.rgb = mix(vTint.rgb, vec3(1., .96, .83), smoothstep(.89, .98, u));
            gl_FragColor.a *= (.055 * u + .26 * pow(u, 4.) + .62 * smoothstep(.8, .98, u))
              * (1. - smoothstep(.965, 1., u));
          } else if (vFalloff.z < -3.5) {
            float d = abs(vFalloff.x);
            float core = exp2(-74. * d * d);
            float body = exp2(-10.8 * d * d);
            gl_FragColor.rgb = mix(vTint.rgb, vec3(1., .99, .92), core);
            gl_FragColor.a *= min(1., .36 * core + .72 * body + .22 * exp2(-4.7 * d * d))
              * smoothstep(.0, .103, min(vFalloff.y, 1. - vFalloff.y));
          } else if (vFalloff.z < -1.5) {
            vec2 uv = vFalloff.xy;
            float r = length(uv);
            float width = clamp(fwidth(r), .002, .04);
            float rim = smoothstep(.935 - width, .935 + width, r);
            float arc = atan(uv.x, -uv.y) / 6.2831853 + .5;
            float left = step(arc, -vFalloff.z - 2.);
            float line = smoothstep(.974 - width, .974 + width, r);
            float tick = step(.75, fract(arc * 18.)) * smoothstep(.89, .93, r);
            gl_FragColor.rgb = mix(vTint.rgb, vec3(.102, .016, .012), rim);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1., .71, .17), max(line, tick * left));
            gl_FragColor.a = (.14 + .11 * r + .16 * left * tick + .58 * rim)
              * (1. - smoothstep(1. - width, 1., r));
          }
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
      fog: false,
      forceSinglePass: true,
    });
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.name = "Combat effects";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  begin(camera: T.PerspectiveCamera) {
    this.vertices = this.cursor = 0;
    camera.matrixWorld.extractBasis(this.right, this.up, this.front);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.slope = Math.tan((camera.fov * Math.PI) / 360);
  }

  finish() {
    this.mesh.visible = this.vertices > 0;
    this.mesh.geometry.setDrawRange(0, this.vertices);
    for (const attribute of [this.positions, this.rgba, this.falloff]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.vertices * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  point() {
    const slot = this.cursor++;
    return (this.pool[slot] ??= new T.Vector3());
  }

  at(p: Point, x = 0, y = 0, lift = 0) {
    if (lift > 0) {
      const depth = this.front.dot(this.eye) - this.front.dot(p);
      if (depth > 0) lift = Math.min(lift, depth * 0.22);
    }
    return this.point()
      .copy(p)
      .addScaledVector(this.right, x)
      .addScaledVector(this.up, y)
      .addScaledVector(this.front, lift);
  }

  surface(p: Point, lift: number) {
    const depth = this.front.dot(this.eye) - this.front.dot(p);
    const amount = depth > 0 ? Math.min(0.22, lift / depth) : 0;
    return this.point().lerpVectors(p, this.eye, amount);
  }

  glowScale(p: Point) {
    const depth = this.front.dot(this.eye) - this.front.dot(p);
    return clamp((depth * this.slope) / 12.5);
  }

  polar(p: Point, angle: number, radius: number) {
    return this.at(p, Math.cos(angle) * radius, Math.sin(angle) * radius);
  }

  private vertex(p: Point, color: number, alpha: number, x = 0, y = 0, edge = -1) {
    if (this.vertices >= capacity) return;
    this.positions.setXYZ(this.vertices, p.x, p.y, p.z);
    this.falloff.setXYZ(this.vertices, x, y, edge);
    this.rgba.setXYZW(this.vertices++, linear[color >> 16 & 255], linear[color >> 8 & 255], linear[color & 255], alpha);
  }

  triangle(a: Point, b: Point, c: Point, color: number, alpha: number) {
    this.vertex(a, color, alpha);
    this.vertex(b, color, alpha);
    this.vertex(c, color, alpha);
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number, alpha: number, end = alpha) {
    this.vertex(a, color, alpha);
    this.vertex(b, color, alpha);
    this.vertex(c, color, end);
    this.vertex(c, color, end);
    this.vertex(d, color, end);
    this.vertex(a, color, alpha);
  }

  disc(p: Point, radius: number, color: number, alpha: number, edge = alpha, height = radius) {
    this.radial(
      this.at(p, -radius, -height),
      this.at(p, radius, -height),
      this.at(p, radius, height),
      this.at(p, -radius, height),
      color,
      alpha,
      edge,
    );
  }

  cloud(p: Point, radius: number, alpha: number, seed: number, tint = 0xf1bd88) {
    const dy = radius * 0.7;
    this.radial(
      this.at(p, -radius, -dy),
      this.at(p, radius, -dy),
      this.at(p, radius, dy),
      this.at(p, -radius, dy),
      tint,
      alpha,
      2 + seed,
    );
  }

  spray(p: Point, angle: number, reach: number, width: number, tint: number, alpha: number, t: number) {
    const tip = this.polar(p, angle, reach);
    const across = angle + Math.PI / 2;
    this.radial(
      this.polar(p, across, -width), this.polar(p, across, width),
      this.polar(tip, across, width), this.polar(tip, across, -width),
      tint, alpha, -6 - t,
    );
  }

  poolLight(p: Point, radius: number, color: number, alpha: number, depth = radius, edge = 0) {
    this.radial(
      this.point().set(p.x - radius, p.y, p.z - depth),
      this.point().set(p.x + radius, p.y, p.z - depth),
      this.point().set(p.x + radius, p.y, p.z + depth),
      this.point().set(p.x - radius, p.y, p.z + depth),
      color,
      alpha,
      edge,
    );
  }

  area(p: Point, radius: number, remaining: number) {
    this.poolLight(p, radius, 0xf67f33, 1, radius, -2 - clamp(remaining));
  }

  private radial(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color: number,
    alpha: number,
    edge: number,
  ) {
    this.vertex(a, color, alpha, -1, -1, edge);
    this.vertex(b, color, alpha, 1, -1, edge);
    this.vertex(c, color, alpha, 1, 1, edge);
    this.vertex(c, color, alpha, 1, 1, edge);
    this.vertex(d, color, alpha, -1, 1, edge);
    this.vertex(a, color, alpha, -1, -1, edge);
  }

  glow(p: Point, radius: number, color: number, alpha: number) {
    this.disc(p, radius, color, alpha * 0.36, 0);
    this.disc(p, radius * 0.54, color, alpha * 0.65, 0);
  }

  stroke(a: Point, b: Point, width: number, color: number, alpha: number, end = width) {
    const n = this.point().subVectors(b, a).cross(this.front).normalize();
    if (end === 0) {
      this.triangle(
        this.point()
          .copy(a)
          .addScaledVector(n, width * 0.5),
        this.point()
          .copy(a)
          .addScaledVector(n, -width * 0.5),
        b,
        color,
        alpha,
      );
      return;
    }
    this.quad(
      this.point()
        .copy(a)
        .addScaledVector(n, width * 0.5),
      this.point()
        .copy(a)
        .addScaledVector(n, -width * 0.5),
      this.point()
        .copy(b)
        .addScaledVector(n, -end * 0.5),
      this.point()
        .copy(b)
        .addScaledVector(n, end * 0.5),
      color,
      alpha,
    );
  }

  private particle(
    p: Point,
    angle: number,
    length: number,
    width: number,
    color: number,
    alpha: number,
    profile: number,
  ) {
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const dx = length * x, dy = length * y;
    const wx = width * y, wy = -width * x;
    this.radial(
      this.at(p, -dx - wx, -dy - wy), this.at(p, -dx + wx, -dy + wy),
      this.at(p, dx + wx, dy + wy), this.at(p, dx - wx, dy - wy),
      color, alpha, profile,
    );
  }

  spark(p: Point, angle: number, length: number, width: number, color: number, alpha: number, heat = 1) {
    this.particle(this.polar(p, angle, length * 0.34), angle, length * 0.74, width * 1.26, color, alpha, -8 - heat * 0.4);
  }

  drop(p: Point, angle: number, length: number, width: number, color: number, alpha: number, seed: number) {
    this.particle(p, angle, length, width, color, alpha, -9 - seed * 0.45);
  }

  nick(p: Point, angle: number, size: number, color: number, alpha: number) {
    const width = 0.105 + 0.13 * clamp(this.glowScale(p) * 1.8);
    this.particle(p, angle, size * 0.59, size * width, color, alpha, -10);
  }

  flash(p: Point, angle: number, radius: number, color: number, alpha: number) {
    this.particle(p, angle, radius, radius, color, alpha, -11);
  }

  ribbon(a: Point, b: Point, c: Point, d: Point, tint: number, from: number, to: number) {
    this.vertex(a, tint, from, 0, 0, -5);
    this.vertex(b, tint, from, 1, 0, -5);
    this.vertex(c, tint, to, 1, 0, -5);
    this.vertex(c, tint, to, 1, 0, -5);
    this.vertex(d, tint, to, 0, 0, -5);
    this.vertex(a, tint, from, 0, 0, -5);
  }

  slash(a: Point, d: Point, bend: number, width: number, color: number, alpha: number) {
    const normal = this.point().subVectors(d, a).cross(this.front).normalize();
    const control = this.point().lerpVectors(a, d, 0.5).addScaledVector(normal, 2 * bend);
    this.arc(a, control, d, width, color, alpha);
  }

  arc(a: Point, control: Point, d: Point, width: number, color: number, alpha: number) {
    const chord = a.distanceToSquared(d);
    const turn = a.distanceToSquared(control) + control.distanceToSquared(d);
    const steps = (turn > 2 * chord ? 16 : turn > chord ? 12 : chord < 0.8 ? 6 : 9) *
      (this.glowScale(a) < 0.4 ? 2 : 1);
    const tangent = this.point();
    const center = this.point();
    const previous = this.point().copy(a);
    const left = this.point();
    const right = this.point();
    const l = this.point().copy(a);
    const r = this.point().copy(a);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const span = 4 * t * u * width * (1.56 - t * 0.53);
      center.copy(a).multiplyScalar(u * u).addScaledVector(control, 2 * t * u).addScaledVector(d, t * t);
      tangent.copy(a).multiplyScalar(-u).addScaledVector(control, u - t).addScaledVector(d, t)
        .cross(this.front).normalize();
      left.copy(center).addScaledVector(tangent, span);
      right.copy(center).addScaledVector(tangent, -span);
      const prev = (i - 1) / steps;
      for (let side = -1; side <= 1; side += 2) {
        const edge = side < 0 ? left : right;
        this.vertex(previous, color, alpha, 0, prev, -4);
        this.vertex(side < 0 ? l : r, color, alpha, side, prev, -4);
        this.vertex(edge, color, alpha, side, t, -4);
        this.vertex(edge, color, alpha, side, t, -4);
        this.vertex(center, color, alpha, 0, t, -4);
        this.vertex(previous, color, alpha, 0, prev, -4);
      }
      previous.copy(center);
      l.copy(left);
      r.copy(right);
    }
  }

  ring(
    p: Point,
    radius: number,
    width: number,
    color: number,
    alpha: number,
    angle = 0,
    arc = tau,
    rise = 0,
  ) {
    const steps = Math.ceil(Math.abs(arc) * Math.min(8.3, 3.55 + radius * 3));
    const full = Math.abs(arc) >= tau;
    const point = (a: number, r: number, t: number) =>
      this.point().set(p.x + Math.sin(a) * r, p.y + t * rise, p.z + Math.cos(a) * r);
    let l = point(angle, radius, 0);
    let r = point(angle, radius - (full ? width : 0), 0);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const a = angle + t * arc;
      const next = point(a, radius, t);
      const inner = point(a, radius - width * (full ? 1 : Math.sin(Math.PI * t) * (t + 0.55)), t);
      this.quad(l, r, inner, next, color, alpha);
      l = next;
      r = inner;
    }
  }
}
