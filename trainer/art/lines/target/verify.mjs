import { writeFileSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { GLTFLoader } from "../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
import { PerspectiveCamera, Group, Scene, Vector3 } from "../../../app/node_modules/three/build/three.module.js";

registerHooks({
  resolve(name, context, next) {
    return next(["./mixer", "./targetRig", "./targetWear", "./targetCarriage", "./targetReach", "./travel"].includes(name) ? name + ".ts" : name, context);
  },
});
const { target } = await import("../../../app/src/scene/target.ts");
const r5 = process.argv.includes("--r5");
const base = new URL("../../../gauntlet/rounds/r5/target/", import.meta.url);
const proof = r5 ? base : new URL("draft/", base);
const raw = readFileSync(new URL("assets/target.glb", proof));
const loader = new GLTFLoader().register(() => ({ name: "SkipTextures", loadTexture: async () => null }));
const asset = await loader.parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), "");
const animation = { contacts: [] };
const dummy = await target({
  assets: { model: async key => key === "target" ? asset : undefined },
  scene: new Scene(),
  warrior: { root: new Group() },
  animation,
});
const point = name => dummy.root.getObjectByName(name).getWorldPosition(new Vector3());
let time = 0;
function step(dt, contacts = [], snapshot = null) {
  time += dt;
  animation.contacts = contacts.map(e => ({contactTime: time, ...e}));
  dummy.update({ dt, time, snapshot, events: animation.contacts });
  assert.ok(point("plinth").length() < 0.00001);
  assert.ok(point("nameplate").distanceTo(new Vector3(0,4.55,0)) < 0.00001);
  assert.ok(dummy.root.position.length() === 0);
  return point("impact_c");
}
const hit = (source, outcome = "hit") => ({kind:"damage", t:0, amount:158, source, outcome});
const ref = step(0);
assert.ok(ref.distanceTo(new Vector3(0,1.853,0.664)) < .003);
assert.ok(point("impact_l").x < -.30 && point("impact_r").x > .30);
assert.ok(point("numbers").y > point("nameplate").y);
const body = dummy.root.getObjectsByProperty("isSkinnedMesh",true)
    .sort((a,b) => b.geometry.attributes.position.count-a.geometry.attributes.position.count)[0];
const pins = [];
const cloth = [];
const board = dummy.root.getObjectByName("yoke");
const probe = new Vector3();
const pointLocal = new Vector3();
const out = new Vector3(0, .190809, .981627);
const center = new Vector3(0,1.81,.442);
let clearance = Infinity;
for (let i=0; i<body.geometry.attributes.position.count; i++) {
  probe.fromBufferAttribute(body.geometry.attributes.position,i);
  if (probe.y<.01) pins.push(i);
  probe.sub(center);
  const depth = probe.dot(out);
  if (depth > .195 && probe.addScaledVector(out,-depth).length()<.41) cloth.push(i);
}
assert.ok(pins.length>50);
assert.ok(cloth.length>5000);
function checkPad() {
  dummy.root.updateMatrixWorld(true);
  const toBoard = board.matrixWorld.clone().invert().multiply(body.matrixWorld);
  for (const i of cloth) {
    body.getVertexPosition(i,pointLocal).applyMatrix4(toBoard);
    const d = (pointLocal.z-.047)*out.y-(pointLocal.y+.442)*out.z;
    clearance = Math.min(clearance,d-.084);
  }
}
const planted = pins.map(i => body.getVertexPosition(i,new Vector3()));
const camera = new PerspectiveCamera(54,1728/1117,.08,130);
const yaw=.415, pitch=.3855, size=2.42/2.12;
const focus=new Vector3(0,1.36*size,2.32);
camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(25.35*size).add(focus);
camera.lookAt(focus);
camera.updateMatrixWorld();
function screen(p) {
  p.project(camera);
  return new Vector3((1+p.x)*864,(1-p.y)*558.5,0);
}
const mask=dummy.root.getObjectByName('mask');
const crown=mask.worldToLocal(new Vector3(0,3.219,.22));
const helm=()=>screen(mask.localToWorld(crown.clone()));
const origin=helm();
const barBottom=Math.max((.461-.079)*1117,screen(point('nameplate')).y-.012*1117);
console.log("Play camera",origin.toArray(),barBottom);
const tracks={};
const worst = {};
function measure(clip) {
  const path=tracks[clip.name]=[];
  let closest=Infinity, low=Infinity;
  for(let f=0; f<=Math.round(clip.duration*30); f++){
    dummy.pose(clip.name,f/30);
    dummy.root.updateMatrixWorld(true);
    const tip=helm();
    const ring=screen(point("impact_c"));
    path.push([f,tip.x,tip.y,tip.distanceTo(origin),ring.x,ring.y]);
    
    let clothLow=Infinity;
    for(let i=0;i<body.geometry.attributes.position.count;i++){
      body.getVertexPosition(i,pointLocal).applyMatrix4(body.matrixWorld);
      low=Math.min(low,pointLocal.y);
      if (clip.name==="defeated" && body.skeleton.bones[body.geometry.attributes.skinIndex.getX(i)].name.startsWith("fray"))
        clothLow=Math.min(clothLow,pointLocal.y);
      if(pointLocal.y < -.0001){
        const bone = body.skeleton.bones[body.geometry.attributes.skinIndex.getX(i)].name;
        if(!worst[bone] || worst[bone].y > pointLocal.y) worst[bone]={f,y:pointLocal.y,xyz:probe.fromBufferAttribute(body.geometry.attributes.position,i).toArray()};
      }
      closest=Math.min(closest,screen(pointLocal).y-barBottom);
    }
    if(clip.name==="defeated" && f>13)path.at(-1).push(clothLow);
  }
  assert.ok(closest>20,clip.name+" bar clearance "+closest);
  const peak=path.reduce((a,b)=>a[3]>b[3]?a:b);
  const tails=path.filter(p=>p[3]>=1);
  const bottom=tails.length?tails.at(-1)[0]+1:0;
  console.log(clip.name,"crest dx,dy",(peak[1]-origin.x).toFixed(1),(peak[2]-origin.y).toFixed(1),"peak",peak[3].toFixed(1),"f"+peak[0],"to <1px",bottom,"clearance",closest.toFixed(1),"min Y",low.toFixed(4));
}
for(const clip of dummy.clips)measure(clip);
if (Object.keys(worst).length) console.log(worst);
writeFileSync(new URL("screen.json", proof),JSON.stringify(tracks));

for (const clip of dummy.clips) {
  for (let f=0; f<=Math.round(clip.duration*30); f++) {
    dummy.pose(clip.name,f/30);
    dummy.root.updateMatrixWorld(true);
    if (clip.name.startsWith("hit") || clip.name === "execute") checkPad();
    for (let j=0; j<pins.length; j++) {
      const p = body.getVertexPosition(pins[j],new Vector3());
      assert.ok(p.distanceTo(planted[j]) < .00001,clip.name+" floor moved at f"+f);
    }
  }
}
console.log(pins.length,"floor vertices fixed in every clip");
for (const side of ["l","r"]) {
  dummy.pose("hit_light_"+side,1/30);
  const pad = dummy.root.getObjectByName("pad");
  const local = s => pad.worldToLocal(point("impact_"+s));
  assert.ok(local(side).y-local(side==="l"?"r":"l").y>.05);
}
const clips = [
  ["oh_white","hit","hit_light_l"],["mh_white","hit","hit_light_r"],["bloodthirst","hit","hit_heavy"],
  ["heroic_strike","crit","hit_crit"],["whirlwind_oh","hit","hit_spin"],["execute","hit","execute"]
];
for (const [source,outcome,clip] of clips) {
  dummy.pose(clip,2/30);
  const expected = point("impact_c");
  dummy.play("idle");
  assert.ok(step(0,[{...hit(source,outcome),contactTime:time+.12}]).distanceTo(ref)<.0001);
  const before = step(.1);
  assert.ok(before.distanceTo(ref)<.024);
  assert.ok(step(.02).distanceTo(before)>.005);
  const actual = step(2/30);
  assert.ok(actual.distanceTo(expected)<.042,source+" "+actual.toArray()+" vs "+expected.toArray());
  assert.ok(step(.59).distanceTo(ref)<.092);
  console.log(source,clip,"travel at f2",actual.distanceTo(ref).toFixed(3));
}
dummy.play("idle");
for (const outcome of ["miss","parry","tick"])
  assert.ok(step(0,[hit("mh_white",outcome)]).distanceTo(ref)<.00001);
step(0,[hit("whirlwind_mh"),hit("whirlwind_oh","crit")]);
const spun = step(.1);
assert.ok(spun.distanceTo(ref) > .32 && spun.distanceTo(ref)<.55);
const overlap = step(0,[hit("mh_white")]);
assert.ok(spun.distanceTo(overlap) < .055);
assert.ok(step(.065).distanceTo(spun) > .16);
for (let i=0; i<45; i++) {
  step(0,[hit(i%3===0 ? "execute" : "mh_white",i%4===1?"crit":"hit")]);
  step(1/30);
  checkPad();
  const peak = step(1/30);
  assert.ok(peak.distanceTo(ref)>.04 && peak.distanceTo(ref)<.85);
  step(.07);
}
assert.ok(step(.65).distanceTo(ref)<.092);
for (let i=0; i<10; i++) {
  step(0,[hit("mh_white","crit")]);
  step(1/60);
  checkPad();
}
step(.65);
for (let i=0; i<10; i++) {
  step(0,[hit("whirlwind_mh","crit"),hit("whirlwind_oh","crit")]);
  step(1/60);
  checkPad();
}
console.log(cloth.length,"pad vertices, minimum clearance above backing",clearance.toFixed(4),"m");
assert.ok(clearance > .005);
step(.65);
dummy.pose("hit_heavy",2/30);
const fixed = point("impact_c");
assert.ok(step(.2).distanceTo(fixed)<.00001);
dummy.play("idle");
step(0,[{kind:"phase",phase:"end"}]);
assert.ok(step(.68).distanceTo(ref)>.73);
step(0,[{kind:"phase",phase:"start"}]);
assert.ok(step(.167).distanceTo(ref)>.25);
assert.ok(step(.75).distanceTo(ref)<.092);
const start = step(0,[],{finished:true});
assert.ok(start.distanceTo(ref)<.18);
const rest = step(1.61,[],{finished:true});
assert.ok(rest.distanceTo(ref)>1.2);
assert.ok(step(2.4,[],{finished:true}).distanceTo(rest)<.0001);
console.log("Anchors, timing, overlap, 45-hit burst, held pose, defeat and reset OK.");
const terminal = [];
dummy.play("idle");
step(0,[{kind:"phase",phase:"start"}]);
step(1,[],{inExecute:true,targetHealthPct:.2});
step(.7,[],{inExecute:true,targetHealthPct:.02});
const list = helm();
assert.ok(list.distanceTo(origin)>12);
for (let i=0;i<=90;i++) {
  step(i===0?0:1/30,i===0?[{kind:"phase",phase:"end"}]:[],{finished:true});
  const tip=helm();
  const bob=screen(point("bob_r"));
  const rag=screen(point("fray_r"));
  terminal.push([i, tip.x,tip.y,bob.x,bob.y,rag.x,rag.y]);
}
const onset = Math.hypot(terminal[0][1]-list.x,terminal[0][2]-list.y);
console.log("From live lean to f0",onset.toFixed(2),"px");
assert.ok(onset<7);
const shift=(a,b,j)=>Math.hypot(a[j]-b[j],a[j+1]-b[j+1]);
for (let i=1;i<terminal.length;i++) {
  assert.ok(shift(terminal[i],terminal[i-1],1)<19);
  if (i>=16) assert.ok(terminal[i][2]>origin.y+50);
}
assert.ok(shift(terminal[48],terminal.at(-1),1)<.001);
assert.ok(shift(terminal[35],terminal[45],3)>.25);
writeFileSync(new URL("fall.csv", proof), "frame,crestX,crestY,bobX,bobY,hemX,hemY\n"+
  terminal.map(row=>row.map(x=>Number(x.toFixed(3))).join(",")).join("\n")+"\n");
dummy.play("idle");
const dodgeStart = step(0,[hit("mh_white","dodge")]);
assert.ok(step(5/30).distanceTo(dodgeStart)>.57);
const rank = ["glance","hit_light_l","hit_light_r","hit_heavy","hit_crit"];
const extent = name => Math.max(...tracks[name].map(row=>row[3]));
for (let i=1;i<rank.length;i++){
  assert.ok(extent(rank[i])>extent(rank[i-1])*1.3);
  assert.ok(tracks[rank[i]].length>tracks[rank[i-1]].length);
}
assert.equal(Object.keys(worst).length,0);
console.log("No floor crossings, ranked hits, dodge, continuous collapse and held settle OK.");
