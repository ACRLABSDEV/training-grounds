import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as T from '../../../../app/node_modules/three/build/three.module.js'
import { GLTFLoader } from '../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js'

const source = fileURLToPath(new URL('./source/', import.meta.url))
const [
  oldDir = source,
  newDir = fileURLToPath(new URL('../../../next/', import.meta.url)),
  clipFile = join(source, 'warrior_clips.glb'),
  anchorsFile = join(source, 'armor.json'),
] = process.argv.slice(2)
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const vector = (a) => new T.Vector3().fromArray(a)
const loader = new GLTFLoader()
const hands = { r: 'mace', l: 'axe' }
const requiredClips = ['idle_combat', 'attack_mh', 'whirlwind', 'execute']
const sides = Object.keys(hands)
const xyz = (object) => new T.Vector3().setFromMatrixPosition(object.matrixWorld).toArray()
const fps = 30
const subdivisions = 4
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function load(path) {
  const bytes = readFileSync(path)
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    ''
  )
  return { ...gltf, sha256: digest(bytes) }
}

function tipPoints(path) {
  if (path.endsWith('.json')) {
    const { trails } = json(path).assets.weapons
    return Object.fromEntries(Object.values(hands).map((model) => [model, trails[model].trail_tip]))
  }
  const file = readFileSync(path)
  const { nodes } = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
  return Object.fromEntries(
    Object.values(hands).map((model) => {
      const anchor = nodes.find((node) => node.name === 'trail_tip' && node.extras?.model === model)
      assert(anchor && nodes.find((node) => node.name === model)?.children.includes(nodes.indexOf(anchor)))
      return [model, anchor.translation]
    })
  )
}

function attachments(scene, spec, tips) {
  const sockets = {}
  for (const side of sides) {
    const frame = spec.sockets['hand_' + side]
    assert.equal(frame.bone, 'weapon_' + side)
    const socket = new T.Group()
    socket.position.fromArray(frame.position)
    socket.up.fromArray(frame.up)
    socket.lookAt(vector(frame.forward).add(socket.position))
    scene.add(socket)
    scene.getObjectByName(frame.bone).attach(socket)
    const tip = new T.Object3D()
    tip.position.fromArray(tips[hands[side]])
    socket.add(tip)
    socket.updateWorldMatrix(true, true)
    assert(vector(xyz(socket)).distanceTo(vector(frame.position)) < 1e-5)
    sockets[side] = { socket, tip }
  }
  return sockets
}

function soles(mesh) {
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes
  const groups = { l: [], r: [] }
  const labels = mesh.skeleton.bones.map((bone) => /^(?:foot|toes|toe_0[123])_([lr])$/.exec(bone.name)?.[1])
  for (let i = 0; i < position.count; ++i) {
    const weights = { l: 0, r: 0 }
    for (let slot = 0; slot < 4; ++slot) {
      const side = labels[skinIndex.getComponent(i, slot)]
      if (side) weights[side] += skinWeight.getComponent(i, slot)
    }
    for (const side of sides) if (weights[side] > 0.5) groups[side].push(i)
  }
  const point = new T.Vector3()
  return (side) => {
    let minimum = Infinity
    for (const i of groups[side]) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
      minimum = Math.min(minimum, point.y)
    }
    assert(Number.isFinite(minimum), 'No valid skinned foot vertices for ' + side)
    return minimum
  }
}

function bindings(clip, bones, lastFrame) {
  const names = new Set([...bones.keys()].map((name) => name + '.quaternion'))
  names.add('hips.position')
  assert.equal(clip.tracks.length, 75, clip.name)
  assert(clip.validate(), clip.name)
  const checks = clip.tracks.map((track) => {
    assert(names.delete(track.name), clip.name + ' unexpected track ' + track.name)
    const [name, property] = track.name.split('.')
    const actual = bones.get(name)[property]
    const width = property === 'position' ? 3 : 4
    const cubic = !!track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline
    const stride = cubic ? 3 * width : width
    assert.equal(track.getValueSize(), stride)
    assert.equal(track.times.length, lastFrame + 1)
    assert(track.times.every((time, i) => Math.abs(time * fps - i) < 1e-4))
    return (frame) => {
      const start = frame * stride + (cubic ? width : 0)
      const sign =
        width === 4 &&
        actual.x * track.values[start] +
          actual.y * track.values[start + 1] +
          actual.z * track.values[start + 2] +
          actual.w * track.values[start + 3] <
          0
          ? -1
          : 1
      let error = 0
      for (let k = 0; k < width; ++k) {
        error = Math.max(error, Math.abs(actual['xyzw'[k]] - sign * track.values[start + k]))
      }
      return error
    }
  })
  assert.equal(names.size, 0)
  return checks
}

function keyframe(seconds) {
  const value = seconds * fps
  assert(Math.abs(value - Math.round(value)) < 1e-5)
  return Math.round(value)
}

async function verify(dir, library, tips, baseline) {
  const rig = await load(join(dir, 'warrior_rig.glb'))
  const { scene } = rig
  const specBytes = readFileSync(join(dir, 'skeleton.json'))
  const spec = JSON.parse(specBytes)
  assert.equal(spec.up, '+Y')
  assert.equal(spec.forward, '+Z')
  assert.equal(spec.bones.length, 74)
  const meshList = []
  const bones = new Map()
  scene.traverse((node) => {
    if (node.isSkinnedMesh) meshList.push(node)
    if (node.isBone) bones.set(node.name, node)
  })
  assert.equal(bones.size, 74)
  assert.equal(meshList.length, 1)
  const mesh = meshList[0]
  assert.deepEqual(
    mesh.skeleton.bones.map((b) => b.name),
    library.parser.json.skins[0].joints.map((i) => library.parser.json.nodes[i].name)
  )
  scene.updateMatrixWorld(true)
  for (const bone of spec.bones) {
    const obj = bones.get(bone.name)
    assert(obj, 'Missing ' + bone.name)
    assert.equal(obj.parent.isBone ? obj.parent.name : null, bone.parent)
    assert(vector(xyz(obj)).distanceTo(vector(bone.head)) < 1e-5, 'Rest head ' + bone.name)
  }
  const sockets = attachments(scene, spec, tips)
  const soleY = soles(mesh)
  const restSoleY = { r: soleY('r'), l: soleY('l') }
  const ball = (side) => new T.Vector3().setFromMatrixPosition(bones.get('toes_' + side).matrixWorld)
  const restBallY = { r: ball('r').y, l: ball('l').y }
  const mixer = new T.AnimationMixer(scene)
  const summary = {
    rigSHA256: rig.sha256,
    skeletonSHA256: digest(specBytes),
    bones: bones.size,
    clips: library.animations.length,
    tracksBound: 0,
    keyFrames: 0,
    samples: 0,
    maxKeyError: 0,
    maxKeyDrift: 0,
    maxPlantDrift: 0,
    minBallOffsetY: Infinity,
    maxBallOffsetY: -Infinity,
    restSoleY,
    restBallY,
    markers: {},
    checks: {},
  }
  const libraryMetadata = new Map(library.parser.json.animations.map((clip) => [clip.name, clip.extras]))
  assert.equal(libraryMetadata.size, 28)
  for (const clip of library.animations) {
    const meta = libraryMetadata.get(clip.name)
    assert.equal(meta.fps, fps)
    assert(Math.abs(meta.length - clip.duration) < 1e-6)
    assert.deepEqual(meta, baseline[clip.name])
    const last = keyframe(meta.length)
    const markerFrame = keyframe(meta.markers.contact)
    assert(markerFrame >= 0 && markerFrame <= last)
    if (clip.name === 'whirlwind') assert.equal(keyframe(meta.markers.contact_oh), markerFrame)
    const windows = Object.fromEntries(
      sides.map((s) => [
        s,
        meta.plantWindows['foot_' + s].map((pair) => pair.map((t) => keyframe(t) * subdivisions)),
      ])
    )
    const checks = bindings(clip, bones, last)
    const action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play()
    action.clampWhenFinished = action.paused = true
    const plants = {}
    const stats = {
      tracks: checks.length,
      maxKeyError: 0,
      maxKeyDrift: 0,
      maxPlantDrift: 0,
      minBallOffsetY: Infinity,
      maxBallOffsetY: -Infinity,
    }
    for (let tick = 0; tick <= last * subdivisions; ++tick) {
      action.time = tick === last * subdivisions ? clip.duration : tick / (fps * subdivisions)
      mixer.update(0)
      scene.updateMatrixWorld(true)
      summary.samples++
      const keyed = tick % subdivisions === 0
      if (keyed) {
        summary.keyFrames++
        for (const check of checks)
          stats.maxKeyError = Math.max(stats.maxKeyError, check(tick / subdivisions))
      }
      assert(
        bones.get('root').position.length() < 1e-6 && Math.abs(bones.get('root').quaternion.w - 1) < 1e-6
      )
      for (const bone of bones.values()) assert(bone.matrixWorld.elements.every(Number.isFinite))
      const planted = []
      for (const side of sides) {
        for (const [start, end] of windows[side]) {
          if (tick < start || tick > end) continue
          planted.push(side)
          const point = ball(side)
          if (tick === start) plants[side] = point
          const drift = point.distanceTo(plants[side])
          if (keyed) stats.maxKeyDrift = Math.max(stats.maxKeyDrift, drift)
          stats.maxPlantDrift = Math.max(stats.maxPlantDrift, drift)
          const vertical = point.y - restBallY[side]
          stats.minBallOffsetY = Math.min(stats.minBallOffsetY, vertical)
          stats.maxBallOffsetY = Math.max(stats.maxBallOffsetY, vertical)
        }
      }
      assert(planted.length, clip.name + ' missing plant at ' + action.time)
      if (tick === markerFrame * subdivisions) {
        const marker = {
          frame: markerFrame,
          time: meta.markers.contact,
          active: meta.trailHands,
          hips: xyz(bones.get('hips')),
          planted,
        }
        for (const side of sides) {
          const { socket, tip } = sockets[side]
          marker[side] = {
            wrist: xyz(bones.get('hand_' + side)),
            grip: xyz(socket),
            tip: xyz(tip),
            ball: ball(side).toArray(),
            soleY: soleY(side),
          }
        }
        summary.markers[clip.name] = marker
      }
    }
    action.stop()
    assert(stats.maxKeyError < 2e-5, clip.name + ' bad local pose ' + stats.maxKeyError)
    summary.tracksBound += checks.length
    summary.checks[clip.name] = stats
    for (const k of ['maxKeyError', 'maxKeyDrift', 'maxPlantDrift', 'maxBallOffsetY']) {
      summary[k] = Math.max(summary[k], stats[k])
    }
    summary.minBallOffsetY = Math.min(summary.minBallOffsetY, stats.minBallOffsetY)
  }
  assert.equal(summary.clips, 28)
  const frames = Object.values(baseline).reduce((n, clip) => n + keyframe(clip.length), 0)
  assert.equal(summary.keyFrames, frames + 28)
  assert.equal(summary.samples, frames * subdivisions + 28)
  assert.equal(summary.tracksBound, 2100)
  assert.equal(Object.keys(summary.markers).length, 28)
  for (const name of requiredClips) assert(name in summary.markers)
  return summary
}

const library = await load(clipFile)
assert.equal(library.animations.length, 28, 'Expected all 28 published animation clips')
const tips = tipPoints(anchorsFile)
const metadata = [
  join(dirname(clipFile), 'clips.json'),
  join(dirname(clipFile), 'manifest.d', 'clips.json'),
].find(existsSync)
assert(metadata)
const baseline = json(metadata).assets.warriorClips.clips
const result = {
  units: 'meters',
  up: '+Y',
  forward: '+Z',
  actorRotation: 0,
  clipsSHA256: library.sha256,
  samplesPerSecond: fps * subdivisions,
  tipOffsets: tips,
  old: await verify(oldDir, library, tips, baseline),
  new: await verify(newDir, library, tips, baseline),
}
assert(result.old.maxKeyDrift < 0.00002, 'Published foot plant regression')
result.subframeDriftOver10mm = Object.entries(result.old.checks)
  .filter(([, c]) => c.maxPlantDrift >= 0.01)
  .map(([name]) => name)
if (result.subframeDriftOver10mm.length)
  process.stderr.write(
    'Published subframe drift exceeds 10 mm on ' + result.subframeDriftOver10mm.join(', ') + '\n'
  )
if (result.old.rigSHA256 === result.new.rigSHA256 && result.old.skeletonSHA256 === result.new.skeletonSHA256)
  assert.deepEqual(result.old, result.new)
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
