import {execFileSync} from "node:child_process"
import {join,resolve} from "node:path"
import {readFileSync,writeFileSync} from "node:fs"
import {cx,cy,w} from "../layout.mjs"
const here=import.meta.dirname
const root=resolve(here,"../../../../../..")
const stats=JSON.parse(readFileSync(join(here,"footprints.json")))
const font="/System/Library/Fonts/Supplemental/Arial.ttf"
const heavy="/System/Library/Fonts/Supplemental/Arial Bold.ttf"
const cases=[["capture","Guard capture"],["fur","Published"],["case0","Narrow offset"],["live0","Narrow tilt"],["tilt12","12 degree tilt"],["tilt50","50 degree tilt"]]
const poses=["idle_combat_050","attack_mh_025"]
const W=138,H=122,x0=1765
const col=2*W+8,row=2*H+42
const sheetW=col*cases.length+24,sheetH=2*row+146
const magick=(a,input)=>execFileSync("magick",a,{input,maxBuffer:20000000})
const path=k=>join(root,".eyes/results/armor-r4-guard","play2x_"+k+".png")
const crop=(f,x,y,a,b)=>magick([f,"-crop",a+"x"+b+"+"+x+"+"+y,"+repage","-depth","8","rgb:-"])
const bytes=Buffer.alloc(sheetW*sheetH*3)
const c={ink:[19,23,30],body:[88,115,149],target:[66,61,72],covered:[254,152,95],open:[95,234,196],h:[161,122,87],line:[238,204,114]}
const place=(n,p)=>{for(let i=0;i<3;i++)bytes[3*n+i]=p[i]}
for(let i=0;i<sheetW*sheetH;i++)place(i,c.ink)
const labels=["-font",heavy,"-pointsize","25","-fill","#f7f7f5"]
function text(x,y,msg){labels.push("-annotate","+"+x+"+"+y,msg)}
text(16,33,"Main-hand silhouette     /     Play camera at double size")
labels.push("-font",font,"-pointsize","18","-fill","#b4bfcd")
text(16,61,"Top row   Idle at 0.50 s                  Bottom row   Main swing at 0.25 s                  Dashes   Right edge of the critic’s mask                  Values   Head pixels clear of the dummy")
labels.push("-font",heavy,"-pointsize","19","-fill","#f5f6f8")
for(let j=0;j<cases.length;j++)text(16+j*col,94,cases[j][1])
for(let i=0;i<2;i++){
 const k=poses[i],y0=i===0?1056:1011
 const scene=readFileSync(join(here,"../armor-r4-guard",k+".bin"))
 const img=crop(path(k),x0,y0,W,H)
 for(let j=0;j<cases.length;j++){
   const [key]=cases[j]
   const orig=j===0
   const prop=orig?null:readFileSync(join(here,key+"-"+i+".bin"))
   const left=16+j*col,top=106+i*row
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
     const r=3*(y*W+x),p=x+x0-cx+w*(y+y0-cy)
     const bg=scene[p]
     const color=orig?img.subarray(r,r+3):prop[p]===2?bg===0?c.open:c.covered:prop[p]===1?c.h:bg===1?c.target:bg===2?c.body:[29,35,46]
     for(let v=0;v<2;v++)for(let u=0;u<2;u++)place((top+2*y+v)*sheetW+left+2*x+u,x+x0===1846&&u===0&&y%4<2?c.line:color)
   }
   labels.push("-font",font,"-pointsize","17","-fill",orig?"#b4bfcd":"#95dfc7")
   const m=stats[key]?.[k]
   text(left,top+2*H+21,orig?"Product   /   2750a198":m.open+" of "+m.area+" clear     ·     "+m.cropLoss+" cropped")
 }
}
labels.push("-font",font,"-pointsize","17","-fill","#b4bfcd")
text(16,sheetH-10,"Geometry   /   clips 2750a198      •      Green over open ground      •      Orange over dummy or warrior      •      Blue warrior      •      Gray dummy      •      Same socket in all previews")
magick(["-size",sheetW+"x"+sheetH,"-depth","8","rgb:-",...labels,join(here,"presentation.png")],bytes)

const lin=Array.from({length:256},(_,i)=>i/255<=.04045?i/255/12.92:((i/255+.055)/1.055)**2.4)
const L=(src,k)=>{
 const q=.2126*lin[src[k]]+.7152*lin[src[k+1]]+.0722*lin[src[k+2]]
 return 116*(q>.008856?Math.cbrt(q):7.787*q+16/116)-16
}
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
const med=a=>[...a].sort((a,b)=>a-b)[a.length>>1]
const fraction=(a,z)=>a.filter(v=>v<z).length/a.length
const round=q=>+q.toFixed(2)
const read=(k)=>crop(path(k),cx,cy,w,336)
const mask=readFileSync(join(here,"fur-1.bin"))
const actual=read(poses[1]),idle=read(poses[0])
const report={}
for(const [name,filter] of Object.entries({all:()=>true,edge:n=>[1,-1,w,-w].some(d=>mask[n+d]===0),upper:n=>Math.floor(n/w)+cy<1057,lower:n=>Math.floor(n/w)+cy>=1057})){
 const back=[],front=[],delta=[]
 for(let i=0;i<mask.length;i++){
   if(mask[i]!==2||!filter(i))continue
   const a=L(actual,3*i),b=L(idle,3*i)
   back.push(b);front.push(a);delta.push(Math.abs(a-b))
 }
 report[name]=Object.fromEntries(Object.entries({n:back.length,frontMean:mean(front),frontMedian:med(front),backMean:mean(back),backMedian:med(back),absDiffMean:mean(delta),absDiffMedian:med(delta),deltaUnder10Pct:fraction(delta,10)*100,backgroundBelowL35Pct:fraction(back,35)*100}).map(([k,v])=>[k,round(v)]))
}
writeFileSync(join(here,"lightness.json"),JSON.stringify(report,null,2)+"\n")
console.log(report)
