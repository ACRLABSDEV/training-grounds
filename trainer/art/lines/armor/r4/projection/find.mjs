import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {join} from "node:path"
import {cx,cy,w,N} from "./layout.mjs"

const here=fileURLToPath(new URL(".",import.meta.url))
const arg=process.argv[2]||"base"
if(!/^[a-z0-9_-]+$/.test(arg))throw Error("Expected one folder name")
const dir=join(here,arg)
const poses=JSON.parse(readFileSync(join(dir,"centers.json")))
const keys=["idle_combat_050","attack_mh_025","attack_oh_025"]
const masks=keys.map(k=>readFileSync(join(dir,k+".bin")))
const initial=masks.every(m=>m.length===326*270)
if(!initial&&masks.some(m=>m.length!==N))throw Error("Different projection dimensions")
function project(m,[x,y,z]){
 const d=1/(x*m[3]+y*m[7]+z*m[11]+m[15])
 return [1728*(1+(x*m[0]+y*m[4]+z*m[8]+m[12])*d),1117*(1-(x*m[1]+y*m[5]+z*m[9]+m[13])*d)]
}
function evalPose(name,center,radius){
 const metrics=keys.map((k,i)=>{
   const [x,y]=project(poses[k].sockets[name].projection,center)
   const coords=[Math.round(x),Math.round(y)]
   let n=0,free=0,clear=0,front=0
   for(let dy=-radius;dy<=radius;dy+=2)for(let dx=-radius;dx<=radius;dx+=2){
     if(dx*dx+dy*dy>radius*radius)continue
     const a=Math.floor(x+dx),b=Math.floor(y+dy)
     const key=masks[i][initial?a-1578+(b-972)*326:a-cx+(b-cy)*w]
     const inFrame=a>=1614&&a<1846&&b>=1010&&b<1265
     n++
     if(key===0&&inFrame)free++
     if(key!==2&&inFrame)clear++
     if(key!==2)front++
   }
   return {coords,free:free/n,clear:clear/n,front:front/n}
 })
 const weights=name==="hand_r"?[.35,.55,.10]:[.5,.35,.15]
 const score=metrics.map((m,i)=>weights[i]*(.4*m.free+.55*m.clear+.05*m.front)).reduce((a,b)=>a+b,0)
 return {center,metrics,score}
}
const f=x=>+(x.toFixed(3))
function list(name,values){
 const n=values.sort((a,b)=>b.score-a.score)
 const prior=[]
 for(const v of n){
   if(prior.some(p=>Math.hypot(...v.center.map((x,i)=>x-p[i]))<.092))continue
   const pts=v.metrics.map(m=>m.coords.join(",")+"  "+f(m.clear)+"/"+f(m.free))
   console.log(name,v.center.map(f).join(","),f(v.score),pts.join("     "))
   prior.push(v.center)
   if(prior.length===6) break
 }
}
for(const [name,x0,x1,z0,z1,limit] of [["hand_l",0,.32,.48,.8,.33],["hand_r",-.2,.2,.60,.8,.18],["hand_r",-.2,.2,.65,.95,.18],["hand_r",-.3,.3,.75,1.15,.3]]){
 const v=[]
 for(let x=x0;x<=x1+.001;x+=.025)for(let y=-.2;y<=.2001;y+=.025)for(let z=z0;z<=z1+.001;z+=.025){
   if(Math.hypot(x,y)>limit)continue
   v.push(evalPose(name,[x,y,z],13))
 }
 list(name,v)
}
