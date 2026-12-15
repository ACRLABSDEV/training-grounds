import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { AnimationMixer, LoopOnce, Quaternion, Vector3 } from "../../../app/node_modules/three/build/three.module.js";
import { GLTFLoader } from "../../../app/node_modules/three/examples/jsm/loaders/GLTFLoader.js";

const base = new URL("../../../", import.meta.url);
const proof = new URL("gauntlet/rounds/r5/locomotion/", base);
const axis = new Vector3(0,1,0);
const loader = new GLTFLoader();
const hz = 240;
const label = process.argv[2] || "check";
const roles = "run run_l run_r strafe_l strafe_r backpedal backpedal_l backpedal_r walk walk_l walk_r walk_strafe_l walk_strafe_r walk_back walk_back_l walk_back_r turn_l turn_r arrive charge intercept prepull_idle jump land".split(" ");
const guardBegins = ["prepull_idle","jump","charge","intercept"];
const guardEnds = ["prepull_idle","charge","intercept","arrive","land"];

async function model(file) {
  const b = await readFile(file);
  return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),"");
}

function rotationError(a,b) {
  return a.clone().normalize().angleTo(b.clone().normalize())*180/Math.PI;
}

function compare(a,b) {
  const deg = Math.max(...a.q.map((q,i)=>rotationError(q,b.q[i])));
  const mm = a.h.distanceTo(b.h)*1000;
  return {deg,mm};
}

function displacement(points) {
  let span = 0;
  for (let i=1;i<points.length;i++) for (let j=0;j<i;j++)
    span = Math.max(span,points[i].distanceTo(points[j]));
  return span*1000;
}

async function check(version) {
  const dir = new URL("art/"+version+"/",base);
  const review = process.env.LOCOMOTION_REVIEW;
  const asset = review ? new URL(review + (version==="out"?"/preview/":"/next/"),proof)
                       : version==="out" ? new URL("preview/",proof) : dir;
  const {scene} = await model(new URL("warrior_rig.glb",dir));
  const m = JSON.parse(await readFile(new URL("manifest.d/locomotion.json",asset))).assets.warriorLocomotion;
  const yard = version==="out" || process.argv.includes("--compact") ? 2.32/4.5 : .9144;
  const skeleton = await readFile(new URL("skeleton.json",dir));
  assert.equal(m.skeletonSha256,createHash("sha256").update(skeleton).digest("hex"));
  const library = await model(new URL(m.path,asset));
  const combat = await model(new URL("warrior_clips.glb",dir));
  const bytes = await readFile(new URL(m.path,asset));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(m.bytes,bytes.byteLength);
  assert.deepEqual(new Set(library.animations.map(c=>c.name)),new Set(roles));
  assert.deepEqual(new Set(m.bones),new Set(JSON.parse(skeleton).bones.map(b=>b.name)));
  const bones = Object.fromEntries(m.bones.map(n=>[n,scene.getObjectByName(n)]));
  const mixer = new AnimationMixer(scene);
  function open(clip) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset().setLoop(LoopOnce,1).play();
    action.clampWhenFinished = true;
    action.paused = true;
    return t => {
      action.time = Math.min(t,clip.duration);
      mixer.update(0);
      scene.updateMatrixWorld(true);
    };
  }
  const local = ()=>({h:bones.hips.position.clone(),q:m.bones.map(n=>bones[n].quaternion.clone())});
  const measure = n=>new Vector3().setFromMatrixPosition(bones[n].matrixWorld);
  open(combat.animations.find(x=>x.name==="idle_combat"))(0);
  const guard = local();
  let maxGuard = 0, maxSeam = 0, maxSlide = 0, maxDash = 0, samples = 0;
  const records = {};
  const ends = {};
  for (const clip of library.animations) {
    const id = clip.name;
    const meta = m.clips[id];
    const length = meta.duration;
    const exported = library.parser.json.animations.find(a=>a.name===id);
    assert.deepEqual(exported.extras,meta);
    assert.equal(clip.tracks.length,75);
    assert.ok(clip.validate(),id);
    assert.equal(meta.role,id);
    assert.ok(Math.abs(length-clip.duration)<1e-6);
    assert.ok(m.clipsSeconds[id]===length);
    const speed = meta.metersPerSecond;
    const dash = id==="charge" || id==="intercept";
    const pace = dash ? 21 : id.startsWith("walk") ? 2.5 : id.startsWith("backpedal") ? 4.5 :
      id.startsWith("run") || id.startsWith("strafe") ? 7 : 0;
    assert.ok(Math.abs(speed-pace*yard)<1e-8,id+" speed");
    if (meta.strideMeters) assert.ok(Math.abs(meta.strideMeters-length*speed)<1e-8,id+" stride");
    if (dash) {
      const launch = meta.plantWindows.foot_r[0][1];
      const catchTime = meta.plantWindows.foot_l[0][0];
      assert.equal(length,.5);
      assert.equal(meta.markers.foot_l[0],catchTime);
      assert.ok(Math.abs(launch+catchTime-length)<1e-8,id+" support timing");
      assert.ok(Math.abs(speed*launch-21*(2.32/4.5)*2/60)<1e-8,id+" support distance");
    }
    for (const track of clip.tracks) {
      assert.equal(track.times.length,1+Math.round(meta.fps*length),id+" key count");
      assert.ok(track.times.every((t,i,times)=>i===0 ? t===0 : t>times[i-1]),id+" key times");
    }
    const velocity = new Vector3(...(meta.direction??[0,0,0])).multiplyScalar(speed);
    const yaw = meta.yawPerSecond??0;
    const seek = open(clip);
    seek(0);
    const first=local();
    seek(clip.duration);
    const last=local();
    ends[id] = {first,last};
    const startGuard = guardBegins.includes(id) ? compare(guard,first) : undefined;
    const endGuard = guardEnds.includes(id) ? compare(guard,last) : undefined;
    if (startGuard) maxGuard = Math.max(maxGuard,startGuard.deg,startGuard.mm);
    if (endGuard) maxGuard = Math.max(maxGuard,endGuard.deg,endGuard.mm);
    const seam = meta.loop?compare(first,last):undefined;
    if (seam) maxSeam = Math.max(maxSeam,seam.mm,seam.deg);
    const plants = {};
    let worst = 0;
    for (const [leg,windows] of Object.entries(meta.plantWindows)) {
      const ball = leg.replace("foot","toes");
      const spans = [];
      for (const [start,end] of windows) {
        const offsets = [];
        for (let j=0;j<=Math.ceil((end-start)*hz);j++) {
          const time = Math.min(start+j/hz,end);
          seek(time);
          offsets.push(measure(ball).applyAxisAngle(axis,yaw*time).addScaledVector(velocity,time));
        }
        const mm = displacement(offsets);
        worst = Math.max(worst,mm);
        spans.push({start,end,mm});
      }
      plants[leg] = spans;
    }
    if (meta.loop) maxSlide=Math.max(maxSlide,worst);
    if (id==="charge" || id==="intercept") maxDash=Math.max(maxDash,worst);
    const n = Math.round(length*hz);
    let bottom=Infinity, top=-Infinity, maxAngle=0, angleKey, peakFoot=0;
    let previous;
    for (let i=0;i<=n;i++) {
      const t = length*i/n;
      seek(t);
      samples++;
      assert.ok(measure("root").length()<1e-6 && rotationError(bones.root.quaternion,new Quaternion())<.001);
      const y = measure("hips").y;
      top=Math.max(top,y);
      bottom=Math.min(bottom,y);
      peakFoot=Math.max(peakFoot, ...["l","r"].map(s=>measure("foot_"+s).y));
      if(i%(hz/60)===0) {
        const here = local();
        if (previous) for (const [k,q] of here.q.entries()) {
          const angle = rotationError(q,previous.q[k]);
          if (angle>maxAngle) {
            maxAngle=angle;
            angleKey=[m.bones[k],i*60/hz];
          }
        }
        previous=here;
      }
    }
    records[id] = {plants,worst,hipTravelCM:(top-bottom)*100,peakFoot,maxAngle,angleKey,seam,startGuard,endGuard};
    console.log(version,id,"slip mm",worst.toFixed(3),"max deg/frame",maxAngle.toFixed(1),angleKey);
  }
  const jumpLand = compare(ends.jump.last,ends.land.first);
  const summary = {version,sha256,samples,hz,maxGuard,maxSeam,maxSlide,maxDash,jumpLand};
  console.log(summary);
  await writeFile(new URL(label+"-"+version+".json",proof),JSON.stringify({summary,records},null,2)+"\n");
  return summary;
}

const results = [await check("out"),await check("next")];
for(const r of results) {
  assert.ok(r.maxGuard<.001 && r.maxSeam<.001);
  assert.ok(r.jumpLand.deg<.001 && r.jumpLand.mm<.001);
  assert.ok(r.maxSlide<2 && r.maxDash<2);
}
