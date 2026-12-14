import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as T from '../../../../app/node_modules/three/build/three.module.js'
import { GLTFLoader } from '../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js'

const { Vector3, Quaternion, AnimationMixer } = T
const read = (path) => readFileSync(new URL(path, import.meta.url))
const readJSON = (path) => JSON.parse(read(path))
const glb = async (path) => {
  const bytes = read(path)
  const parsed = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  return { ...parsed, id: createHash('sha256').update(bytes).digest('hex') }
}
const xyz = (o) => new Vector3().setFromMatrixPosition(o.matrixWorld)
const orientation = (o) => o.getWorldQuaternion(new Quaternion()).normalize()
const sides = ['r', 'l']
const legs = sides.flatMap((s) => ['thigh', 'shin', 'foot'].map((n) => n + '_' + s))
const norm = (v) => v.clone().normalize()
const pose = async (folder) => {
  const { scene, id } = await glb(folder + '/warrior_rig.glb')
  const j = {}
  scene.traverse((o) => {
    if (o.isBone) j[o.name] = o
  })
  scene.updateMatrixWorld(true)
  assert.equal(Object.keys(j).length, 74)
  return { scene, id, j, mixer: new AnimationMixer(scene) }
}

function setWorld(joint, q) {
  joint.quaternion.copy(orientation(joint.parent).invert().multiply(q)).normalize()
  joint.updateWorldMatrix(true, true)
}

function aim(joint, child, target) {
  const o = xyz(joint)
  const swing = new Quaternion().setFromUnitVectors(norm(xyz(child).sub(o)), norm(target.clone().sub(o)))
  setWorld(joint, swing.multiply(orientation(joint)))
}

function solve(old, newFrame, s) {
  const [a, b, c] = ['thigh_', 'shin_', 'foot_'].map((n) => old.j[n + s])
  const [x, y, z] = ['thigh_', 'shin_', 'foot_'].map((n) => newFrame.j[n + s])
  const origin = xyz(x)
  const target = xyz(c)
  const axis = norm(target.clone().sub(origin))
  const pole = xyz(b)
    .sub(xyz(a))
    .projectOnPlane(norm(xyz(c).sub(xyz(a))))
    .projectOnPlane(axis)
  const L1 = origin.distanceTo(xyz(y)),
    L2 = xyz(y).distanceTo(xyz(z)),
    D = origin.distanceTo(target)
  assert(D > Math.abs(L1 - L2) && D < L1 + L2 && pole.length() > 1e-6)
  const projection = (D * D + L1 * L1 - L2 * L2) / (2 * D)
  const depth = Math.sqrt(L1 * L1 - projection * projection)
  const bend = origin.clone().addScaledVector(axis, projection).addScaledVector(pole.normalize(), depth)
  aim(x, y, bend)
  aim(y, z, target)
  setWorld(z, orientation(c))
  return L1 + L2 - D
}

function liftPose(raw, corrected, dy) {
  for (const [name, node] of Object.entries(corrected.j)) node.quaternion.copy(raw.j[name].quaternion)
  corrected.j.hips.position.copy(raw.j.hips.position)
  corrected.j.hips.position.y += dy
  corrected.scene.updateMatrixWorld(true)
}

function activate(rig, clip) {
  const a = rig.mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play()
  a.clampWhenFinished = a.paused = true
  return (t) => {
    if (t == null) a.stop()
    else {
      a.time = Math.min(t, clip.duration)
      rig.mixer.update(0)
      rig.scene.updateMatrixWorld(true)
    }
  }
}

const hz = 480

function curve(clip, name, tracks, stride) {
  const fps = hz / stride
  const keys = tracks.filter((_, i) => !(i % stride))
  const times = Float32Array.from(keys, (_, i) => i / fps)
  const data = new Float32Array(keys.length * 12)
  const source = clip.tracks.find((t) => t.name === name + '.quaternion')
  assert(source.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline)
  const q = keys.map((f) => f.q[name].clone().normalize())
  const same = (a, b) => (a.dot(b) >= 0 ? a : new Quaternion(-a.x, -a.y, -a.z, -a.w))
  for (let i = 0; i < keys.length; i++) {
    if (i) q[i] = same(q[i], q[i - 1])
    q[i].toArray(data, 12 * i + 4)
  }
  for (let i = 0; i + 1 < keys.length; i++) {
    const p = q[i].toArray(),
      r = q[i + 1].toArray()
    let aa = 0,
      ab = 0,
      bb = 0
    const ax = [0, 0, 0, 0],
      bx = [0, 0, 0, 0]
    for (const t of [0.25, 0.5, 0.75]) {
      const v = same(tracks[(i + t) * stride].q[name], q[i]).toArray()
      const a = t * (1 - t) * (1 - t),
        b = t * t * (t - 1),
        c = t * t * (3 - 2 * t)
      aa += a * a
      ab += a * b
      bb += b * b
      for (let j = 0; j < 4; ++j) {
        const e = v[j] - p[j] * (1 - c) - r[j] * c
        ax[j] += a * e
        bx[j] += b * e
      }
    }
    for (let j = 0; j < 4; ++j) {
      data[12 * i + 8 + j] = (fps * (ax[j] * bb - bx[j] * ab)) / (aa * bb - ab * ab)
      data[12 * i + 12 + j] = (fps * (bx[j] * aa - ax[j] * ab)) / (aa * bb - ab * ab)
    }
  }
  const fit = new T.QuaternionKeyframeTrack(source.name, times, data)
  return source.createInterpolant.call(fit, new Float32Array(4))
}

function checkClip(old, raw, solved, clip, meta, dy) {
  const count = Math.round(meta.length * hz) + 1
  const play = [activate(old, clip), activate(raw, clip)]
  const tracks = []
  const stats = {
    samples: count,
    minReachMarginM: Infinity,
    maxAnkleM: 0,
    maxBallM: 0,
    maxToeM: 0,
    maxGripM: 0,
    maxBallDriftM: 0,
    originalDriftM: 0,
    original120DriftM: 0,
  }
  const plants = {}
  for (let i = 0; i < count; i++) {
    for (const step of play) step(i / hz)
    liftPose(raw, solved, dy)
    const record = { hips: solved.j.hips.position.clone(), q: {}, targets: {}, balls: {} }
    for (const side of sides) {
      stats.minReachMarginM = Math.min(stats.minReachMarginM, solve(old, solved, side))
      for (const [key, joint] of [
        ['maxAnkleM', 'foot'],
        ['maxBallM', 'toes'],
        ['maxToeM', 'toe_01'],
        ['maxToeM', 'toe_02'],
        ['maxToeM', 'toe_03'],
        ['maxGripM', 'weapon'],
      ]) {
        const name = joint + '_' + side
        const goal = xyz((joint === 'weapon' ? raw : old).j[name])
        if (joint === 'weapon') goal.y += dy
        stats[key] = Math.max(stats[key], xyz(solved.j[name]).distanceTo(goal))
      }
      for (const window of meta.plantWindows['foot_' + side]) {
        const [first, last] = window.map((t) => Math.round(t * hz))
        if (i < first || i > last) continue
        const goal = xyz(old.j['toes_' + side])
        const current = xyz(solved.j['toes_' + side])
        if (i === first) plants[side] = { goal, current }
        stats.originalDriftM = Math.max(stats.originalDriftM, goal.distanceTo(plants[side].goal))
        if (i % (hz / 120) === 0)
          stats.original120DriftM = Math.max(stats.original120DriftM, goal.distanceTo(plants[side].goal))
        stats.maxBallDriftM = Math.max(stats.maxBallDriftM, current.distanceTo(plants[side].current))
        record.targets[side] = plants[side].current
        record.balls[side] = current
      }
    }
    for (const name of [...legs, 'root', 'hips']) record.q[name] = solved.j[name].quaternion.clone()
    tracks.push(record)
  }
  for (const stop of play) stop()
  for (const stride of [hz / 30, hz / 60])
    for (const method of ['Slerp', 'Cubic']) {
      const tag = 'leg' + method + hz / stride
      const key = tag + 'DriftM'
      const error = tag + 'BetweenSamplesM'
      stats[key] = stats[error] = 0
      const curves =
        method === 'Cubic' && Object.fromEntries(legs.map((n) => [n, curve(clip, n, tracks, stride)]))
      for (const [i, rec] of tracks.entries()) {
        const left = tracks[Math.floor(i / stride) * stride]
        const right = tracks[Math.ceil(i / stride) * stride]
        solved.j.hips.position.copy(rec.hips)
        for (const name of ['hips', 'root']) solved.j[name].quaternion.copy(rec.q[name])
        for (const name of legs) {
          if (curves) solved.j[name].quaternion.fromArray(curves[name].evaluate(i / hz))
          else solved.j[name].quaternion.slerpQuaternions(left.q[name], right.q[name], (i % stride) / stride)
        }
        solved.scene.updateMatrixWorld(true)
        for (const [s, goal] of Object.entries(rec.targets)) {
          const ball = xyz(solved.j['toes_' + s])
          stats[key] = Math.max(stats[key], ball.distanceTo(goal))
          if (i % (stride / 4)) stats[error] = Math.max(stats[error], ball.distanceTo(rec.balls[s]))
        }
      }
    }
  return stats
}

const next = '../../../next'
const base = process.argv[2] === 'r3' ? 'r3' : 'live'
const source = base === 'r3' ? 'source' : 'tested'
const report = readJSON('checks/' + base + '/player.json')
const [old, raw, solved, library] = await Promise.all([
  pose('source'),
  pose(next),
  pose(next),
  glb(source + '/warrior_clips.glb'),
])
assert.equal(old.id, report.old.rigSHA256)
assert.equal(raw.id, report.new.rigSHA256)
assert.equal(library.id, report.clipsSHA256)
const dy =
  readJSON(next + '/skeleton.json').bones[1].head[1] - readJSON('source/skeleton.json').bones[1].head[1]
const summary = { clipsSHA256: library.id, liftM: dy, hz, samples: 0, worst: {}, checks: {} }
for (const clip of library.animations) {
  const meta = library.parser.json.animations.find((a) => a.name === clip.name).extras
  const values = checkClip(old, raw, solved, clip, meta, dy)
  summary.checks[clip.name] = values
  summary.samples += values.samples
  for (const [k, v] of Object.entries(values)) {
    if (k === 'samples') continue
    assert(Number.isFinite(v), clip.name + ' invalid ' + k)
    const oldPeak = summary.worst[k]?.value
    if (oldPeak === undefined || (k.startsWith('min') ? v < oldPeak : v > oldPeak))
      summary.worst[k] = { value: v, clip: clip.name }
  }
}
assert.equal(summary.samples, (report.new.samples - 28) * (hz / 120) + 28)
assert.equal(library.animations.length, 28)
assert(Math.abs(summary.worst.original120DriftM.value - report.old.maxPlantDrift) < 0.000001)
for (const k of ['maxAnkleM', 'maxBallM', 'maxToeM', 'maxGripM']) assert(summary.worst[k].value < 5e-6, k)
process.stdout.write(JSON.stringify(summary, null, 2) + '\n')
