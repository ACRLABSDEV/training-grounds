import { readFileSync } from "node:fs"
import { GLTFLoader } from "../../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"
import * as T from "../../../../../app/node_modules/three/build/three.module.js"

const [source, skeleton] = process.argv.slice(2)
const assets = readFileSync(source)
const loaded = await new GLTFLoader().parseAsync(assets.buffer.slice(assets.byteOffset, assets.byteOffset + assets.byteLength), "")
const rig = JSON.parse(readFileSync(skeleton))
const root = loaded.scene
const names = rig.bones.map(b => b.name)
const joints = names.map(name => root.getObjectByName(name))
const mounts = Object.entries(rig.sockets).filter(([key]) => ["back", "hand_l", "hand_r"].includes(key))
const sockets = mounts.map(([, frame]) => {
  const obj = new T.Group()
  obj.position.fromArray(frame.position)
  obj.up.fromArray(frame.up)
  obj.lookAt(new T.Vector3().fromArray(frame.forward).add(obj.position))
  root.add(obj)
  root.getObjectByName(frame.bone).attach(obj)
  return obj
})
const mixer = new T.AnimationMixer(root)
const clips = Object.fromEntries(loaded.animations.map(clip => [clip.name, clip]))
const transforms = () => {
  root.updateMatrixWorld(true)
  return [...joints, ...sockets].flatMap(obj => obj.matrixWorld.toArray())
}
const poses = JSON.parse(readFileSync(0, "utf8"))
let active = ""
let action
process.stdout.write(JSON.stringify({ names, mounts: mounts.map(([k]) => k), bind: transforms(), three: T.REVISION }) + "\n")
for (const [name, time] of poses) {
  const clip = clips[name]
  if (name !== active) {
    mixer.stopAllAction()
    action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play()
    action.paused = true
    action.setEffectiveWeight(1)
    active = name
  }
  action.time = T.MathUtils.clamp(time, 0, clip.duration)
  mixer.update(0)
  process.stdout.write(JSON.stringify(transforms()) + "\n")
}
