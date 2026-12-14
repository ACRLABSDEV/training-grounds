import {cx,cy,w,h,N} from "./layout.mjs"
import {join} from "node:path"
import {writeFileSync} from "node:fs"

const lin=Array.from({length:256},(_,i)=>i/255<=.04045?i/255/12.92:((i/255+.055)/1.055)**2.4)
const lightness=t=>116*(t>.008856?Math.cbrt(t):7.787*t+16/116)-16
const fix=(n,p=2)=>+n.toFixed(p)

export function boxParts(boxes,ids,names,img){
 if(img&&img.length!==3*N)throw Error("Unexpected capture dimensions")
 const l=img&&Float32Array.from(ids,(_,i)=>lightness(.2126*lin[img[3*i]]+.7152*lin[img[3*i+1]]+.0722*lin[img[3*i+2]]))
 const out={}
 for(const [box,rect] of Object.entries(boxes)){
   if(!Array.isArray(rect))continue
   const [x,y,bw,bh]=rect
   if(x<cx||y<cy||x+bw>cx+w||y+bh>cy+h)throw Error("Box outside projection")
   const pixels=bw*bh,gradArea=(bw-1)*(bh-1)
   const counts=new Map()
   function sample(i){
     const k=ids[i]
     if(!counts.has(k))counts.set(k,{pixels:0,L:0,grad:0})
     return counts.get(k)
   }
   for(let v=0;v<bh;v++)for(let u=0;u<bw;u++){
     const i=x+u-cx+w*(y+v-cy)
     const s=sample(i)
     s.pixels++
     if(!l)continue
     s.L+=l[i]
     if(u===bw-1||v===bh-1)continue
     for(const j of [i+1,i+w]){
       const g=Math.abs(l[i]-l[j])*.5
       s.grad+=g
       sample(j).grad+=g
     }
   }
   const all=[...counts.values()]
   const totalL=l?fix(all.reduce((v,s)=>v+s.L,0)/pixels):null
   const totalGrad=l?fix(all.reduce((v,s)=>v+s.grad,0)/gradArea):null
   const group=token=>{
     const r={}
     for(const [k,s] of counts){
       const name=token<0?names[k]:names[k].split(" / ")[token]
       const a=r[name]??={pixels:0,L:0,grad:0}
       a.pixels+=s.pixels
       a.L+=s.L
       a.grad+=s.grad
     }
     return Object.entries(r).map(([name,s])=>({name,pixels:s.pixels,pct:fix(100*s.pixels/pixels),L:l?fix(s.L/s.pixels):null,grad:l?fix(s.grad/gradArea,3):null})).sort((a,b)=>b.pixels-a.pixels)
   }
   out[box]={rect,pixels,L:totalL,grad:totalGrad,parts:group(0),materials:group(1),pairs:group(-1)}
 }
 return out
}

export function writeBoxes(dir,poses){
 const data=Object.fromEntries(Object.entries(poses).map(([k,p])=>[k,p.pixels.boxParts]))
 writeFileSync(join(dir,"boxes.json"),JSON.stringify(data,null,2)+"\n")
 const t=["# Projected parts in the critic boxes","","Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.","","The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.",""]
 for(const [pose,boxes] of Object.entries(data)){
   t.push("## "+pose,"")
   for(const [key,b] of Object.entries(boxes)){
     t.push("### "+key+" · "+b.rect.join(", "),"","| Mesh / material | Pixels | Share | Mean L* | Detail contribution |","| --- | ---: | ---: | ---: | ---: |")
     for(const a of b.pairs)t.push("| "+[a.name,a.pixels,a.pct+"%",a.L??"—",a.grad??"—"].join(" | ")+" |")
     t.push("| **Box** | "+b.pixels+" | 100% | "+(b.L??"—")+" | "+(b.grad??"—")+" |","")
   }
 }
 writeFileSync(join(dir,"boxes.md"),t.join("\n")+"\n")
}
