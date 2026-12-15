import { crc32, deflateSync } from 'node:zlib'
import { T } from './scene.mjs'

const W = 380, H = 370
const names = ['floor', 'target', 'body', 'head', 'shoulder', 'ear', 'ivory', 'hair', 'hand_l', 'hand_r', 'legs', 'feet', 'mace', 'axe', 'ranged', 'haft']
const color = [0x293446, 0x946349, 0x163842, 0x9ccdcc, 0x48848e, 0xf1b473, 0xfffcdd, 0xb05643, 0x8cc9b1, 0x8cc9b1, 0x3e6672, 0x597b8e, 0xfafaad, 0xa5e4fe, 0x623843, 0xd0a758]
export const legend = Object.fromEntries(names.map((name, i) => [name, '#' + color[i].toString(16)]))
const id = Object.fromEntries(names.map((name, i) => [name, i]))
const carried = (n) => n >= id.mace
const figure = (n) => n >= id.body && !carried(n)
const head = (n) => [id.head, id.ear, id.ivory].includes(n)

function part(mesh, target) {
  if (target) return () => id.target
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const name = mesh.name.replace(/_\d+$/, '')
  const x = i => Math.abs(position.getX(i))
  const hand = i => position.getX(i) > 0 ? id.hand_l : id.hand_r
  const joint = i => {
    let k = 0
    for (let j = 1; j < 4; j++)
      if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j
    return mesh.skeleton.bones[skinIndex.getComponent(i, k)].name
  }
  if (name === 'WarriorProxy') {
    return i => {
      const bone = joint(i)
      if (/^(head|jaw)/.test(bone)) return id.head
      if (/^braid/.test(bone)) return id.hair
      if (/^(hand|thumb|index|middle|ring)/.test(bone)) return hand(i)
      if (/^(foot|toe)/.test(bone)) return id.feet
      if (/^(thigh|shin)/.test(bone)) return id.legs
      return id.body
    }
  }
  if (name === 'Reef_head') return i => x(i) > .135 && position.getY(i) > 2.48 ? id.ear : id.head
  if (name === 'Reef_Ivory') return i => x(i) > .06 ? id.ivory : id.head
  if (/hands|Nails/.test(name)) return hand
  if (/shoulder/.test(name)) return () => id.shoulder
  if (name === 'armor_head') return i => joint(i).startsWith('braid') ? id.hair : id.head
  if (/Gaze|Features/.test(name)) return () => id.head
  if (/Crest|Strands/.test(name)) return () => id.hair
  if (/feet|Claws/.test(name)) return () => id.feet
  if (/legs|thighs|shins/.test(name)) return () => id.legs
  if (name === 'mace') return i => position.getZ(i) >= .48 ? id.mace : id.haft
  if (name === 'axe') return i => position.getZ(i) >= .3 ? id.axe : id.haft
  return () => id[name] ?? id.body
}

export function deform(root, target = false) {
  root.updateMatrixWorld(true)
  const faces = []
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return
    const count = mesh.geometry.attributes.position.count
    const label = part(mesh, target)
    const xyz = new Float64Array(count * 3), kind = new Uint8Array(count)
    const v = new T.Vector3()
    for (let i = 0; i < count; ++i) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(xyz, 3 * i)
      kind[i] = label(i)
    }
    const index = mesh.geometry.index?.array ?? Uint32Array.from({length: count}, (_, i) => i)
    faces.push({ xyz, kind, index })
  })
  return faces
}

export function play({ yaw = .415, pitch = .3855, fov = 54, distance = 34, height = 1.78 } = {}) {
  const camera = new T.PerspectiveCamera(fov, 3456 / 2234, .08, 130)
  const focus = new T.Vector3(0, height, 0)
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(distance).add(focus)
  camera.lookAt(focus)
  camera.updateMatrixWorld()
  return camera
}

function triangle(layer, v, i0, i1, i2, code) {
  const x = v[i0], y = v[i0 + 1], z = v[i0 + 2]
  const ax = v[i1] - x, ay = v[i1 + 1] - y, bx = v[i2] - x, by = v[i2 + 1] - y
  const area = ax * by - bx * ay
  if (!area) return
  const left = Math.max(0, Math.ceil(x + Math.min(0, ax, bx)))
  const right = Math.min(W - 1, Math.floor(x + Math.max(0, ax, bx)))
  const top = Math.max(0, Math.ceil(y + Math.min(0, ay, by)))
  const bottom = Math.min(H - 1, Math.floor(y + Math.max(0, ay, by)))
  for (let py = top; py <= bottom; ++py)
    for (let px = left; px <= right; ++px) {
      const u = ((px - x) * by - (py - y) * bx) / area
      const w = ((py - y) * ax - (px - x) * ay) / area
      if (u < 0 || w < 0 || u + w > 1) continue
      const depth = z + u * (v[i1 + 2] - z) + w * (v[i2 + 2] - z)
      const p = py * W + px
      if (depth < layer.z[p]) {
        layer.z[p] = depth
        layer.code[p] = code
      }
    }
}

export function mask(faces, camera) {
  const v = new T.Vector3()
  const layer = {
    z: new Float64Array(W * H).fill(Infinity),
    code: new Uint8Array(W * H),
    bounds: Object.fromEntries(names.map(n => [n, new T.Box3()])),
    shape: new T.Box3(),
  }
  for (const { xyz, kind, index } of faces) {
    const screen = new Float64Array(xyz.length)
    for (let i = 0; i < kind.length; ++i) {
      v.fromArray(xyz, 3 * i).project(camera)
      v.x = v.x * 1728 + W / 2 - .5
      v.y = -v.y * 1117 + H / 2 - .5
      v.toArray(screen, 3 * i)
      layer.bounds[names[kind[i]]].expandByPoint(v)
      if (figure(kind[i])) layer.shape.expandByPoint(v)
    }
    for (let k = 0; k < index.length; k += 3) {
      const i = index[k], j = index[k + 1], l = index[k + 2]
      triangle(layer, screen, 3 * i, 3 * j, 3 * l, kind[j] === kind[l] ? kind[j] : kind[i])
    }
  }
  return layer
}

export function compare(layer, target) {
  const count = Object.fromEntries(names.map(n => [n, 0]))
  const p = layer.code, q = target.code
  const pixels = new Uint8Array(p.length)
  let body = 0, bodyOver = 0, skull = 0, skullOver = 0, hidden = 0
  let exposed = 0, touching = 0, earEdge = 0, ivoryEdge = 0
  for (let i = 0; i < p.length; ++i) {
    pixels[i] = layer.z[i] < target.z[i] ? p[i] : q[i]
    if (p[i] && pixels[i] !== p[i]) hidden++
    count[names[pixels[i]]]++
    if (!figure(p[i])) continue
    body++
    if (q[i]) bodyOver++
    if (head(p[i])) {
      skull++
      if (q[i]) skullOver++
    }
    if (!p[i - W] || !p[i + W] || !p[i + 1] || !p[i - 1]) {
      exposed++
      if (q[i]) touching++
      if (p[i] === id.ear) earEdge++
      if (p[i] === id.ivory) ivoryEdge++
    }
  }
  const { bounds: b, shape } = layer
  const Hpx = shape.max.y - b.head.min.y
  const width = shape.max.x - shape.min.x
  const ratio = (a, b) => b && Number.isFinite(b) ? a / b : null
  const metrics = {
    height: Hpx, width, heightWidth: Hpx / width,
    heightShoulder: ratio(Hpx, b.shoulder.max.x - b.shoulder.min.x),
    windowShare: Hpx / 2234,
    dressedHeads: Hpx / (b.head.max.y - b.head.min.y),
    lowGlove: (Math.max(b.hand_l.max.y, b.hand_r.max.y) - b.head.min.y) / Hpx,
    targetBehindBody: ratio(bodyOver, body),
    targetBehindHead: ratio(skullOver, skull),
    targetBehindEdge: ratio(touching, exposed),
    hidden, earEdge, ivoryEdge, count,
    bounds: Object.fromEntries(Object.entries(b).filter(([, box]) => !box.isEmpty()).map(([name, { min, max }]) =>
      [name, [min.x + 1728 - W / 2 + .5, min.y + 1117 - H / 2 + .5, max.x + 1728 - W / 2 + .5, max.y + 1117 - H / 2 + .5]])),
  }
  return { pixels, metrics }
}

function chunk(kind, data) {
  const buf = Buffer.alloc(12 + data.length)
  buf.writeUInt32BE(data.length)
  buf.write(kind, 4)
  data.copy(buf, 8)
  buf.writeUInt32BE(crc32(buf.subarray(4, -4)), 8 + data.length)
  return buf
}

export function montage(tiles, columns) {
  const rows = Math.ceil(tiles.length / columns)
  const width = W * columns, height = H * rows
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let t = 0; t < tiles.length; ++t) {
    for (let i = 0; i < W * H; ++i) {
      const x = (t % columns) * W + i % W
      const y = Math.floor(t / columns) * H + Math.floor(i / W)
      raw.writeUIntBE(color[tiles[t][i]], y * (width * 3 + 1) + 1 + x * 3, 3)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
