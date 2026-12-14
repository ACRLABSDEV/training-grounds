import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
import {AnimationMixer, LoopOnce, Quaternion, Vector3} from "../../../app/node_modules/three/build/three.module.js"
import {GLTFLoader} from "../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"

const root = new URL("../../out/", import.meta.url)
const loader = new GLTFLoader()
async function load(file) {
  const data = await readFile(new URL(file, root))
  return loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), "")
}
async function json(file) {
  return JSON.parse(await readFile(new URL(file, root)))
}
const {scene} = await load("warrior_rig.glb")
const library = await load(process.argv[2] ?? "warrior_clips.glb")
const {bones} = await json("skeleton.json")
const {clips} = (await json("manifest.d/clips.json")).assets.warriorClips
const actions = library.animations
const mixer = new AnimationMixer(scene)
const joint = name => scene.getObjectByName(name)
const position = name => joint(name).getWorldPosition(new Vector3())
const rotation = name => joint(name).getWorldQuaternion(new Quaternion())
const names = new Set(bones.map(b=>b.name))
const records = {}
const expected = "bloodthirst whirlwind execute heroic_strike overpower hamstring rend sunder_armor battle_shout bloodrage berserker_rage death_wish reckless_swings recklessness battle_stance berserker_stance potion dynamite berserking".split(" ")
for (const id of expected) assert.ok(clips[id]?.command, id)
for (const group of ["attack_mh", "attack_oh", "idle_combat"]) {
  assert.equal(actions.filter(a=>clips[a.name].group===group).length,3)
}
assert.equal(actions.length,28)
assert.equal(clips.idle_combat.loop,true)
assert.ok(clips.idle_combat.length>=4)
assert.equal(names.size,74)
for (const name of names) assert.ok(joint(name).isBone, name)
const stand = new Map()
let worst = 0, worstSpin = 0, keyDrift = 0, turn = 0, samples = 0
for (const clip of actions) {
  const name = clip.name
  const meta = clips[name]
  const n = Math.round(clip.duration*30)
  assert.equal(clip.tracks.length,75)
  assert.deepEqual(new Set(clip.tracks.map(t=>t.name.split(".")[0])), names)
  assert.ok(Math.abs(clip.duration-meta.length)<1e-6)
  assert.ok(clip.validate(), name)
  const action = mixer.clipAction(clip).reset().setLoop(LoopOnce,1).play()
  action.clampWhenFinished = true
  const anchors = {}
  let furthest = 0, previous, minHeight = Infinity, maxHeight = 0, sweep = 0
  for (let frame=0;frame<=n*4;frame++) {
    action.time = Math.min(clip.duration, frame/120)
    if (frame===n*4) action.time=clip.duration
    mixer.update(0)
    scene.updateMatrixWorld(true)
    samples++
    assert.ok(position("root").length()<1e-6)
    assert.ok(rotation("root").angleTo(new Quaternion())<1e-5)
    const forward = new Vector3(0,0,1).applyQuaternion(rotation("hips"))
    const angle = Math.atan2(forward.x,forward.z)
    if (previous!==undefined) sweep+=Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous))
    previous=angle
    if (frame===0||frame===n*4) {
      for (const id of names) {
        if (!stand.has(id)) stand.set(id, joint(id).matrixWorld.clone())
        const a = stand.get(id).elements
        assert.ok(joint(id).matrixWorld.elements.every((x,i)=>Math.abs(x-a[i])<2e-5),name+" "+id)
      }
    }
    minHeight=Math.min(minHeight,position("hips").y)
    maxHeight=Math.max(maxHeight,position("hips").y)
    let planted = 0
    for (const side of ["l","r"]) {
      const key = "foot_"+side
      for (const [start,end] of meta.plantWindows[key]) {
        if (frame<Math.round(start*120)||frame>Math.round(end*120)) continue
        planted++
        const p = position("toes_"+side)
        if (frame===Math.round(start*120)) anchors[key]=p
        const drift = anchors[key].distanceTo(p)
        if (frame%4===0) keyDrift = Math.max(keyDrift,drift)
        furthest = Math.max(furthest,drift)
      }
    }
    assert.ok(planted>0,name+" "+frame)
  }
  action.stop()
  if (name==="whirlwind") {
    worstSpin=furthest
    turn=sweep*180/Math.PI
  } else {
    worst=Math.max(worst,furthest)
  }
  records[name]={driftMM:furthest*1000,hipTravelCM:(maxHeight-minHeight)*100}
}
console.log(JSON.stringify({samples,turn,maximumKeyDriftMM:keyDrift*1000,maximumSubframeDriftMM:worst*1000,spinSubframeDriftMM:worstSpin*1000,records},null,2))
assert.ok(keyDrift<.00002)
assert.ok(Math.abs(turn-360)<1e-2)
assert.ok(worst<.003 && worstSpin<.010)
