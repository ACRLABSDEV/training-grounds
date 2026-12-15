import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as T from '../../../../app/node_modules/three/build/three.module.js'
import { GLTFLoader } from '../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js'

export { T }
export const trainer = fileURLToPath(new URL('../../../../', import.meta.url))
export const proof = join(trainer, 'gauntlet/rounds/r5/skeleton')
export const staged = join(trainer, 'art/next')
export const previous = join(trainer, 'gauntlet/rounds/r3/snap16/dist/assets')
export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
export const guardFile = join(trainer, 'art/lines/clips/guard.json')
export const guard = json(guardFile).gltfLocal
export const rigHash = '5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af'
export const proxyHash = 'c2ca822a6b84287c57656610a86eace4f7785b00279711ef3a5b830fc076f742'
export function save(name, data) {
  const path = join(proof, name)
  assert(!relative(proof, path).startsWith('..'))
  mkdirSync(dirname(path), { recursive: true })
  const round = (_, value) => typeof value === 'number' ? +value.toFixed(9) : value
  writeFileSync(path, Buffer.isBuffer(data) ? data : JSON.stringify(data, round, 2) + '\n')
}
export function fragments(dir, names) {
  if (existsSync(join(dir, 'manifest.json'))) return json(join(dir, 'manifest.json')).assets
  return Object.assign({}, ...names.map(name => json(join(dir, 'manifest.d', name + '.json')).assets))
}
export async function glb(path, inspectSource) {
  const loader = new GLTFLoader().register(() => ({
    name: 'geometry-only',
    loadMaterial: async () => new T.MeshBasicMaterial(),
  }))
  const bytes = readFileSync(path)
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', path)
  assert.equal(bytes.readUInt32LE(4), 2, path)
  assert.equal(bytes.readUInt32LE(8), bytes.length, path)
  const source = inspectSource?.(bytes)
  const result = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  result.scene.updateMatrixWorld(true)
  return { ...result, sha256: digest(bytes), bytes: bytes.length, source }
}
export function setGuard(root, pose = guard) {
  for (const [name, local] of Object.entries(pose)) {
    const bone = root.getObjectByName(name)
    bone.quaternion.fromArray(local.rotation)
    if (local.translation) bone.position.fromArray(local.translation)
  }
  root.updateMatrixWorld(true)
}
export function hold(root, clip, t) {
  assert(clip && t >= 0 && t <= clip.duration + 1e-5, 'Invalid held pose')
  const mixer = new T.AnimationMixer(root)
  const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  mixer.setTime(t)
  root.updateMatrixWorld(true)
  return () => { mixer.stopAllAction(); mixer.uncacheRoot(root) }
}
export async function assembled(dir, manifest, models) {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') &&
          existsSync(new URL(specifier + '.ts', context.parentURL))) return next(specifier + '.ts', context)
      return next(specifier, context)
    },
  })
  const { warrior } = await import('../../../../app/src/scene/warrior.ts').finally(() => hooks.deregister())
  const assets = {
    manifest,
    model: async key => models[key],
    rig: async () => json(join(dir, manifest.skeleton.path)),
    standins: () => assert.fail('Fallback actor requested'),
  }
  const slots = { ...manifest.warriorArmor.slots, ...manifest.weapons.slots }
  const gear = Object.entries(slots).map(([slot, { id }]) => ({ slot, id }))
  const scene = new T.Scene()
  const actor = await warrior({ scene, assets, loadout: { gear, twoHand: false, shield: false } })
  assert.equal(actor.standIn, false)
  assert.equal(actor.bones.size, 74)
  assert.equal(Object.keys(actor.sockets).length, 6)
  scene.updateMatrixWorld(true)
  return actor
}
