import * as T from "../../../../../app/node_modules/three/build/three.module.js"
import {readFileSync,writeFileSync,existsSync} from "node:fs"
import {join} from "node:path"
import {execFileSync} from "node:child_process"
import {cx,cy,w,h,N} from "./layout.mjs"
import {boxParts} from "./boxes.mjs"
const colors={
 background:"17191d",target:"4d4850",body:"85959a",head:"978147",helm:"ffe059",
 right:"8bb2f2",left:"8bb2f2",cape:"6e447b",ranged:"ff93ca",
 armor:"6f7c9e",gauntlet:"95beab",mace_grip:"ba5a23",axe_grip:"21677e",mace:"ff7d3b",axe:"3ad9ff",braid:"935c50"
}
const labels=Object.keys(colors)
const rgb=Object.values(colors).map(hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)))
const parts=["scene / background"]
export { layer, render, combine, analyze, write, alignment, labels }
function layer(){
 return {ids:new Uint8Array(N),parts:new Uint16Array(N),z:new Float64Array(N).fill(100)}
}
function vertex(clip,v,xyz,i){
 v.applyMatrix4(clip)
 xyz[i*3]=(1+v.x)*1728-cx
 xyz[i*3+1]=(1-v.y)*1117-cy
 xyz[i*3+2]=v.z
}
function tri(layer,p,ai,bi,ci,key,part){
 const a=ai*3,b=bi*3,c=ci*3
 const x0=p[a],y0=p[a+1],x1=p[b],y1=p[b+1],x2=p[c],y2=p[c+1]
 const xmin=Math.max(0,Math.ceil(Math.min(x0,x1,x2)-.5)),xmax=Math.min(w-1,Math.floor(Math.max(x0,x1,x2)-.5))
 const ymin=Math.max(0,Math.ceil(Math.min(y0,y1,y2)-.5)),ymax=Math.min(h-1,Math.floor(Math.max(y0,y1,y2)-.5))
 if(xmin>xmax||ymin>ymax)return
 const d=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
 if(Math.abs(d)<1e-8)return
 for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
   const u=((x+.5-x0)*(y2-y0)-(x2-x0)*(y+.5-y0))/d
   const v=((x1-x0)*(y+.5-y0)-(x+.5-x0)*(y1-y0))/d
   if(u<0||v<0||u+v>1) continue
   const t=(1-u-v)*p[a+2]+u*p[b+2]+v*p[c+2],n=y*w+x
   if(t<layer.z[n]){layer.z[n]=t;layer.ids[n]=key;layer.parts[n]=part}
 }
}
function render(layer,obj,clip,key){
 if(!obj)throw new Error("Missing "+key)
 obj.traverse(mesh=>{
   if(!mesh.isMesh)return
   const source=(key==="target"?"target":obj.name)+" / "+mesh.material.name
   if(!parts.includes(source))parts.push(source)
   const part=parts.indexOf(source)
   const pos=mesh.geometry.attributes.position
   const idx=mesh.geometry.index.array
   const p=new Float64Array(pos.count*3),v=new T.Vector3()
   const transform=new T.Matrix4().multiplyMatrices(clip,mesh.matrixWorld)
   for(let i=0;i<pos.count;i++) vertex(transform,mesh.getVertexPosition(i,v),p,i)
   const index=labels.indexOf(key)
   for(let i=0;i<idx.length;i+=3){
     const a=idx[i],b=idx[i+1],c=idx[i+2]
     let m=index
     if(key==="shoulders")m=labels.indexOf(pos.getX(a)<0?"right":"left")
     if((key==="mace"||key==="axe")&&(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3<.387)m=labels.indexOf(key+"_grip")
     tri(layer,p,a,b,c,m,part)
   }
 })
}
function combine(...layers){
 const dst=layer()
 for(const l of layers)for(let i=0;i<N;i++)if(l.z[i]<dst.z[i]){dst.z[i]=l.z[i];dst.ids[i]=l.ids[i];dst.parts[i]=l.parts[i]}
 return dst
}
function write(ids,path,scale=2){
 const data=Buffer.alloc(3*N)
 for(let i=0;i<N;i++){
   const c=rgb[ids[i]]
   for(let j=0;j<3;j++)data[3*i+j]=c[j]
 }
 execFileSync("magick",["-size",w+"x"+h,"-depth","8","rgb:-","-sample",(scale*100)+"%",path],{input:data})
}
function alignment(img,all){
 const masks={
   actor:labels.map((_,i)=>i>1),
   target:labels.map(k=>k==="target"),
   mace:labels.map(k=>k.startsWith("mace")),
   axe:labels.map(k=>k.startsWith("axe")),
   ranged:labels.map(k=>k==="ranged"),
   helm:labels.map(k=>k==="helm"),
   shoulders:labels.map(k=>k==="left"||k==="right")
 }
 const out={}
 for(const [name,mask] of Object.entries(masks)){
   const edges=[]
   for(let y=5;y<h-5;y++)for(let x=5;x<w-5;x++){
     const a=x+w*y
     for(const b of [a+1,a+w]){
       if(mask[all.ids[a]]!==mask[all.ids[b]])edges.push([3*a,3*b])
     }
   }
   if(!edges.length)continue
   const score=(dx,dy)=>{
     const d=3*(dx+w*dy)
     let s=0
     for(const [a,b] of edges){
       const x=a+d,y=b+d
       const dr=img[x]-img[y],dg=img[x+1]-img[y+1],db=img[x+2]-img[y+2]
       s+=Math.min(64,Math.sqrt((dr*dr+dg*dg+db*db)/3))
     }
     return s/edges.length
   }
   const direct=score(0,0)
   let best=direct,offset=[0,0]
   for(let x=-4;x<=4;x++)for(let y=-4;y<=4;y++){
     const q=score(x,y)
     if(q>best){best=q;offset=[x,y]}
   }
   out[name]={edges:edges.length,offset,direct:+direct.toFixed(2),best:+best.toFixed(2)}
 }
 return out
}
function group(layer,keys){
 const test=labels.map(k=>keys.includes(k))
 const bits=new Uint8Array(N)
 for(let i=0;i<N;i++)bits[i]=+test[layer.ids[i]]
 const edge=[]
 for(let i=0;i<N;i++){
   if(!bits[i])continue
   if(!bits[i-1]||!bits[i+1]||!bits[i-w]||!bits[i+w])edge.push([i%w,Math.floor(i/w)])
 }
 return {bits,edge}
}
function gap(a,b){
 if(!a.edge.length||!b.edge.length)return null
 let count=0
 for(let i=0;i<N;i++)count+=a.bits[i]&b.bits[i]
 if(count)return {overlap:count,px:0}
 let d=Infinity
 for(const [x,y] of a.edge)for(const [u,v] of b.edge){
   const dx=Math.max(0,Math.abs(u-x)-1),dy=Math.max(0,Math.abs(v-y)-1)
   d=Math.min(d,dx*dx+dy*dy)
 }
 return {overlap:0,px:+Math.sqrt(d).toFixed(1)}
}
function analyze(keys,layers){
 const data={}
 for(const key of keys){
   const id=labels.indexOf(key)
   const layer=layers[key]||layers.figure
   const coords=[]
   let total=0,overTarget=0,occludedBy={},visible=0,open=0
   for(let i=0;i<N;i++){
     if(layer.ids[i]!==id)continue
     total++
     if(layers.target.ids[i])overTarget++
     if(layers.all.ids[i]===id){
       visible++
       if(!layers.target.ids[i])open++
     } else {
       const blocker=labels[layers.all.ids[i]]
       occludedBy[blocker]=(occludedBy[blocker]??0)+1
     }
     coords.push([i%w+cx+.5,Math.floor(i/w)+cy+.5])
   }
   if(!coords.length)continue
   const x=coords.map(p=>p[0]),y=coords.map(p=>p[1])
   const avg=a=>+(a.reduce((acc,v)=>acc+v,0)/Math.max(1,a.length)).toFixed(1)
   const box=[Math.floor(Math.min(...x)),Math.floor(Math.min(...y)),Math.ceil(Math.max(...x)),Math.ceil(Math.max(...y))]
   data[key]={centroid:[avg(x),avg(y)],box,total,visible,overTarget,open,occludedBy}
 }
 const counts={}
 for(let y=1082;y<1180;y++)for(let x=1706;x<1744;x++){
   const n=labels[layers.all.ids[(y-cy)*w+x-cx]]
   counts[n]=(counts[n]??0)+1
 }
 data.criticBox=counts
 const actor=group(layers.figure,labels.slice(2))
 const helmet=group(layers.figure,["helm","braid","head"])
 const shoulder=group(layers.figure,["left","right"])
 const axe=group(layers.axe,["axe"]),mace=group(layers.mace,["mace"])
 data.gaps={axeBody:gap(axe,actor),axeHead:gap(axe,helmet),axeShoulder:gap(axe,shoulder),maceBody:gap(mace,actor),maceHead:gap(mace,helmet),maceShoulder:gap(mace,shoulder),between:gap(mace,axe)}
 return data
}
export async function prepare({root,pub,world,assets,dir,glb,scene,grips,cam,arg,preview,verified}){
 const [armor,weapons,target]=await Promise.all([glb(join(assets,"warrior_armor.glb")),glb(join(assets,"weapons.glb")),glb(join(world,"target.glb"))])
 const old=JSON.parse(readFileSync(assets!==pub?join(assets,"manifest.json"):join(pub,"manifest.d/armor.json"))).assets
 const bodyDoc=JSON.parse(readFileSync(world!==pub?join(world,"manifest.json"):join(pub,"manifest.d/body.json"))).assets.warriorBody
 const hidden=new Set(Object.values(old.warriorArmor.slots).flatMap(s=>s.hides.flatMap(k=>bodyDoc.regions[k])))
 const bodyNames=Object.values(bodyDoc.regions).flat().filter(k=>!hidden.has(k))
 const bodyBones=new Map()
 scene.traverse(o=>{if(o.isBone)bodyBones.set(o.name,o)})
 function attach(root){
   const duplicate=[]
   root.traverse(node=>{
     if(node.isBone)duplicate.push(node)
     if(!node.isSkinnedMesh)return
     const skeletal=new T.Skeleton(node.skeleton.bones.map(j=>bodyBones.get(j.name)),node.skeleton.boneInverses)
     node.bind(skeletal,node.bindMatrix)
   })
   for(const bone of duplicate){
     for(const child of [...bone.children])if(!child.isBone)bodyBones.get(bone.name).add(child)
     bone.removeFromParent()
   }
   scene.add(root)
 }
 attach(armor.scene)
 const held={mace:"hand_r",axe:"hand_l",ranged:"back"}
 const equip={}
 for(const [name,socket] of Object.entries(held)){
   equip[name]=weapons.scene.getObjectByName(name).clone()
   if(preview[name])equip[name].rotation.set(...preview[name].map(T.MathUtils.degToRad))
   grips[socket].add(equip[name])
 }
 const tm=new T.AnimationMixer(target.scene)
 tm.clipAction(target.animations.find(c=>c.name==="idle")).play()
 tm.update(0)
 target.scene.updateMatrixWorld(true)
 const clip=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
 const targetLayer=layer()
 const boxes=JSON.parse(readFileSync(join(root,"gauntlet/rounds/r3/verdicts/warrior/work/boxes.json")))
 render(targetLayer,target.scene,clip,"target")
 write(targetLayer.ids,join(dir,"target.png"))
 return function picture(pose,centers){
   const layers={figure:layer(),target:targetLayer,axe:layer(),mace:layer(),ranged:layer()}
   for(const name of bodyNames){
     const obj=scene.getObjectByName(name)
     render(layers.figure,obj,clip,["Reef_Crest","Reef_Strands"].includes(name)?"braid":["Reef_head","Reef_Ivory","Reef_Gaze","Reef_Features"].includes(name)?"head":"body")
   }
   for(const [slot,v] of Object.entries(old.warriorArmor.slots)){
     render(layers.figure,armor.scene.getObjectByName(v.mesh),clip,({head:"helm",shoulder:"shoulders",back:"cape",hands:"gauntlet"})[slot]||"armor")
   }
   for(const [key,obj] of Object.entries(equip))render(layers[key],obj,clip,key)
   layers.all=combine(layers.figure,layers.target,layers.axe,layers.mace,layers.ranged)
   const data=analyze(["head","helm","right","left","cape","ranged","axe","mace"],layers)
   write(layers.all.ids,join(dir,pose+".png"))
   if(Object.keys(centers).length&&["idle_combat_050","attack_mh_025","attack_oh_025"].includes(pose)){
     const data=Buffer.alloc(N)
     for(let i=0;i<N;i++)data[i]=layers.figure.ids[i]?2:layers.target.ids[i]?1:0
     writeFileSync(join(dir,pose+".bin"),data)
     writeFileSync(join(dir,pose+"-ids.bin"),layers.all.ids)
     writeFileSync(join(dir,pose+"-parts.bin"),new Uint8Array(layers.all.parts.buffer))
     writeFileSync(join(dir,pose+"-labels.json"),JSON.stringify({parts,labels,cx,cy,w,h})+"\n")
   }
   const source=arg==="base"?join(root,"gauntlet/rounds/r3/verdicts/warrior/work/play"):join(root,".eyes/results",arg)
   const orig=join(source,"play2x_"+pose+".png")
   const img=existsSync(orig)&&verified?execFileSync("magick",[orig,"-crop",w+"x"+h+"+"+cx+"+"+cy,"+repage","-depth","8","rgb:-"]):null
   const entry=pose==="attack_mh_025"?boxes.ours_attack_mh_play_3456:boxes.ours_idle_play_3456
   data.boxParts=boxParts(entry,layers.all.parts,parts,img)
   if(img){
     data.alignment=alignment(img,layers.all)
     const markers=[]
     for(const [prop,socket] of Object.entries(held)){
       if(!data[prop])continue
       const c="#"+colors[prop]
       const [u,v]=centers.sockets[socket].origin
       const [x,y]=data[prop].centroid
       const a=2*(u-cx),b=2*(v-cy),r=2*(x-cx),s=2*(y-cy)
       markers.push("-fill","none","-stroke",c,"-strokewidth","2","-draw",`circle ${a},${b} ${a+4},${b} line ${a},${b} ${r},${s} circle ${r},${s} ${r+7},${s}`)
     }
     execFileSync("magick",[orig,"-crop",w+"x"+h+"+"+cx+"+"+cy,"+repage","-sample","200%","(","+clone",...markers,")",join(dir,pose+".png"),"+append",join(dir,pose+"-overlay.png")])
   }
   return data
 }
}
