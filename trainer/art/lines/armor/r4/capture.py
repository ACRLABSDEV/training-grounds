import json,sys,time,hashlib,re
from pathlib import Path

here=Path(__file__).resolve().parent
root=here.parents[3]
name=sys.argv[1]
assert re.fullmatch("armor-r4-[a-z0-9-]+",name)
folder=here/"runs"/name
folder.mkdir(parents=True,exist_ok=True)
queue=root/".eyes/requests"
result=root/".eyes/results"/name
assert not result.exists() and not (queue/(name+".json")).exists() and not (root/".eyes/taken"/(name+".json")).exists()
full="full" in sys.argv
quick="quick" in sys.argv
steps=[]
def step(cmd,**data):
    steps.append(dict(do=cmd,quiet=cmd!="eval" or "quiet" not in data,**{k:v for k,v in data.items() if k!="quiet"}))
def js(code):
    step("eval",js=code)
def photo(label):
    step("wait",ms=250)
    step("shot",path=label+".png")
def pose(clip,t):
    js(f"__trainer.pose('warrior','{clip}',{t})")
def view(key):
    js(f"__trainer.view('{key}')")
def view_pose(key,clip,t,yaw,pitch=.1,d=6.5,h=1.4):
    pose(clip,t)
    js(f"__trainer.view({{distance:{d},yaw:{yaw},pitch:{pitch},height:{h},fov:35,lookAt:[0.1,0,2.0]}})")
    photo(key)
step("viewport",w=3456,h=2234)
step("open",query="?duration=120")
step("wait",ms=1500)
js("__trainer.hud(false)")
view("play")
js("__trainer.freeze(true)")
poses=[("idle_combat",.5),("idle_combat_2",.5),("attack_mh",.25),("attack_oh",.25),("whirlwind",.25),("heroic_strike",.25)]
for clip,t in poses[:3 if quick else 6 if full else 4]:
    pose(clip,t)
    photo(f"play2x_{clip}_{round(t*100):03}")
step("eval",js="(()=>{const {frameTimesMs,...stats}=__trainer.stats();return stats})()",quiet=False)
step("viewport",w=1728,h=1117)
pose("idle_combat",.5)
for key in (["warrior_back"] if quick else ["warrior_back","warrior_side","warrior_close","warrior_front"]):
    view(key)
    photo(key)
if not quick:
    view_pose("idle_high","idle_combat",.5,0,.45)
    view_pose("swing_high","attack_mh",.25,0,.45)
    view_pose("execute_side","execute",.30,1.5708)
    view_pose("whirlwind_front","whirlwind",.4,4.18)
if full:
    for key,clip,t,yaw,pitch in [
        ("idle_ear","idle_combat",.50,4.18,.1),("sunder_helm","sunder_armor",.25,4.18,.1),
        ("whirlwind_side","whirlwind",.25,-1.5708,.1),("whirlwind_high","whirlwind",.25,0,.45),
        ("offhand_high","attack_oh",.25,0,.45),("battle_high","battle_shout",.25,0,.45),
        ("heroic_back","heroic_strike",.25,0,.45),("shout_back","recklessness",.3,0,.45),
        ("overhand_back","attack_mh_2",.25,0,.45),("whirlwind_late","whirlwind",.4,0,.45),
        ("sunder_back","sunder_armor",.25,0,.1),("execute_back","execute",.3,0,.1),
        ("bloodthirst_side","bloodthirst",.25,-1.5708,.1),("dynamite_side","dynamite",.3,-1.5708,.1)]:
        view_pose(key,clip,t,yaw,pitch)
    for label,clip,t,yaw in [
        ("tile_a","whirlwind",.4,4.04),("tile_e","sunder_armor",.25,4.04),
        ("tile_f","idle_combat",.50,4.04),("tile_h","whirlwind",.25,1.5708),("tile_l","execute",.30,-1.5708)]:
        view_pose(label,clip,t,yaw,.1,5,1)
if "rings" in sys.argv:
    for entry in json.loads((here/"jewels/views.json").read_bytes()):
        pose(entry["clip"],entry["t"])
        js("__trainer.view("+json.dumps(entry["view"])+")")
        photo(entry["key"])
names=["warrior_armor.glb","weapons.glb","warrior_body.glb","warrior_clips.glb","target.glb","yard.glb","horizon.glb","skeleton.json"]
expect={k:hashlib.sha256((root/"art/out"/k).read_bytes()).hexdigest() for k in names}
for kind in ("armor","clips"):
    (folder/(kind+".json")).write_bytes((root/"art/out/manifest.d"/(kind+".json")).read_bytes())
(folder/"warrior_clips.glb").write_bytes((root/"art/out/warrior_clips.glb").read_bytes())
(folder/"expected.json").write_text(json.dumps(expect,indent=2)+"\n")
step("eval",js="""(async()=>{const out={};for(const n of """+json.dumps(names)+"""){const raw=await (await fetch('./assets/'+n)).arrayBuffer();out[n]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw))).map(b=>b.toString(16).padStart(2,'0')).join('')}return out})()""",quiet=False)
steps.insert(next(i for i,s in enumerate(steps) if s.get("do")=="shot"),steps.pop())
if "jewels" in sys.argv:
    steps=[s for s in steps if s["do"]!="shot" or s["path"].startswith("ring_")]
if "spin" in sys.argv or "fight" in sys.argv:
    check=next(s for s in steps if "crypto.subtle" in s.get("js",""))
    stats=next(s for s in steps if "frameTimesMs" in s.get("js",""))
    steps=[s for s in steps[:3]]
    steps.append(check)
    preview="spin" in sys.argv
    step("eval",js="__trainer.freeze(true); 1")
    if not preview:
        step("start",mode="autopilot",seed=7,skipPrepull=True,quiet=False)
        step("eval",js="({phase:__trainer.state().phase,time:__trainer.state().t})",quiet=False)
    js("__trainer.hud(false)")
    view("play")
    step("eval",js="__trainer.freeze(true); 1")
    if preview:
        js("__trainer.play('warrior','whirlwind')")
    frames=folder/"frames"
    frames.mkdir(exist_ok=False)
    step("frames",count=45 if preview else 48,dt=1/60 if preview else 1/30,dir=str(frames),prefix="f",quality=97,clip=dict(x=1456,y=884,width=544,height=448))
    steps.append(stats)
    photo("end")
    js("__trainer.freeze(false); 1")
req=json.dumps(dict(video=False,steps=steps),indent=2)+"\n"
(folder/"request.json").write_text(req)
temp=queue/(name+".json.tmp")
temp.write_text(req)
temp.replace(queue/(name+".json"))
print("Submitted",name,len(steps),flush=True)
for _ in range(36):
    if (result/"done.json").exists():
        print((result/"done.json").read_text())
        sys.dont_write_bytecode=True
        from observed import record
        record(name)
        break
    time.sleep(5)
else:print("Queued or processing",name)

