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
const colors = new Map<number, T.Color>();
const bands = [1.86, 1, 0.34];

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
  private pool: Point[] = [];
  private right = new T.Vector3();
  private up = new T.Vector3();
  private front = new T.Vector3();
  private eye = new T.Vector3();
  private slope = 1;
  private line = Array.from({ length: 10 }, () => ({
    mid: new T.Vector3(),
    normal: new T.Vector3(),
  }));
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

  crest(p: Point, x: number, y: number, lift: number, top: number) {
    const q = this.at(p, x, 0, lift);
    const v = this.point().subVectors(q, this.eye);
    const space = -v.dot(this.front) * this.slope - v.dot(this.up) - top;
    return q.addScaledVector(this.up, Math.min(y, Math.max(-0.18, space)));
  }

  bottomRoom(p: Point) {
    const v = this.point().subVectors(p, this.eye);
    return -v.dot(this.front) * this.slope + v.dot(this.up);
  }

  polar(p: Point, angle: number, radius: number) {
    return this.at(p, Math.cos(angle) * radius, Math.sin(angle) * radius);
  }

  private vertex(p: Point, color: number, alpha: number, x = 0, y = 0, edge = -1) {
    if (this.vertices >= capacity) return;
    let rgb = colors.get(color);
    if (!rgb) colors.set(color, (rgb = new T.Color(color)));
    this.positions.setXYZ(this.vertices, p.x, p.y, p.z);
    this.falloff.setXYZ(this.vertices, x, y, edge);
    this.rgba.setXYZW(this.vertices++, rgb.r, rgb.g, rgb.b, alpha);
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

  cloud(p: Point, radius: number, alpha: number, seed: number) {
    const dy = radius * 0.7;
    this.radial(
      this.at(p, -radius, -dy),
      this.at(p, radius, -dy),
      this.at(p, radius, dy),
      this.at(p, -radius, dy),
      0xf1bd88,
      alpha,
      2 + seed,
    );
  }

  poolLight(p: Point, radius: number, color: number, alpha: number, depth = radius) {
    this.radial(
      this.point().set(p.x - radius, p.y, p.z - depth),
      this.point().set(p.x + radius, p.y, p.z - depth),
      this.point().set(p.x + radius, p.y, p.z + depth),
      this.point().set(p.x - radius, p.y, p.z + depth),
      color,
      alpha,
      0,
    );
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

  spark(
    p: Point,
    angle: number,
    length: number,
    width: number,
    color: number,
    alpha: number,
    core = white,
  ) {
    const tip = this.polar(p, angle, length);
    const tail = this.polar(p, angle, -length * 0.18);
    this.stroke(p, tail, width, color, alpha, 0);
    this.stroke(p, tip, width, color, alpha, 0);
    this.stroke(p, this.polar(p, angle, length * 0.86), width * 0.46, core, alpha, 0);
  }

  slash(
    a: Point,
    b: Point,
    bend: number,
    width: number,
    color: number,
    alpha: number,
    core = white,
  ) {
    const normal = this.point().subVectors(b, a).cross(this.front).normalize();
    const steps = a.distanceToSquared(b) < 0.8 ? 5 : this.line.length;
    for (let i = 0; i < steps; i++) {
      const { mid, normal: n } = this.line[i];
      const t = (i + 1) / steps;
      const curve = 4 * t * (1 - t);
      mid.lerpVectors(a, b, t).addScaledVector(normal, curve * bend);
      n.subVectors(b, a)
        .addScaledVector(normal, 4 * (1 - 2 * t) * bend)
        .cross(this.front)
        .normalize()
        .multiplyScalar(width * curve * (1.48 - t) * 0.5);
    }
    for (const scale of bands) {
      let left = a;
      let right = a;
      for (let i = 0; i < steps; i++) {
        const { mid, normal: n } = this.line[i];
        const l = this.point().copy(mid).addScaledVector(n, scale);
        const r = this.point().copy(mid).addScaledVector(n, -scale);
        const tint = scale < 1 ? core : color;
        const opacity = scale > 1 ? alpha * 0.24 : alpha;
        if (!i) this.triangle(left, r, l, tint, opacity);
        else if (i === steps - 1) this.triangle(left, right, r, tint, opacity);
        else this.quad(left, right, r, l, tint, opacity);
        left = l;
        right = r;
      }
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
