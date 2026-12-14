import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as T from '../../../../../app/node_modules/three/build/three.module.js'
import { GLTFLoader } from '../../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url))
const json = (path) => JSON.parse(read(path))
const hash = (path) => createHash('sha256').update(read(path)).digest('hex')
const glb = (path) => new GLTFLoader().parseAsync(Uint8Array.from(read(path)).buffer, '')
const sub = (a, b) => a.map((v, i) => v - b[i])
const distance = (a, b) => Math.hypot(...sub(a, b))
const maxDiff = (a, b) => Math.max(...sub(a, b).map(Math.abs))
const xyz = (obj) => obj.matrixWorld.toArray().slice(12, 15)
const sides = ['r', 'l']
const tolerance = 2e-6
const inputs = json('tested/inputs.json')
const contacts = json('checks/live/contacts.json')
const arms = json('checks/live/arm-clearance.json')
const player = json('checks/live/player.json')
const rows = read('checks/live/contacts.csv')
  .toString()
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((row) => row.split(','))
const trails = json('tested/armor.json').assets.weapons.trails
const meta = json('tested/clips.json').assets.warriorClips.clips
const lib = await glb('tested/warrior_clips.glb')
assert.equal(hash('tested/clips.json'), inputs.clipManifest)
for (const id of [inputs.clipGLB, player.clipsSHA256, contacts.clipHash, arms.clipsSHA256])
  assert.equal(hash('tested/warrior_clips.glb'), id, 'Inconsistent clip snapshot')

async function replay(dir, proof) {
  assert.equal(hash(dir + '/warrior_rig.glb'), proof.rigSHA256)
  assert.equal(hash(dir + '/skeleton.json'), proof.skeletonSHA256)
  const { scene } = await glb(dir + '/warrior_rig.glb')
  const spec = json(dir + '/skeleton.json')
  const mixer = new T.AnimationMixer(scene)
  const joints = {}
  scene.updateMatrixWorld(true)
  for (const side of sides) {
    const frame = spec.sockets['hand_' + side]
    const grip = new T.Group(),
      tip = new T.Object3D()
    grip.position.fromArray(frame.position)
    grip.up.fromArray(frame.up)
    grip.lookAt(new T.Vector3().fromArray(frame.forward).add(grip.position))
    scene.add(grip)
    scene.getObjectByName(frame.bone).attach(grip)
    tip.position.fromArray(trails[side === 'r' ? 'mace' : 'axe'].trail_tip)
    grip.add(tip)
    joints[side] = {
      wrist: scene.getObjectByName('hand_' + side),
      grip,
      tip,
      ball: scene.getObjectByName('toes_' + side),
    }
  }
  return (clip, seconds) => {
    const action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play()
    action.clampWhenFinished = action.paused = true
    action.time = seconds
    mixer.update(0)
    scene.updateMatrixWorld(true)
    const pose = {}
    for (const side of sides) {
      const { wrist, grip, tip, ball } = joints[side]
      pose[side] = {
        wrist: xyz(wrist),
        grip: xyz(grip),
        tip: xyz(tip),
        ball: xyz(ball),
        handMatrix: wrist.matrixWorld.toArray(),
        gripMatrix: grip.matrixWorld.toArray(),
      }
    }
    action.stop()
    return pose
  }
}

const original = await replay('source', player.old)
const staged = await replay('../../../next', player.new)
const summary = {
  clipsSHA256: inputs.clipGLB,
  clips: lib.animations.length,
  rows: 0,
  activeHands: 0,
  maxPositionM: 0,
  maxDeltaM: 0,
  maxCSVErrorM: 0,
  corrections: {},
}
for (const clip of lib.animations) {
  const name = clip.name,
    m = contacts.markers[name],
    info = meta[name]
  assert.deepEqual(lib.parser.json.animations.find((a) => a.name === name).extras, info)
  assert.equal(m.seconds, info.markers.contact)
  if (info.markers.contact_oh != null) assert.equal(m.seconds, info.markers.contact_oh)
  assert(Math.abs(m.seconds * info.fps - m.frame) < 1e-6)
  assert.deepEqual(m.active, info.trailHands)
  summary.activeHands += m.active.length
  const old = original(clip, m.seconds),
    raw = staged(clip, m.seconds)
  for (const s of sides)
    for (const point of ['wrist', 'grip', 'tip', 'ball']) {
      const v = m[s][point],
        a = old[s][point],
        b = raw[s][point]
      const c = point === 'ball' ? a : [b[0], b[1] + m.lift, b[2]]
      const d = sub(b, a),
        e = sub(c, a)
      summary.maxPositionM = Math.max(
        summary.maxPositionM,
        distance(a, v.old),
        distance(b, v.raw),
        distance(c, v.preview)
      )
      summary.maxDeltaM = Math.max(
        summary.maxDeltaM,
        distance(d, v.rawDelta),
        distance(e, v.previewDelta),
        Math.abs(Math.hypot(...d) - v.rawDistance),
        Math.abs(Math.hypot(...e) - v.previewDistance)
      )
      const row = rows.find((r) => r[0] === name && r[3] === s && r[5] === point)
      assert.equal(+row[1], m.frame)
      assert.equal(+row[2], m.seconds)
      assert.equal(row[4], m.active.includes(s) ? 'True' : 'False')
      const expected = [...a, ...b, ...c, ...d, Math.hypot(...d), ...e, Math.hypot(...e)]
      assert.equal(row.length, expected.length + 6)
      summary.maxCSVErrorM = Math.max(summary.maxCSVErrorM, maxDiff(expected, row.slice(6).map(Number)))
      summary.rows++
    }
  if (!arms.cases[name]) continue
  const { frame, rotations } = arms.cases[name]
  assert.equal(frame, m.frame)
  assert.deepEqual(Object.keys(rotations).sort(), ['forearm_r', 'hand_r', 'upper_arm_r'])
  const patched = clip.clone()
  for (const [bone, q] of Object.entries(rotations)) {
    const track = patched.tracks.find((t) => t.name === bone + '.quaternion')
    assert.equal(q.length, 4)
    assert.equal(track.getValueSize(), 4)
    assert(Math.abs(track.times[frame] - m.seconds) < 1e-6)
    track.values.set(q, 4 * frame)
  }
  const fixed = staged(patched, m.seconds)
  assert.deepEqual(fixed.l, raw.l)
  const errors = {
    handM: distance(raw.r.wrist, fixed.r.wrist),
    gripM: distance(raw.r.grip, fixed.r.grip),
    tipM: distance(raw.r.tip, fixed.r.tip),
    handMatrix: maxDiff(raw.r.handMatrix, fixed.r.handMatrix),
    gripMatrix: maxDiff(raw.r.gripMatrix, fixed.r.gripMatrix),
  }
  assert(Math.max(...Object.values(errors)) < tolerance, name + ' failed marker preservation')
  const t = m.seconds + 0.5 / info.fps
  summary.corrections[name] = {
    frame,
    ...errors,
    gripShiftHalfFrameLaterM: distance(staged(clip, t).r.grip, staged(patched, t).r.grip),
  }
}
assert.equal(summary.clips, 28)
assert.equal(summary.rows, rows.length)
assert.equal(summary.rows, 224)
assert.deepEqual(Object.keys(summary.corrections).sort(), Object.keys(arms.cases).sort())
assert(Math.max(summary.maxPositionM, summary.maxDeltaM, summary.maxCSVErrorM) < tolerance)
console.log(JSON.stringify(summary, null, 2))
