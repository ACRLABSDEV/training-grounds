import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { T, assembled, digest, glb, guard, guardFile, json, proxyHash, rigHash, save, staged, trainer } from './scene.mjs'

const [folder = staged, label, scope = 'all'] = process.argv.slice(2)
const dir = resolve(folder)
const parts = {
  skeleton: ['skeleton', 'warriorRig'],
  body: ['warriorBody'],
  armor: ['warriorArmor', 'weapons'],
  clips: ['warriorClips'],
  locomotion: ['warriorLocomotion'],
}
const all = scope === 'all'
const lines = all ? Object.keys(parts) : ['skeleton', ...scope.split(',')]
const manifest = {}
const files = {}
const models = {}
const check = { dir: relative(trainer, dir), complete: all, files, skins: {}, geometry: {}, tracks: {} }
const same = (actual, expected, msg) => assert.deepEqual([...actual].sort(), [...expected].sort(), msg)
const vector = v => new T.Vector3().fromArray(v)
const pos = node => new T.Vector3().setFromMatrixPosition(node.matrixWorld)
const max = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
const requiredLocomotion = 'prepull_idle walk run backpedal strafe_l strafe_r run_l run_r backpedal_l backpedal_r turn_l turn_r jump land charge intercept arrive walk_l walk_r walk_strafe_l walk_strafe_r walk_back walk_back_l walk_back_r'.split(' ')
const utility = 'pummel shield_bash mocking_blow spearing_strike disarm thunder_clap defensive_stance shield_block shield_wall retaliation sweeping_strikes last_stand taunt challenging_shout intimidating_shout demoralizing_shout piercing_howl'.split(' ')
const original = 'idle_combat idle_combat_2 idle_combat_3 attack_mh attack_mh_2 attack_mh_3 attack_oh attack_oh_2 attack_oh_3 heroic_strike bloodthirst execute overpower hamstring rend sunder_armor whirlwind battle_shout bloodrage berserker_rage death_wish reckless_swings recklessness battle_stance berserker_stance berserking potion dynamite'.split(' ')
check.guard = digest(readFileSync(guardFile))
assert.equal(check.guard, 'c7e14fb8792db8f79be7520fa2d0d4d02f01b11c16ff61c730d886b94ce46f3f', 'Shared guard changed')

const merged = !existsSync(join(dir, 'manifest.d'))
const publicAssets = existsSync(join(dir, 'manifest.json')) && json(join(dir, 'manifest.json')).assets
assert(!merged || publicAssets, 'Expected manifest.d or manifest.json')
for (const line of lines) {
  const keys = parts[line]
  assert(keys, 'Unknown fragment ' + line)
  if (merged) {
    for (const key of keys) manifest[key] = publicAssets[key]
  } else {
    const filename = 'manifest.d/' + line + '.json'
    const data = readFileSync(join(dir, filename))
    const { assets } = JSON.parse(data)
    same(Object.keys(assets), keys, filename + ' must only define its assigned assets')
    files[filename] = digest(data)
    Object.assign(manifest, assets)
  }
}
function sourceWeights(bytes) {
  const jsonEnd = 20 + bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8', 20, jsonEnd))
  assert.equal(bytes.toString('ascii', 16, 20), 'JSON')
  assert.equal(bytes.toString('ascii', jsonEnd + 4, jsonEnd + 7), 'BIN')
  assert.equal(jsonEnd + 8 + bytes.readUInt32LE(jsonEnd), bytes.length)
  assert.equal(gltf.buffers.length, 1)
  assert.equal(gltf.buffers[0].uri, undefined)
  for (const image of gltf.images ?? []) assert(image.uri === undefined && gltf.bufferViews[image.bufferView])
  let maxSourceWeightError = 0
  for (const mesh of gltf.meshes ?? []) for (const { attributes } of mesh.primitives) {
    if (attributes.WEIGHTS_0 === undefined) continue
    const accessor = gltf.accessors[attributes.WEIGHTS_0]
    const view = gltf.bufferViews[accessor.bufferView]
    const base = jsonEnd + 8 + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    assert.equal(accessor.type, 'VEC4')
    assert.equal(accessor.componentType, 5126)
    assert(!accessor.sparse && !accessor.normalized)
    for (let i = 0; i < accessor.count; i++) {
      let sum = 0
      for (let j = 0; j < 4; j++) {
        const w = bytes.readFloatLE(base + i * (view.byteStride ?? 16) + j * 4)
        assert(w >= 0 && w <= 1.00001, 'Invalid raw weight')
        sum += w
      }
      maxSourceWeightError = Math.max(maxSourceWeightError, Math.abs(sum - 1))
    }
  }
  assert(maxSourceWeightError < .0001, 'Non-unit weights before GLTFLoader normalization')
  return { maxSourceWeightError }
}
for (const [key, meta] of Object.entries(manifest)) {
  assert(meta?.path && meta.path === basename(meta.path) && !files[meta.path], 'Invalid or duplicate asset path for ' + key)
  if (!merged && publicAssets) {
    const { sha256, ...actual } = publicAssets[key]
    const { sha256: fragmentDigest, ...expected } = meta
    assert.deepEqual(actual, expected, 'Merged manifest differs from fragment for ' + key)
    if (sha256 && fragmentDigest) assert.equal(sha256, fragmentDigest, 'Inconsistent asset digest')
  }
  const path = join(dir, meta.path)
  const expectedDigest = meta.sha256 ?? publicAssets?.[key]?.sha256
  if (meta.skeletonSha256) assert.equal(meta.skeletonSha256, rigHash, key + ' pinned to stale rig')
  if (key === 'skeleton') {
    const data = readFileSync(path)
    assert.equal(data.length, meta.bytes)
    files[meta.path] = digest(data)
    assert.equal(files[meta.path], rigHash, 'Wrong generation of skeleton.json')
    if (expectedDigest) assert.equal(files[meta.path], expectedDigest, 'Stale skeleton digest')
    continue
  }
  const model = models[key] = await glb(path, sourceWeights)
  if (expectedDigest) assert.equal(expectedDigest, model.sha256, key + ' digest')
  assert.equal(model.bytes, meta.bytes, 'Stale byte count for ' + key)
  files[meta.path] = model.sha256
}
const rig = json(join(dir, manifest.skeleton.path))
const ref = models.warriorRig.scene
const names = rig.bones.map(b => b.name)
assert.equal(new Set(names).size, 74)
assert.equal(models.warriorRig.sha256, proxyHash)
assert.equal(manifest.skeleton.height, rig.height)
assert.deepEqual(manifest.skeleton.sockets, rig.sockets)
same(manifest.skeleton.bones, names, 'Skeleton joint names')
same(Object.keys(guard), names, 'Guard joints')
if (models.warriorArmor) assert.equal(manifest.warriorArmor.bodySha256, models.warriorBody.sha256, 'Armor fitted to different body')

async function frame(key, model) {
  const { scene, parser } = model
  const { skins, nodes } = parser.json
  assert.equal(skins.length, 1, key)
  const skin = skins[0]
  const order = skin.joints.map(i => nodes[i].name)
  same(order, names, key + ' joint set')
  same(manifest[key].bones, names, key + ' joint metadata')
  const inverse = await parser.getDependency('accessor', skin.inverseBindMatrices)
  assert.equal(inverse.count, 74)
  assert.equal(inverse.itemSize, 16)
  let endpoint = 0, worldMatrix = 0, inverseResidual = 0
  for (const bone of rig.bones) {
    const node = scene.getObjectByName(bone.name)
    assert(node?.isBone, key + '.' + bone.name)
    assert.equal(node.parent.isBone ? node.parent.name : null, bone.parent)
    const tail = new T.Vector3(0, vector(bone.tail).distanceTo(vector(bone.head)), 0).applyMatrix4(node.matrixWorld)
    endpoint = Math.max(endpoint, vector(bone.head).distanceTo(pos(node)), vector(bone.tail).distanceTo(tail))
    worldMatrix = Math.max(worldMatrix, max(node.matrixWorld.elements, ref.getObjectByName(bone.name).matrixWorld.elements))
    const bind = new T.Matrix4().fromArray(inverse.array, order.indexOf(bone.name) * 16)
    inverseResidual = Math.max(inverseResidual, max(bind.premultiply(node.matrixWorld).elements, new T.Matrix4().elements))
  }
  assert(endpoint < .00001 && worldMatrix < .00001 && inverseResidual < .00001,
    [key, 'rest/rig/inverse error', endpoint, worldMatrix, inverseResidual].join(' '))
  return { joints: order.length, endpoint, worldMatrix, inverseResidual }
}

function geometry(key, model) {
  const meta = manifest[key]
  let vertices = 0, triangles = 0, maxWeightError = 0
  model.scene.traverse(mesh => {
    if (!mesh.isMesh) return
    const { position, normal, skinWeight: w, skinIndex: j } = mesh.geometry.attributes
    assert(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
    const index = mesh.geometry.index
    if (index) assert(index.array.every(i => i < position.count))
    triangles += (index?.count ?? position.count) / 3
    vertices += position.count
    if (key === 'weapons') return
    assert(mesh.isSkinnedMesh && w.count === position.count && j.count === position.count)
    assert.equal(w.itemSize, 4)
    assert.equal(j.itemSize, 4)
    for (let i = 0; i < position.count; ++i) {
      let sum = 0
      for (let slot = 0; slot < 4; ++slot) {
        const weight = w.getComponent(i, slot), joint = j.getComponent(i, slot)
        assert(weight >= 0 && weight <= 1.00001 && joint >= 0 && joint < 74 && Number.isInteger(joint))
        sum += weight
      }
      maxWeightError = Math.max(maxWeightError, Math.abs(sum - 1))
    }
  })
  assert(maxWeightError < .0001, key + ' non-unit skin weights')
  assert.equal(triangles, meta.triangles, key + ' triangle count')
  for (const name of Object.keys(meta.objects)) assert(model.scene.getObjectByName(name), key + ' missing ' + name)
  return { triangles, vertices, maxWeightError, ...model.source }
}

function animations(key, model) {
  const meta = manifest[key]
  const clips = model.animations
  same(clips.map(a => a.name), Object.keys(meta.clipsSeconds), key + ' durations')
  same(clips.map(a => a.name), Object.keys(meta.clips), key + ' clip metadata')
  const expected = key === 'warriorClips'
    ? [...original, ...utility]
    : requiredLocomotion
  for (const name of expected) assert(Object.hasOwn(meta.clipsSeconds, name), key + ' missing ' + name)
  let tracks = 0, samples = 0, maxNormError = 0
  for (const clip of clips) {
    const name = clip.name
    assert(clip.validate() && clip.duration > 0 && Math.abs(meta.clipsSeconds[name] - clip.duration) < 1e-5, name + ' length')
    const expectedTracks = [...names.map(n => n + '.quaternion'), 'hips.position']
    same(clip.tracks.map(t => t.name), expectedTracks, name + ' target tracks')
    const data = meta.clips?.[name]
    assert(data && Math.abs(data.length - clip.duration) < 1e-5, name + ' metadata')
    assert.deepEqual(data.rootMotion, [0, 0, 0], name + ' baked root motion')
    if (key === 'warriorClips') {
      assert(data.markers.contact >= 0 && data.markers.contact <= clip.duration + 1e-5, name + ' contact')
    }
    for (const track of clip.tracks) {
      tracks++
      samples += track.times.length
      assert(track.values.every(Number.isFinite) && track.times.every(Number.isFinite))
      const cubic = track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline
      const dim = track.name === 'hips.position' ? 3 : 4
      const stride = cubic ? 3 * dim : dim
      assert.equal(track.getValueSize(), stride)
      for (let i = 0; i < track.times.length; ++i) {
        assert(!i || track.times[i] > track.times[i - 1])
        if (dim !== 4) continue
        const q = new T.Quaternion().fromArray(track.values, i * stride + (cubic ? dim : 0))
        maxNormError = Math.max(maxNormError, Math.abs(q.length() - 1))
      }
    }
  }
  assert(maxNormError < 1e-4, key + ' quaternion not normalized')
  return { clips: clips.length, tracks, samples, maxNormError }
}
for (const [key, model] of Object.entries(models)) {
  if (key !== 'weapons') check.skins[key] = await frame(key, model)
  if (['warriorClips', 'warriorLocomotion'].includes(key)) check.tracks[key] = animations(key, model)
  else check.geometry[key] = geometry(key, model)
}
if (models.warriorBody) {
  const regions = Object.values(manifest.warriorBody.regions).flat()
  same(regions, Object.keys(manifest.warriorBody.objects), 'body visibility groups')
}
if (models.weapons) {
  const { slots, trails, models: items } = manifest.weapons
  for (const item of new Set(Object.values(items))) assert(models.weapons.scene.getObjectByName(item), item)
  for (const [name, ends] of Object.entries(trails)) {
    const model = models.weapons.scene.getObjectByName(name)
    for (const [role, xyz] of Object.entries(ends)) {
      const marker = model.children.find(n => n.userData.role === role)
      assert(marker && marker.position.distanceTo(vector(xyz)) < 1e-5, name + '.' + role)
    }
  }
  for (const slot of Object.values(manifest.warriorArmor.slots)) {
    assert(models.warriorArmor.scene.getObjectByName(slot.mesh))
    for (const region of slot.hides) assert(manifest.warriorBody.regions[region], 'Missing region ' + region)
  }
  check.slots = Object.keys(slots).length + Object.keys(manifest.warriorArmor.slots).length
  assert.equal(check.slots, 17)
}
if (all) {
  const actor = await assembled(dir, manifest, models)
  const expected = [...models.warriorClips.animations, ...models.warriorLocomotion.animations]
  assert.equal(actor.clips.length, expected.length, 'Runtime omitted animation library')
  assert.equal(new Set(actor.clips.map(c => c.name)).size, expected.length, 'Animation name collision')
  for (const { socket, model } of Object.values(manifest.weapons.slots))
    assert(actor.sockets[socket].getObjectByName(model), 'No ' + model + ' mounted on ' + socket)
  const { exercise } = await import('./motion.mjs')
  check.motion = exercise(actor, manifest, guard)
}
if (label) save(label + '/check.json', check)
console.log(JSON.stringify({ ...check, motion: check.motion?.summary }, null, 2))
