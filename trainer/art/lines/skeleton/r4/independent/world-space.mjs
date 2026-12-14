import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as T from '../../../../../app/node_modules/three/build/three.module.js'
import { GLTFLoader } from '../../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js'

const bytes = (path) => readFileSync(new URL('../' + path, import.meta.url))
const json = (path) => JSON.parse(bytes(path))
const load = async (path) => {
  const data = bytes(path)
  const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  return { ...gltf, hash: createHash('sha256').update(data).digest('hex') }
}
const vector = (a) => new T.Vector3().fromArray(a)
const pos = (node) => new T.Vector3().setFromMatrixPosition(node.matrixWorld)
const old = 'source',
  staged = '../../../next'
const evidence = json('checks/contract.json')
const offsets = json('checks/live/player.json').tipOffsets
const marker = json('checks/live/contacts.json')
const reach = json('checks/live/reach.json')
const clips = await load('tested/warrior_clips.glb')
assert.equal(clips.hash, marker.clipHash)
assert.equal(clips.hash, reach.clipHash)

async function rig(dir) {
  const { scene, hash } = await load(dir + '/warrior_rig.glb')
  const spec = json(dir + '/skeleton.json')
  const sockets = {},
    bones = {},
    meshes = []
  scene.traverse((obj) => {
    if (obj.isBone) bones[obj.name] = obj
    if (obj.isSkinnedMesh) meshes.push(obj)
  })
  assert.equal(Object.keys(bones).length, 74)
  assert.equal(meshes.length, 1)
  scene.updateMatrixWorld(true)
  for (const [n, k] of Object.entries(spec.sockets)) {
    const node = new T.Group()
    node.position.fromArray(k.position)
    node.up.fromArray(k.up)
    node.lookAt(vector(k.forward).add(node.position))
    scene.add(node)
    bones[k.bone].attach(node)
    sockets[n] = node
  }
  assert.equal(Object.keys(sockets).length, 6)
  return { scene, mesh: meshes[0], sockets, bones, hash }
}
function points(rig) {
  const { mesh } = rig,
    v = new T.Vector3()
  const a = new Float64Array(mesh.geometry.attributes.position.count * 3)
  for (let i = 0; i < a.length / 3; i++)
    mesh
      .getVertexPosition(i, v)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(a, 3 * i)
  return a
}
function verify(rig, z) {
  const { scene, sockets } = rig
  scene.position.set(0, 0, 0)
  scene.rotation.set(0, 0, 0)
  scene.updateMatrixWorld(true)
  const raw = points(rig)
  const local = Object.fromEntries(Object.entries(sockets).map(([k, node]) => [k, pos(node)]))
  scene.rotation.y = Math.PI
  scene.position.z = z
  scene.updateMatrixWorld(true)
  const transformed = points(rig)
  let maxVertexM = 0,
    maxSocketM = 0,
    minY = Infinity
  const expected = new T.Vector3(),
    actual = new T.Vector3()
  for (let i = 0; i < raw.length; i += 3) {
    expected.fromArray(raw, i).applyMatrix4(scene.matrixWorld)
    actual.fromArray(transformed, i)
    minY = Math.min(minY, actual.y)
    maxVertexM = Math.max(maxVertexM, expected.distanceTo(actual))
  }
  for (const [k, socket] of Object.entries(sockets)) {
    maxSocketM = Math.max(maxSocketM, local[k].applyMatrix4(scene.matrixWorld).distanceTo(pos(socket)))
  }
  assert(maxVertexM < 1e-5 && maxSocketM < 1e-5)
  return { vertices: raw.length / 3, sockets: 6, actorDistanceM: z, maxVertexM, maxSocketM, minY }
}
const base = await rig(old),
  next = await rig(staged)
assert.equal(base.hash, evidence.before['warrior_rig.glb'])
assert.equal(next.hash, evidence.after['warrior_rig.glb'])
const result = {
  sourceHash: base.hash,
  rigHash: next.hash,
  library: clips.hash,
  poses: { published: verify(base, 2.32), rest: verify(next, 2.38) },
  hands: {},
}
for (const name of ['guard', 'deep', 'oblique', 'oblique-test']) {
  const { gltfLocal, legIK } = json('checks/' + name + '.json')
  assert.equal(Object.keys(gltfLocal).length, 74)
  for (const [n, k] of Object.entries(gltfLocal)) {
    next.bones[n].quaternion.fromArray(k.rotation)
    if (k.translation) next.bones[n].position.fromArray(k.translation)
  }
  const info = verify(next, 2.38)
  assert(Math.abs(info.minY) < 1e-5)
  for (const s of ['r', 'l']) {
    const p = vector(legIK[s].ankle).applyMatrix4(next.scene.matrixWorld)
    info['ankleErrorM_' + s] = pos(next.bones['foot_' + s]).distanceTo(p)
    assert(info['ankleErrorM_' + s] < 1e-5)
  }
  result.poses[name] = info
}
const original = await rig(old),
  aimed = await rig(staged)
original.scene.rotation.y = aimed.scene.rotation.y = Math.PI
original.scene.position.z = 2.32
aimed.scene.position.z = 2.38
const mixer = [original, aimed].map((r) => new T.AnimationMixer(r.scene))
for (const [n, v] of Object.entries(reach.spacingDeltaMM['60'])) {
  const clip = clips.animations.find((c) => c.name === n)
  const actions = mixer.map((m) => {
    const a = m.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play()
    a.clampWhenFinished = a.paused = true
    a.time = v.frame / 30
    m.update(0)
    return a
  })
  aimed.bones.hips.position.y += v.lift
  for (const a of Object.values(v.active))
    for (const [k, q] of Object.entries(a.localXYZW)) aimed.bones[k].quaternion.fromArray(q)
  original.scene.updateMatrixWorld(true)
  aimed.scene.updateMatrixWorld(true)
  for (const s of Object.keys(v.active)) {
    const tip = offsets[s === 'r' ? 'mace' : 'axe']
    const errors = [[0, 0, 0], tip].map((pt) => {
      const [a, b] = [original, aimed].map((r) => vector(pt).applyMatrix4(r.sockets['hand_' + s].matrixWorld))
      return a.distanceTo(b)
    })
    result.hands[n + '_' + s] = { gripErrorM: errors[0], tipErrorM: errors[1] }
    assert(Math.max(...errors) < 1e-5)
  }
  for (const a of actions) a.stop()
}
assert.equal(Object.keys(result.hands).length, 15)
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
