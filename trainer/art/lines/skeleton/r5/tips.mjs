import assert from 'node:assert/strict'
import { join } from 'node:path'
import { T, glb, hold, json, proof, save } from './scene.mjs'
import { handItems, itemProps } from '../../../../app/src/scene/warriorProps.ts'

const [label] = process.argv.slice(2)
assert(/^[a-z0-9_-]+$/i.test(label))
const folder = join(proof, '..', label, 'dist/assets')
const manifest = json(join(folder, 'manifest.json')).assets
const receipt = json(join(proof, label, 'check.json'))
const { shots } = json(join(proof, '..', 'stage', label, 'samples.json'))
const rig = json(join(folder, manifest.skeleton.path))
const { scene, animations, sha256 } = await glb(join(folder, manifest.warriorClips.path))
assert.equal(sha256, receipt.files[manifest.warriorClips.path])
const sockets = {}
const bones = Object.keys(Object.values(shots)[0].scene.bones)
assert.equal(bones.length, 74)
for (const [name, def] of Object.entries(rig.sockets)) {
  const socket = sockets[name] = new T.Group()
  socket.position.fromArray(def.position)
  socket.up.fromArray(def.up)
  socket.lookAt(new T.Vector3().fromArray(def.forward).add(socket.position))
  scene.add(socket)
  scene.getObjectByName(def.bone).attach(socket)
}
const library = new T.Group()
for (const [name, spec] of Object.entries(manifest.weapons.trails)) {
  const node = new T.Group()
  node.name = name
  const tip = new T.Group()
  tip.position.fromArray(spec.trail_tip)
  tip.name = 'trail_tip'
  node.add(tip)
  library.add(node)
}
for (const slot of ['mainHand', 'offHand']) {
  const def = manifest.weapons.slots[slot]
  sockets[def.socket].add(library.getObjectByName(def.model).clone())
}
itemProps(sockets.hand_r, library)
const equip = handItems(sockets.hand_r)
const report = {}
for (const [name, {scene: row}] of Object.entries(shots)) {
  const pose = row.poses?.warrior
  if (!pose) continue
  const { x, y, z } = row.player.position
  scene.position.set(x, y, z)
  scene.rotation.y = row.player.rotationY
  const prop = manifest.warriorClips.clips[pose.clip]?.prop
  const active = range => !!range && pose.seconds >= range[0] && pose.seconds < range[1]
  equip(active(prop?.hideWeapon), active(prop?.attach) ? pose.clip : undefined)
  const reset = hold(scene, animations.find(a => a.name === pose.clip), pose.seconds)
  const diff = (object, target) => object.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3().fromArray(target))
  const joints = bones.map(key => diff(scene.getObjectByName(key), row.bones[key]))
  const mounts = Object.keys(sockets).map(key => diff(sockets[key], row.sockets[key]))
  const result = report[name] = { pose, maxJointM: Math.max(...joints), maxSocketM: Math.max(...mounts) }
  for (const side of ['hand_l', 'hand_r']) {
    const tips = []
    sockets[side].traverseVisible(node => { if (node.name === 'trail_tip') tips.push(node) })
    assert.equal(tips.length, 1)
    const [tip] = tips
    const errorM = diff(tip, row.tips[side])
    result[side] = { model: tip.parent.name, local: tip.position.toArray(), errorM }
    if (side === 'hand_r' && active(prop?.attach)) assert.equal(tip.parent.name, pose.clip)
    assert(Math.max(result.maxJointM, result.maxSocketM, errorM) < 1e-6, name + ' transform mismatch')
  }
  reset()
}
assert(Object.keys(report).length > 0)
save(label + '/tips.json', report)
console.log(Object.keys(report).length, 'held poses verified')
