import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { GLTFLoader } from "../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
import * as T from "../../../app/node_modules/three/build/three.module.js";

registerHooks({
  resolve(name, context, next) {
    return next(["./mixer", "./targetRig", "./targetWear", "./targetCarriage", "./targetReach", "./travel"].includes(name) ? name + ".ts" : name, context);
  },
});
const { target } = await import("../../../app/src/scene/target.ts");
const proof = new URL("../../../gauntlet/rounds/r5/target/", import.meta.url);
const data = readFileSync(new URL("assets/target.glb", proof));
const loader = new GLTFLoader().register(() => ({ name: "SkipTextures", loadTexture: async () => null }));
const model = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), "");
const animation = { contacts: [] };
const actor = await target({ scene: new T.Scene(), warrior: { root: new T.Group() },
  assets: { model: async () => model }, animation });
const root = actor.root;
const body = root.getObjectsByProperty("isSkinnedMesh",true)
  .sort((a,b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
const position = name => root.getObjectByName(name).getWorldPosition(new T.Vector3());
const direction = name => new T.Vector3(0,-1,0).transformDirection(root.getObjectByName(name).matrixWorld);
const { position: vertices, skinIndex: joints } = body.geometry.attributes;
const bone = i => body.skeleton.bones[joints.getX(i)].name;
const probe = new T.Vector3();
const still = [];
const loose = [];
const mask = root.getObjectByName("mask");
const nose = new T.Vector3(0,-.585,.369);
const forehead = () => mask.localToWorld(nose.clone());
const origin = new T.Vector3(1.174,0,-.157);
const up = new T.Vector3(0,1,0);
const fixed = -.66;
const front = new T.Vector3(Math.sin(fixed),0,-Math.cos(fixed));
root.rotation.y = -fixed;
root.position.copy(origin);

for(let i=0;i<vertices.count;i++) {
  if (vertices.getY(i) < .01) still.push([i,root.localToWorld(probe.fromBufferAttribute(vertices,i)).clone()]);
  if (bone(i).startsWith("shard")) loose.push(i);
}
assert.ok(loose.length > 1800);
let last = 0;
function frame(time,angle,angular=0,health=1,events=[],endingStart) {
  const arc = new T.Vector3(Math.sin(angle),0,Math.cos(angle));
  const player = { position: arc.clone().multiplyScalar(2.32).add(origin),
    velocity: up.clone().cross(arc).multiplyScalar(angular * 2.32) };
  const target = { position: root.position, velocity: new T.Vector3(), facing: fixed };
  const snapshot = { started: true, duration: 30, inExecute: health <= .2,
    actors: [{id:"target",health,maxHealth:1}], targetHealthPct: health };
  const dt = Math.max(0,time-last);
  last = time;
  animation.contacts = events;
  actor.update({ time, dt, events, snapshot, world: {player,target}, endingStart });
  root.updateMatrixWorld(true);
  assert.ok(position("plinth").distanceTo(origin) < .00001);
  assert.ok(position("nameplate").distanceTo(origin.clone().addScaledVector(up,4.55)) < .00001);
  for(const [i,anchor] of still)
    assert.ok(body.getVertexPosition(i,probe).applyMatrix4(body.matrixWorld).distanceTo(anchor) < .00001);
  return position("impact_c").sub(origin);
}

const crit = t => ({kind:"damage",source:"mh_white",outcome:"crit",contactTime:t,amount:887,t});
const worst = {};
const minima = {};
function clearance(t,all) {
  const count = all ? vertices.count : loose.length;
  for(let j=0;j<count;j++) {
    const i = all ? j : loose[j];
    const p = body.getVertexPosition(i,probe).applyMatrix4(body.matrixWorld);
    if (p.y >= .25) continue;
    const name = bone(i);
    if(!(name in minima) || p.y < minima[name]) minima[name] = p.y;
    if(p.y < -.00001 && (!worst[name] || p.y < worst[name].height))
      worst[name] = { t, i, height:p.y, dot:p.toArray() };
  }
}

const samples = [];
for(let i=0;i<12;i++) {
  const a=i*Math.PI/6;
  const outward=new T.Vector3(Math.sin(a),0,Math.cos(a));
  actor.play("idle");
  const rest=frame(0,a);
  const start=forehead();
  const at=frame(0,a,0,1,[crit(0)]);
  const c=start.distanceTo(forehead());
  frame(1/60,a);
  const f1=start.distanceTo(forehead());
  const peak=frame(4/60,a);
  const f4=start.distanceTo(forehead());
  samples.push({angle:i*30,contactPad:at.distanceTo(rest),faceMovement:[c,f1,f4],away:rest.sub(peak).dot(outward)});
  assert.ok(c<.001);
  assert.ok(f1<.075);
  assert.ok(f4>.53);
}
let facingMin=1, plateMin=1, jump=0, previous;
const pairs = [];
for (const gap of [6, 9, 12]) {
  for (const a of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
    const traces = [];
    for (const paired of [false, true]) {
      actor.play("idle");
      const rest = frame(0,a);
      const face = forehead();
      const hits = paired ? [crit(0), crit(gap/60)] : [crit(0)];
      const trace = [];
      for (let i=0;i<=gap+8;i++) {
        const pad = frame(i/60,a,0,1,i===0 ? hits : []);
        trace.push({frame:i, pad:pad.distanceTo(rest), mask:forehead().distanceTo(face)});
      }
      traces.push(trace);
    }
    const [single, double] = traces;
    const hit = double[gap];
    assert.ok(hit.pad < .15 && hit.mask < .16);
    assert.ok(double[gap+4].pad > .3 && double[gap+4].mask > .53);
    pairs.push({gap, angle:a, single:single[gap], paired:hit,
      first:Math.max(...double.slice(0,gap).map(r=>r.pad)), next:double[gap+4]});
  }
}
console.log({pairs:pairs.filter(p=>p.angle===0)});
const camera = new T.PerspectiveCamera(54,1728/1117,.08,130);
camera.position.copy(root.localToWorld(new T.Vector3(12.69714577,14.56340066,31.13859005)));
camera.lookAt(root.localToWorld(new T.Vector3(0,1.78392564,2.32)));
camera.updateMatrixWorld();
const pixel = p => {
  p.project(camera);
  return new T.Vector2((1+p.x)*864,(1-p.y)*558.5);
};
const signals = {};
let baseline;
for (const [source,outcome] of [
  ["idle",""],["mh_white","miss"],["mh_white","glance"],["oh_white","hit"],["mh_white","hit"],
  ["bloodthirst","hit"],["heroic_strike","crit"],["whirlwind_oh","hit"],["execute","hit"],["mh_white","dodge"],
]) {
  actor.play("idle");
  const events = outcome ? [{...crit(0),outcome,source,amount:outcome==="miss" || outcome==="dodge" ? 0 : 500}] : [];
  const path = [];
  for (let f=0; f<=45; f++) {
    frame(f/60,-fixed,0,1,f===0 ? events : []);
    const crest=pixel(mask.localToWorld(new T.Vector3(0,-.22,.769)));
    const pad=pixel(position("impact_c"));
    const previous=baseline?.[f];
    path.push({f,crest,pad,displacement: previous ? crest.distanceTo(previous.crest) : 0,
      compression:previous ? pad.distanceTo(previous.pad) : 0, facing:direction("mask").dot(front)});
  }
  if (!baseline) baseline=path;
  const name = source+"_"+outcome;
  const peak = path.reduce((a,b)=>a.displacement>=b.displacement?a:b);
  const top = Math.max(...path.map(p=>p.compression));
  const settle = (path.findLast(p=>p.displacement>=1)?.f ?? -1)+1;
  const facing = Math.min(...path.map(p=>p.facing));
  console.log(name,peak.f,peak.displacement.toFixed(2),settle,top.toFixed(2),facing.toFixed(2));
  signals[name] = {peak,top,settle,facing,path};
  assert.ok(facing>0 && settle<=40);
}
const rank = ["mh_white_miss","mh_white_glance","oh_white_hit","mh_white_hit","bloodthirst_hit","heroic_strike_crit"];
for (let i=1;i<rank.length;i++)
  assert.ok(signals[rank[i]].peak.displacement>signals[rank[i-1]].peak.displacement);
writeFileSync(new URL("signals.json",proof),JSON.stringify(signals));
actor.play("idle");
for(let i=0;i<270;i++){
  const t=i/60;
  const a=1.5*t;
  const pad=frame(t,a,1.5);
  const radial=pad.clone().setY(0).normalize();
  facingMin=Math.min(facingMin,direction("mask").dot(front));
  plateMin=Math.min(plateMin,radial.dot(new T.Vector3(Math.sin(a),0,Math.cos(a))));
  if(previous) jump=Math.max(jump,previous.distanceTo(pad));
  previous=pad;
}
console.log({facingMin,plateMin,jump,sample:samples[0]});
assert.ok(facingMin>.95 && plateMin>.94 && jump<.04);
const movement = [];
for(const a of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
  actor.play("idle");
  let left, right;
  for(let i=0;i<=486;i++) {
    const t=i/60, angle=a+Math.min(t,6)*1.4;
    const health=Math.max(0,(6-t)/30);
    const hits = [32, 41, 64, 134, 154, 172, 185, 266, 297, 312, 343, 351].includes(i) ? [crit(t)] : [];
    const pad=frame(t,angle,i<360 ? 1.4 : 0,health,hits,i>=360 ? 6 : undefined);
    const l=position("shard_l"), r=position("shard_r");
    if (t>3.4 && !left) left=l;
    if (t>5.1 && !right) right=r;
    if(left) assert.ok(left.distanceTo(l)<.00002);
    if(right) assert.ok(right.distanceTo(r)<.00002);
    if (a===0) movement.push({t,pad:pad.toArray(),left:l.toArray(),right:r.toArray(),face:forehead().toArray()});
    if ((a===0 && i%4===0) || (i>=373 && i<=394) || (i>342 && i<=356)) clearance(t,true);
    else if (t>=2.28 && t<5.1) clearance(t,false);
  }
  assert.ok(left.y<.20 && right.y<.20);
  assert.ok(left.distanceTo(right)>3.8);
}
console.log({fixedVertices:still.length,fragmentVertices:loose.length,minima,worst});
writeFileSync(new URL("orbit.json",proof),JSON.stringify({samples,pairs,facingMin,plateMin,jump,movement,minima,worst}));
assert.deepEqual(worst,{});
assert.ok(minima.shard_l>0 && minima.shard_l<.004 && minima.shard_r>0 && minima.shard_r<.004);
