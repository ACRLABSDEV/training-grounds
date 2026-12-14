import {registerHooks} from "node:module"
import {readFileSync,writeFileSync} from "node:fs"
import {createHash} from "node:crypto"
import {resolve,join} from "node:path"
import * as T from "../../../../../../app/node_modules/three/build/three.module.js"
import {GLTFLoader} from "../../../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"
import * as wasm from "../../../../../../engine-wasm/pkg/forever_trainer_engine.js"

const here=import.meta.dirname
const root=resolve(here,"../../../../../..")
const pub=join(root,"art/out")
const json=f=>JSON.parse(readFileSync(f))
const digest=b=>createHash("sha256").update(b).digest("hex")
const hashes={}
const loader=new GLTFLoader()
const manifest=Object.assign({},...["armor","clips","body","target"].map(k=>json(join(pub,"manifest.d",k+".json")).assets))
async function model(key){
 const raw=readFileSync(join(pub,manifest[key].path))
 hashes[key]=digest(raw)
 const end=20+raw.readUInt32LE(12)
 const spec=JSON.parse(raw.toString("utf8",20,end))
 if(spec.images?.length){
   for(const field of ["materials","textures","images","samplers"])delete spec[field]
   for(const mesh of spec.meshes)for(const primitive of mesh.primitives)delete primitive.material
   const str=JSON.stringify(spec)
   if(Buffer.byteLength(str)>end-20)throw Error("Scene metadata overflow")
   raw.fill(32,20,end)
   raw.write(str,20)
 }
 return loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),"")
}
registerHooks({resolve(id,ctx,next){
 const ts=ctx.parentURL?.includes("/app/src/")&&id.startsWith(".")&&!id.split("/").at(-1).includes(".")
 return next(ts?id+".ts":id,ctx)
}})
wasm.initSync({module:readFileSync(join(root,"engine-wasm/pkg/forever_trainer_engine_bg.wasm"))})
const {wrap}=await import("../../../../../../app/src/engine/wasmEngine.ts")
const {warrior}=await import("../../../../../../app/src/scene/warrior.ts")
const {animation}=await import("../../../../../../app/src/scene/animation.ts")
const {target}=await import("../../../../../../app/src/scene/target.ts")
hashes.playback=digest(readFileSync(join(root,"app/src/scene/animation.ts")))
const engine=wrap(wasm)
const profile=json(join(root,"profile/profile.json"))
const config=engine.defaultConfig("troll")
config.gear=profile.gear.trainer.filter(g=>g.id>0).map(({slot,id,enchant})=>({slot,id,enchant}))
config.talents=profile.talents.trainer.string
config.encounter.duration=24
config.encounter.variation=0
const scene=new T.Scene()
const setup={scene,assets:{manifest,model,rig:async()=>json(join(pub,"skeleton.json"))},loadout:{gear:config.gear,twoHand:false,shield:false}}
setup.warrior=await warrior(setup)
const player=animation(setup)
const dummy=await target({...setup,animation:player})
if(dummy.standIn||setup.warrior.standIn)throw Error("Stand-in")
const prop=setup.warrior.sockets.hand_r.getObjectByName("mace")
const skin=dummy.root.getObjectByProperty("isSkinnedMesh",true)
const session=engine.createSession(config,5,"autopilot")
const ready=session.snapshot()
session.start()
const dt=1/60
const rows=[]
const entries=[]
const names=new Set(["mh_white","heroic_strike","bloodthirst","execute","overpower","hamstring","rend","sunder_armor","whirlwind","whirlwind_mh"])
const snap=()=>({
  prop:prop.matrixWorld.toArray(),
  target:skin.skeleton.bones.map((bone,i)=>skin.matrixWorld.clone().multiply(skin.bindMatrixInverse).multiply(bone.matrixWorld).multiply(skin.skeleton.boneInverses[i]).multiply(skin.bindMatrix).toArray())
})
const start=-178
for(let f=start;f<1440;f++){
 const time=3+(f-1)*dt
 const events=f<1?[]:session.advance(dt)
 const snapshot=f<1?ready:session.snapshot()
 const frame={time,dt,snapshot,events:events.map(e=>({...e,contactTime:time})),frozen:false,hudVisible:true}
 player.update(frame)
 dummy.update(frame)
 scene.updateMatrixWorld(true)
 rows.push(snap())
 for(const e of player.contacts)if(e.kind==="damage"&&names.has(e.source)&&e.hand!=="off"&&e.outcome!=="tick"){
   const delay=Math.ceil((e.contactTime-time)/dt-1e-7)
   entries.push({source:e.source,hand:e.hand,frame:f+delay,delay,result:e.outcome,damage:e.amount})
 }
}
session.dispose()
for(const e of entries)e.states=rows.slice(e.frame-start-1,e.frame-start+3)
console.log(hashes)
console.table(entries.map(({states,...e})=>e))
writeFileSync(join(here,"play.json"),JSON.stringify({hashes,entries})+"\n")
