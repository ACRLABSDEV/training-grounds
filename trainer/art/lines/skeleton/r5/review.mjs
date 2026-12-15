import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { T, assembled, fragments, glb, hold, json, proof, save } from './scene.mjs'
import { compare, deform, mask, montage } from './outline.mjs'
import { boundary, comparison } from './boundary.mjs'
import { handItems } from '../../../../app/src/scene/warriorProps.ts'

const [pass, shared, profile = 'full'] = process.argv.slice(2)
assert(/^[a-z0-9_-]+$/i.test(pass))
assert(profile === 'full' || shared && ['actions', 'centred'].includes(profile))
const folder = join(proof, pass)
const dir = shared ? join(proof, '..', pass, 'dist/assets') : join(folder, 'assets')
const manifest = fragments(dir, ['skeleton', 'body', 'armor', 'clips', 'locomotion'])
const models = {}
const data = shared ? json(join(dir, '../../freeze.json')) : json(join(folder, 'check.json'))
for (const key of ['warriorBody', 'warriorArmor', 'warriorClips', 'warriorLocomotion', 'weapons']) {
  models[key] = await glb(join(dir, manifest[key].path))
  const name = manifest[key].path
  assert.equal(models[key].sha256, shared ? data.outputs['dist/assets/' + name] : data.files[name])
}
const actor = await assembled(dir, manifest, models)
const equip = handItems(actor.sockets.hand_r)
const target = shared ? await glb(join(dir, manifest.target.path)) : null
if (target) {
  assert.equal(target.sha256, data.outputs['dist/assets/' + manifest.target.path])
  hold(target.scene, target.animations.find(clip => clip.name === 'idle'), 0)
}
const required = ['ready', 'charge', 'arrive', 'fight', 'results', 'idle', 'main']
if (profile !== 'centred') required.push('jump')
if (profile === 'full') required.push('land', 'guard', 'off', 'spin', 'side', 'back', 'front', 'close')
else required.push('potion', 'howl')
if (profile === 'centred') required.push('coincident', 'crossed', 'released', 'intercept')
const alias = {
  play2x_idle_combat_000: 'guard', play2x_idle_combat_050: 'idle', play2x_attack_mh_025: 'main',
  play2x_attack_oh_025: 'off', play2x_whirlwind_040: 'spin', warrior_front: 'front', warrior_side: 'side',
  warrior_back: 'back', warrior_close: 'close', spawn: 'ready', charge_0000: 'charge', charge_settled: 'arrive',
  play2x: 'fight', jump_apex: 'jump', results: 'results',
  side2x_potion: 'potion', back2x_piercing_howl: 'howl',
  coincident: 'coincident', crossed: 'crossed', released: 'released', intercept_0000: 'intercept',
}
const samples = readFileSync(shared ?? join(folder, 'drive.jsonl'), 'utf8').trim().split('\n')
  .filter(line => line.startsWith('{')).map(line => JSON.parse(line).value).filter(row => row?.name)
  .filter(row => !shared || required.includes(alias[row.name]))
  .map(row => !shared ? row : { ...row.scene, shot: row.name, name: alias[row.name], height: row.scene.rigHeight, phase: row.state.phase, t: row.scene.time, stats: row.stats })
assert.deepEqual(samples.map(row => row.name).sort(), required.filter(name => !shared || name !== 'land').sort(), 'Missing capture')
const metrics = {}
const vec = a => new T.Vector3().fromArray(a)
const diff = (a, node) => vec(a).distanceTo(new T.Vector3().setFromMatrixPosition(node.matrixWorld))
const empty = mask([], new T.PerspectiveCamera())
const tiles = []
for (const row of samples) {
  assert.equal(row.standIn, false, row.name + ' fallback model')
  assert.equal(row.height, 2.686635, row.name + ' wrong rig')
  assert.equal(Object.keys(row.sockets).length, 6)
  assert.equal(Object.keys(row.bones).length, 74)
  assert.deepEqual(row.clips.slice().sort(), actor.clips.map(c => c.name).sort())
  if (profile === 'centred') assert.equal(row.stats.glError, 0, row.name + ' WebGL error')
  const { x, y, z } = row.player.position
  const { direction, fov, aspect, position } = row.camera
  const camera = new T.PerspectiveCamera(fov, aspect, .08, 130)
  camera.position.fromArray(position)
  camera.lookAt(vec(direction).add(camera.position))
  camera.updateMatrixWorld()
  const screen = v => {
    const p = vec(v).project(camera)
    return [(p.x + 1) * 1728, (1 - p.y) * 1117]
  }
  const pose = row.poses?.warrior
  const info = metrics[row.name] = {
    phase: row.phase, time: row.t, position: row.player.position, target: row.target.position,
    height: row.height, joints: Object.keys(row.bones).length, clips: row.clips.length, pose, stats: row.stats,
    head: screen(row.sockets.head_top), pelvis: screen(row.bones.hips), pitch: row.camera.pitch,
    yaw: Math.atan2(-direction[0], -direction[2]), fov, distance: row.camera.distance,
  }
  if (!pose) continue
  actor.root.position.set(x, y, z)
  actor.root.rotation.y = row.player.rotationY
  const prop = manifest.warriorClips.clips[pose.clip]?.prop
  const active = range => !!range && pose.seconds >= range[0] && pose.seconds < range[1]
  equip(active(prop?.hideWeapon), active(prop?.attach) ? pose.clip : undefined)
  const reset = hold(actor.root, actor.clips.find(a => a.name === pose.clip), pose.seconds)
  const errors = {}
  for (const [name, node] of actor.bones) errors[name] = diff(row.bones[name], node)
  for (const [name, node] of Object.entries(actor.sockets)) errors['socket_' + name] = diff(row.sockets[name], node)
  for (const name of ['hand_l', 'hand_r']) {
    let tip
    actor.sockets[name].traverseVisible(node => { if (node.userData.role === 'trail_tip') tip = node })
    assert(tip, row.name + ' missing visible tip ' + name)
    if (name === 'hand_r' && active(prop?.attach)) {
      assert.equal(tip.userData.model, pose.clip)
      if (prop.mouthpiece) assert.deepEqual(tip.position.toArray(), prop.mouthpiece)
      info.prop = tip.userData.model
    }
    errors['tip_' + name] = diff(row.tips[name], tip)
  }
  info.maxError = Math.max(...Object.values(errors))
  info.worstPoint = Object.keys(errors).find(name => errors[name] === info.maxError)
  const layer = mask(deform(actor.root), camera)
  const { metrics: projection } = compare(layer, empty)
  if (target && row.shot.startsWith('play2x_')) {
    const p = row.target.position
    target.scene.position.set(p.x, p.y, p.z)
    target.scene.rotation.y = row.target.rotationY
    assert.equal(row.poses.target.clip, 'idle')
    assert.equal(row.poses.target.seconds, 0)
    const { pixels, metrics: overlap } = compare(layer, mask(deform(target.scene, true), camera))
    tiles.push(pixels)
    info.overlap = { behindHead: overlap.targetBehindHead, behindBody: overlap.targetBehindBody, behindEdge: overlap.targetBehindEdge,
      hidden: overlap.hidden, earEdge: overlap.earEdge, ivoryEdge: overlap.ivoryEdge, visible: overlap.count }
    info.boundary = boundary(join(dirname(shared), row.shot + '.png'), pixels)
  }
  info.projected3456 = {
    height: projection.height, width: projection.width, heightWidth: projection.heightWidth,
    heightShoulder: projection.heightShoulder, dressedHeads: projection.dressedHeads,
    lowGlove: projection.lowGlove, bounds: projection.bounds,
  }
  reset()
}
save(pass + '/runtime.json', metrics)
if (tiles.length) save(pass + '/labels.png', montage(tiles, tiles.length))
if (profile === 'centred') save(pass + '/matched.png', comparison(pass, metrics))
console.table(Object.entries(metrics).map(([name, m]) => ({
  name, phase: m.phase, t: +m.time.toFixed(3), y: +m.position.y.toFixed(3), z: +m.position.z.toFixed(3),
  error_mm: m.maxError == null ? '' : (m.maxError * 1000).toFixed(6), point: m.worstPoint ?? '',
  heads: m.projected3456?.dressedHeads.toFixed(3), ratio: m.projected3456?.heightWidth.toFixed(3),
})))
for (const [name, info] of Object.entries(metrics)) if (info.pose) assert(info.maxError < .00001, name + ' runtime transform mismatch')
assert.equal(metrics.results.phase, 'results')
assert(metrics.ready.position.z > metrics.arrive.position.z)
if (!shared) assert(metrics.ready.position.z > metrics.charge.position.z && metrics.charge.position.z > metrics.arrive.position.z)
if (required.includes('jump')) assert(metrics.jump.position.y > (metrics.land ?? metrics.ready).position.y)
assert.equal(metrics.idle.pose.clip, 'idle_combat')
assert(Math.abs(metrics.idle.pose.seconds - .5) < 1e-5)
