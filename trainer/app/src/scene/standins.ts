import * as T from "three";

const iron = 0x344453,
  brass = 0xd8a860,
  wood = 0x734535,
  red = 0xc74428;
function part(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, flatShading: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function block(
  parent: T.Object3D,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return part(parent, new T.BoxGeometry(w, h, d), c, x, y, z);
}
function drum(
  parent: T.Object3D,
  c: number,
  y: number,
  top: number,
  bottom: number,
  h: number,
  n = 10,
) {
  return part(parent, new T.CylinderGeometry(top, bottom, h, n), c, 0, y, 0);
}

export function standins() {
  const yard = new T.Group(),
    warrior = new T.Group(),
    dummy = new T.Group();
  drum(yard, 0x96694d, -0.1, 18, 18, 0.2, 64);
  for (const r of [4.8, 5, 9]) {
    const ring = part(yard, new T.RingGeometry(r, r + 0.06, 64), 0xe0aa6e, 0, 0.014, 0);
    ring.rotation.x = -Math.PI / 2;
  }
  for (let i = 0; i < 48; i++) {
    const section = new T.Group();
    section.rotation.y = (i * Math.PI) / 24;
    yard.add(section);
    block(section, 0x63534a, 0, 0.06, 5.5, 0.69, 0.14, 0.65);
    block(section, 0x61453a, 0, 0.65, 12, 1.58, 1.3, 0.5);
    block(section, 0x8a6a50, 0, 1.34, 12, 1.55, 0.12, 0.65);
    if (i % 4 === 0) {
      block(section, wood, 0, 2, 11.6, 0.18, 4, 0.18);
      block(section, brass, 0, 3.92, 11.6, 1.42, 0.06, 0.1);
      block(section, i % 8 ? red : iron, 0, 2.8, 11.45, 1.16, 2.15, 0.03);
      block(section, brass, 0, 3, 11.41, 0.45, 0.45, 0.04).rotation.z = Math.PI / 4;
    }
  }
  for (const side of [-1, 1]) {
    block(warrior, iron, 0.2 * side, 0.47, 0, 0.27, 0.94, 0.32).rotation.z = side * 0.09;
    block(warrior, wood, 0.23 * side, 0.14, 0.06, 0.31, 0.28, 0.46);
    part(warrior, new T.DodecahedronGeometry(0.265), iron, 0.43 * side, 1.52, 0);
    block(warrior, brass, 0.45 * side, 1.44, 0, 0.37, 0.09, 0.43);
    block(warrior, wood, 0.49 * side, 1.19, 0.1, 0.19, 0.48, 0.24);
    const hand = new T.Group();
    hand.position.set(side * 0.5, 1, 0.2);
    hand.name = side === -1 ? "hand_r" : "hand_l";
    warrior.add(hand);
    block(dummy, iron, 0.95 * side, 1.91, 0, 0.15, 0.34, 0.32);
  }
  drum(warrior, iron, 1.23, 0.46, 0.3, 0.76);
  drum(warrior, brass, 0.95, 0.36, 0.35, 0.13);
  drum(warrior, red, 1.67, 0.32, 0.28, 0.16);
  block(warrior, red, 0.09, 1.2, -0.396, 0.26, 0.93, 0.055).rotation.z = -0.2;
  drum(warrior, iron, 1.89, 0.22, 0.26, 0.37);
  drum(warrior, brass, 2.12, 0.05, 0.22, 0.1);
  drum(dummy, wood, 1.12, 0.19, 0.28, 2.24);
  drum(dummy, iron, 0.17, 0.62, 0.8, 0.34);
  block(dummy, wood, 0, 1.91, 0, 2.7, 0.24, 0.24);
  drum(dummy, 0xbf8652, 1.94, 0.58, 0.51, 1.26);
  for (const y of [1.4, 2.47]) drum(dummy, iron, y, 0.61, 0.61, 0.14);
  drum(dummy, 0xd6a56b, 2.81, 0.34, 0.32, 0.51);
  drum(dummy, iron, 3.13, 0.23, 0.43, 0.22);
  for (const [i, c] of [red, 0xffe1aa, red].entries()) {
    const target = drum(dummy, c, 1.94, 0.45 - i * 0.14, 0.45 - i * 0.14, 0.055, 24);
    target.rotation.x = Math.PI / 2;
    target.position.z = 0.56 + i * 0.055;
  }
  return { yard, warrior, dummy };
}

export function placeholderGrip(hand: T.Object3D) {
  block(hand, brass, 0, 0, 0.3, 0.08, 0.08, 1.04);
  block(hand, iron, 0, 0, 0.77, 0.24, 0.44, 0.24);
}
