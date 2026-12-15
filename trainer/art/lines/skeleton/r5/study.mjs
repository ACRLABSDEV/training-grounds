import assert from 'node:assert/strict'
import { join, relative, resolve } from 'node:path'
import { T, assembled, fragments, glb, guard, hold, json, previous, proxyHash, save, setGuard, staged, trainer } from './scene.mjs'
import { compare, deform, legend, mask, montage, play } from './outline.mjs'

const [name = 'guard', mode = 'proxy', dir = staged, targetFile = join(previous, 'target.glb'), poseFile] = process.argv.slice(2)
const library = resolve(dir)
const target = await glb(targetFile)
target.scene.position.z = -2.32
const live = !!target.scene.getObjectByName('bearing')
hold(target.scene, target.animations.find(a => a.name === 'idle'), live ? 0 : .5)
if (live) {
  const node = target.scene.getObjectByName('mask')
  const pivot = new T.Group()
  node.parent.add(pivot)
  pivot.add(node)
  pivot.rotation.z = Math.PI
}
const frames = []
const inputs = { target: target.sha256 }
const targetGeometry = deform(target.scene, true)
if (mode === 'proxy' || mode === 'body') {
  const model = await glb(join(library, mode === 'proxy' ? 'warrior_rig.glb' : 'warrior_body.glb'))
  if (mode === 'proxy') assert.equal(model.sha256, proxyHash)
  inputs[mode] = model.sha256
  model.scene.rotation.y = Math.PI
  inputs.guard = poseFile ? json(poseFile).gltfLocal : guard
  setGuard(model.scene, inputs.guard)
  frames.push(['guard', deform(model.scene)])
} else {
  assert(['guard', 'dressed'].includes(mode))
  const manifest = fragments(library, mode === 'guard' ? ['skeleton', 'body', 'armor'] : ['skeleton', 'body', 'armor', 'clips', 'locomotion'])
  const models = {}
  for (const key of ['warriorBody', 'warriorArmor', 'warriorClips', 'weapons', 'warriorLocomotion']) {
    if (!manifest[key]) continue
    models[key] = await glb(join(library, manifest[key].path))
    inputs[key] = models[key].sha256
  }
  if (mode === 'guard') {
    manifest.warriorClips = {}
    models.warriorClips = { animations: [new T.AnimationClip('diagnostic-guard', 1, [])] }
  }
  const actor = await assembled(library, manifest, models)
  if (mode === 'guard') {
    const pose = poseFile ? json(poseFile).gltfLocal : guard
    assert(pose)
    inputs.guard = pose
    setGuard(actor.root, pose)
    frames.push(['guard', deform(actor.root)])
  }
  const clips = [...models.warriorClips.animations, ...models.warriorLocomotion?.animations ?? []]
  for (const [clip, time] of [['idle_combat', .5], ['attack_mh', .25], ['attack_oh', .25], ['whirlwind', .4], ['prepull_idle', .5], ['run', .2]]) {
    const animation = clips.find(a => a.name === clip)
    if (!animation) continue
    const reset = hold(actor.root, animation, time)
    frames.push([clip + '@' + time, deform(actor.root)])
    reset()
  }
}
const settings = { pitch: .3855, distance: live ? 12.65 * 2.686635 : 34, height: live ? .664 * 2.686635 : 1.78, fov: 54 }
const yaws = [0, .25, .415, .53, .65, .78, -.18, -.25, -.415, -.53, -.65, -.78]
const data = { mode, library: relative(trainer, library), inputs, settings, legend, yaws, poses: {} }
const targets = yaws.map(yaw => mask(targetGeometry, play({ ...settings, yaw })))
for (const [pose, shape] of frames) {
  const row = []
  data.poses[pose] = yaws.map((yaw, i) => {
    const { metrics, pixels } = compare(mask(shape, play({ ...settings, yaw })), targets[i])
    row.push(pixels)
    return { yaw, ...metrics }
  })
  console.table(data.poses[pose].map(m => Object.fromEntries(
    Object.entries({ pose, yaw: m.yaw, H: m.height, W: m.width, HW: m.heightWidth, plates: m.heightShoulder,
      heads: m.dressedHeads, glove: m.lowGlove, headOverlap: m.targetBehindHead, edgeOverlap: m.targetBehindEdge, ears:m.earEdge })
      .map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])
  )))
  save(name + '/' + pose + '.png', montage(row, 3))
}
save(name + '/projections.json', data)
