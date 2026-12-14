import * as T from "../../../../../app/node_modules/three/build/three.module.js"
import {GLTFLoader} from "../../../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"
import {readFileSync,writeFileSync,mkdirSync,existsSync} from "node:fs"
import {createHash} from "node:crypto"
import {fileURLToPath} from "node:url"
import {resolve,join} from "node:path"
import {writeBoxes} from "./boxes.mjs"


const here=fileURLToPath(new URL(".",import.meta.url))
const root=resolve(here,"../../../../..")
const pub=join(root,"art/out")
const r3=join(root,"gauntlet/rounds/r3/snap10/dist/assets")
const arg=process.argv[2]||"base"
if(!/^[a-z0-9_-]+$/.test(arg)) throw Error("Expected one folder name")
const dir=join(here,arg)
mkdirSync(dir,{recursive:true})
const flags=process.argv.slice(3)
const assets=arg==="base"||flags.includes("--old-armor")?r3:pub
const saved=join(here,"../runs",arg)
const clips=arg==="base"||flags.includes("--old-pose")?r3:existsSync(join(saved,"warrior_clips.glb"))?saved:pub
const world=arg==="base"||flags.includes("--old-world")?r3:pub
const rig=JSON.parse(readFileSync(join(world,"skeleton.json")))
const hashes={}
const drive=join(root,".eyes/results",arg,"drive.out")
const expected=existsSync(drive)?readFileSync(drive,"utf8").trim().split("\n").filter(s=>s.startsWith("{")).map(l=>JSON.parse(l).value).find(m=>m&&m["warrior_clips.glb"]):null
if(arg!=="base"&&!expected)console.warn("No matching capture hashes. Geometry only for "+arg)
const preview=Object.fromEntries(["axe","mace"].flatMap(k=>{
 const input=flags.find(v=>v.startsWith("--"+k+"="))
 if(!input)return []
 const v=input.split("=")[1].split(",").map(Number)
 if(v.length!==3||!v.every(Number.isFinite))throw Error("Use --"+k+"=x,y,z with degrees")
 return [[k,v]]
}))
if((arg==="base"||expected)&&Object.keys(preview).length)throw Error("Use a separate folder for angle previews")
function check(key,raw){
 hashes[key]=createHash("sha256").update(raw).digest("hex")
 if(expected?.[key]&&expected[key]!==hashes[key])throw Error("Capture mismatch "+key+" "+expected[key]+" vs "+hashes[key])
}
check("skeleton.json",readFileSync(join(world,"skeleton.json")))

const loader=new GLTFLoader()
function glb(path){
 const raw=readFileSync(path)
 const key=path.split("/").at(-1)
 check(key,raw)
 const jl=raw.readUInt32LE(12)
 const doc=JSON.parse(raw.toString("utf8",20,20+jl))
 delete doc.textures
 delete doc.images
 delete doc.samplers
 delete doc.extensionsUsed
 for(const m of doc.materials??[]) for(const k in m) if(k!=="name") delete m[k]
 const json=Buffer.from(JSON.stringify(doc))
 const len=(json.length+3)&~3
 const out=new Uint8Array(20+len+raw.length-20-jl)
 out.set(raw.subarray(0,20))
 out.set(json,20)
 out.fill(32,20+json.length,20+len)
 out.set(raw.subarray(20+jl),20+len)
 const view=new DataView(out.buffer)
 view.setUint32(8,out.length,true)
 view.setUint32(12,len,true)
 return loader.parseAsync(out.buffer,"")
}
const W=3456,H=2234
const size=rig.height/2.12
const focus=new T.Vector3(0,1.36*size,2.32)
const smooth=T.MathUtils.smoothstep
const yaw=.415
const pitch=Math.max(.3855,T.MathUtils.lerp(-1.25,.5*size,smooth(Math.cos(yaw),.8,.96)))
const cam=new T.PerspectiveCamera(54,W/H,.08,130)
cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(25.35*size).add(focus)
cam.lookAt(focus)
cam.updateMatrixWorld()
const [model,body]=await Promise.all([glb(join(clips,"warrior_clips.glb")),glb(join(world,"warrior_body.glb"))])
const scene=body.scene
const grips={}
scene.updateMatrixWorld(true)
for(const name of ["hand_r","hand_l","back"]){
 const {bone,position,forward,up}=rig.sockets[name]
 const grip=new T.Group()
 grip.position.fromArray(position)
 grip.up.fromArray(up)
 grip.lookAt(new T.Vector3(...forward).add(grip.position))
 scene.add(grip)
 scene.getObjectByName(bone).attach(grip)
 grips[name]=grip
}
scene.rotation.y=Math.PI
scene.position.z=2.32
const mixer=new T.AnimationMixer(scene)
const poses={}
const picture=await (await import('./raster.mjs')).prepare({root,pub,world,assets,dir,glb,scene,grips,cam,arg,preview,verified:arg==="base"||Boolean(expected)})
writeFileSync(join(dir,"sha256.json"),JSON.stringify(hashes,null,2)+"\n")
const plans=[["idle_combat",.50],["attack_mh",.25],["attack_oh",.25],["idle_combat_2",.5],["whirlwind",.25],["whirlwind",.40],["heroic_strike",.25],["execute",.30],["bloodthirst",.25],["attack_mh_2",.25],["sunder_armor",.25]]
function project(v){
 v.project(cam)
 return [(1+v.x)*W/2,(1-v.y)*H/2]
}
function format(p){ return p.map(x=>+x.toFixed(2)) }
function point(obj,v=[0,0,0]){return project(new T.Vector3(...v).applyMatrix4(obj.matrixWorld))}
function diff(u,v){return u.map((x,i)=>x-v[i])}
function axes(grip){
 const p=point(grip)
 const projection=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(grip.matrixWorld).toArray()
 return {projection,origin:format(p),...Object.fromEntries(["X","Y","Z"].map((a,i)=>[a,format(diff(point(grip,[0,1,2].map(j=>+(i===j))),p))])),oldCenter:format(point(grip,[0,0,.665]))}
}
for(const [name,t] of flags.includes("--all")?plans:plans.slice(0,3)){
 const c=model.animations.find(c=>c.name===name)
 const pose=name+"_"+String(Math.round(100*t)).padStart(3,"0")
 mixer.stopAllAction()
 const a=mixer.clipAction(c)
 a.reset().setLoop(T.LoopOnce,1).play()
 a.paused=true
 a.time=t
 mixer.update(0)
 scene.updateMatrixWorld(true)
 const joints=Object.fromEntries(["head","pauldron_l","pauldron_r","upper_arm_l","upper_arm_r","spine_04","hips"].map(k=>[k,format(point(scene.getObjectByName(k)))]))
 const sockets=Object.fromEntries(Object.entries(grips).map(([k,v])=>[k,axes(v)]))
 poses[pose]={joints,sockets}
 poses[pose].pixels=picture(pose,poses[pose])
 if(Object.keys(poses).length<=3) console.log(pose,JSON.stringify(Object.fromEntries(["helm","left","right","mace","axe","ranged"].map(k=>{const item=poses[pose].pixels[k];return [k,item&&[item.centroid,item.visible,item.total,item.open]]}))))
}
writeBoxes(dir,poses)
for(const p of Object.values(poses))delete p.pixels.boxParts
writeFileSync(join(dir,"centers.json"),JSON.stringify(poses,null,2)+"\n")
writeFileSync(join(dir,"table.md"),(await import("./table.mjs")).table(poses,hashes,arg,flags))
