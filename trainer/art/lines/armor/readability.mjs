import * as T from "../../../app/node_modules/three/build/three.module.js"
import {GLTFLoader} from "../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"
import {readFileSync,writeFileSync,mkdirSync,existsSync} from "node:fs"
import {createHash} from "node:crypto"
import {fileURLToPath} from "node:url"
import {execFileSync} from "node:child_process"
import {join,resolve} from "node:path"
import {layer,render,combine,analyze,write,alignment,labels} from "./r4/projection/raster.mjs"
import {cx,cy,w,h} from "./r4/projection/layout.mjs"

const here=fileURLToPath(new URL(".",import.meta.url))
const root=resolve(here,"../../..")
const name=process.argv[2]
if(!/^[a-zA-Z0-9-]+$/.test(name))throw Error("Expected pass name")
const run=join(root,"gauntlet/rounds/r5/armor",name)
const shield=process.argv.includes("--shield")
const dir=join(run,shield?"shield":"projection")
mkdirSync(dir,{recursive:true})
const info=JSON.parse(readFileSync(join(run,"input.json")))
const base=join(info.dist,"assets")
const read=n=>{
 const data=readFileSync(join(base,n))
 if(info.hashes[n]&&createHash("sha256").update(data).digest("hex")!==info.hashes[n])throw Error("Changed "+n)
 return data
}
const manifest=JSON.parse(read("manifest.json")).assets
const rig=JSON.parse(read("skeleton.json"))
const gear=manifest.warriorArmor
const loader=new GLTFLoader()
function mesh(key){
 const b=read(manifest[key].path)
 const size=b.readUInt32LE(12)
 const doc=JSON.parse(b.toString("utf8",20,20+size))
 for(const key of ["textures","samplers","images","extensionsUsed"])delete doc[key]
 doc.materials=doc.materials?.map(m=>({name:m.name}))
 const data=Buffer.from(JSON.stringify(doc))
 const n=(data.length+3)&~3
 const raw=Buffer.concat([b.subarray(0,20),data,Buffer.alloc(n-data.length,32),b.subarray(20+size)])
 raw.writeUInt32LE(raw.length,8)
 raw.writeUInt32LE(n,12)
 return loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),"")
}
const [body,armor,props,motion,target]=await Promise.all(["warriorBody","warriorArmor","weapons","warriorClips","target"].map(mesh))
const scene=body.scene
const bones=new Map()
scene.traverse(n=>{if(n.isBone)bones.set(n.name,n)})
armor.scene.traverse(n=>{
 if(!n.isSkinnedMesh)return
 const {bones:joints,boneInverses}=n.skeleton
 n.bind(new T.Skeleton(joints.map(j=>bones.get(j.name)),boneInverses),n.bindMatrix)
})
for(const n of armor.scene.children.slice())if(n.isBone)n.removeFromParent()
scene.add(armor.scene)
scene.updateMatrixWorld(true)
const equipped={}
for(const {socket,model} of Object.values(manifest.weapons.slots)){
 const {bone,position,forward,up}=rig.sockets[socket]
 const grip=new T.Group()
 grip.position.fromArray(position)
 grip.up.fromArray(up)
 grip.lookAt(grip.position.clone().add(new T.Vector3(...forward)))
 scene.add(grip)
 bones.get(bone).attach(grip)
 const obj=props.scene.getObjectByName(model)
 grip.add(obj)
 equipped[model]=obj
}
if(shield){
 const item=props.scene.getObjectByName("shield")
 equipped.axe.parent.add(item)
 equipped.axe=item
}
const active=[]
const hidden=new Set(Object.values(gear.slots).flatMap(s=>s.hides))
for(const [region,names] of Object.entries(manifest.warriorBody.regions)){
 if(hidden.has(region))continue
 for(const obj of names){
   const key=["Reef_Crest","Reef_Strands"].includes(obj)?"braid":["Reef_head","Reef_Ivory","Reef_Gaze","Reef_Features"].includes(obj)?"head":"body"
   active.push([scene.getObjectByName(obj),key])
 }
}
for(const [slot,entry] of Object.entries(gear.slots)){
 active.push([armor.scene.getObjectByName(entry.mesh),({back:"cape",head:"helm",hands:"gauntlet",shoulder:"shoulders"})[slot]||"armor"])
}
const legacy=process.argv.includes("--legacy")
scene.rotation.y=Math.PI
scene.position.z=2.32
const yaw=.415,pitch=.3855,fov=54
const height=rig.height*(legacy?1.36/2.12:.664)
const distance=rig.height*(legacy?25.35/2.12:12.65)
const focus=new T.Vector3(0,height,scene.position.z)
const camera=new T.PerspectiveCamera(fov,3456/2234,.08,130)
camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance).add(focus)
camera.lookAt(focus)
camera.updateMatrixWorld()
const view=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
const enemy=new T.AnimationMixer(target.scene)
enemy.clipAction(target.animations.find(a=>a.name==="idle")).play()
enemy.update(0)
if(!legacy&&target.scene.getObjectByName("mask"))target.scene.getObjectByName("mask").rotation.z+=Math.PI
target.scene.updateMatrixWorld(true)
const enemyLayer=layer()
render(enemyLayer,target.scene,view,"target")
const mixer=new T.AnimationMixer(scene)
const result={camera:{yaw,pitch,fov,height,distance},input:info.hashes,poses:{}}
const presets=[["idle_combat",.5],["attack_mh",.25],["attack_oh",.25],["whirlwind",.25],["whirlwind",.4],["sunder_armor",.25],["bloodthirst",.25],["execute",.3]]
const requests=presets.map(([clip,t])=>[clip,t,clip+"_"+String(Math.round(t*100)).padStart(3,"0"),true])
for(const [clip,v] of Object.entries(manifest.warriorClips.clips)){
 if(!v.trailHands?.length)continue
 for(let j=-3;j<=4;j++)requests.push([clip,v.markers.contact+j/30,clip+"_c"+j,j===0,j,v.trailHands])
}
for(const [clip,t,key,save,rel,hands] of requests){
 if(shield&&clip!=="shield_bash"&&clip!=="idle_combat")continue
 mixer.stopAllAction()
 const pose=mixer.clipAction(motion.animations.find(a=>a.name===clip))
 pose.reset().setLoop(T.LoopOnce,1).play()
 pose.paused=true
 pose.time=t
 mixer.update(0)
 scene.updateMatrixWorld(true)
 const layers={figure:layer(),target:enemyLayer}
 for(const [obj,kind] of active)render(layers.figure,obj,view,kind)
 for(const [part,obj] of Object.entries(equipped)){
   const useShield=shield&&part==="axe"
   const item=layers[part]=layer()
   render(item,obj,view,useShield?"ranged":part)
   if(useShield)for(let j=0;j<item.ids.length;j++)if(item.ids[j])item.ids[j]=labels.indexOf("axe")
 }
 layers.all=combine(...Object.values(layers))
 const stats=analyze(["head","helm","left","right","cape","gauntlet","ranged","mace","axe","mace_grip","axe_grip"],{...layers,mace_grip:layers.mace,axe_grip:layers.axe})
 const src=join(run,"play2x_"+key+".png")
 if(existsSync(src)){
   const img=execFileSync("magick",[src,"-crop",w+"x"+h+"+"+cx+"+"+cy,"+repage","-depth","8","rgb:-"])
   stats.alignment=alignment(img,layers.all)
 }
 if(save)write(layers.all.ids,join(dir,key+".png"),1)
 const silhouette=new Uint8Array(w*h)
 for(let i=0;i<silhouette.length;i++)silhouette[i]=layers.figure.ids[i]||layers.mace.ids[i]||layers.axe.ids[i]||layers.ranged.ids[i]?1:0
 if(save&&rel===undefined){
   writeFileSync(join(dir,key+".bin"),layers.all.ids)
   execFileSync("magick",["-size",w+"x"+h,"-depth","8","gray:-","-auto-level",join(dir,key+"_mask.png")],{input:silhouette})
 }
 const hips=bones.get("hips").getWorldPosition(new T.Vector3()).project(camera)
 const center=[(1+hips.x)*1728,(1-hips.y)*1117]
 const gapPx={}
 for(const part of ["mace","axe"]){
   if(!stats[part])continue
   const p=stats[part].centroid
   gapPx[part]=Math.round(Math.hypot(p[0]-center[0],p[1]-center[1])*10)/10
 }
 result.poses[key]={clip,time:t,rel,hands,offhand:shield?"shield":"axe",hips:center,centerGapPx:gapPx,...stats}
 if(save)console.log(key,"mace",stats.mace?.visible+"/"+stats.mace?.total,"axe",stats.axe?.visible+"/"+stats.axe?.total,"ground",stats.mace?.open,stats.axe?.open,"head",stats.gaps.maceHead?.overlap,stats.gaps.axeHead?.overlap)
}
writeFileSync(join(dir,"visibility.json"),JSON.stringify({...result,labels,crop:[cx,cy,w,h]},null,2)+"\n")
