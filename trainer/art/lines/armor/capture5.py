from pathlib import Path
import argparse
import json

proof=Path(__file__).resolve().parents[3]/"gauntlet/rounds/r5/armor"
cli=argparse.ArgumentParser()
cli.add_argument("name")
cli.add_argument("--close",action="store_true")
cli.add_argument("--swings",action="store_true")
cli.add_argument("--manual",action="store_true")
cli.add_argument("--preview-camera",action="store_true")
args=cli.parse_args()
assert args.name.replace("-","").isalnum()
folder=proof/args.name
info=json.loads((folder/"input.json").read_text())
clips=json.loads((folder/"clips.json").read_text())["assets"]["warriorClips"]["clips"]
steps=[]
def cmd(op,**params):
    steps.append(dict(do=op,quiet=True,**params))
def js(expr):
    cmd("eval",js=expr)
def shot(file):
    cmd("shot",path=str(folder/(file+".png")))
def pose(clip,t):
    js(f'__trainer.pose("warrior","{clip}",{t});true')
def view(v):
    js(f"__trainer.view({json.dumps(v)});true")
def frames(prefix,n,dt=1/30):
    cmd("frames",count=n,dt=dt,prefix=prefix,dir=str(folder/"frames"),clip=dict(x=702,y=398,width=324,height=286),quality=98)
cmd("viewport",w=3456,h=2234)
cmd("open",query="?duration=30")
js("__trainer.freeze(true);__trainer.hud(false);__trainer.stats().triangles")
js("""(async()=>{const hashes={};for(const n of """+json.dumps(list(info["hashes"].keys()))+"""){const raw=await(await fetch('./assets/'+n)).arrayBuffer();hashes[n]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('')}return hashes})()""")
js("__trainer.pose('target','idle',0);true")
view(dict(distance=33.986,yaw=.415,pitch=.3855,height=1.784,fov=54,lookAt=[0,0,2.32]) if args.preview_camera else "play")
for clip,t in [("idle_combat",.5),("attack_mh",.25),("attack_oh",.25)]:
    pose(clip,t)
    shot(f"play2x_{clip}_{round(100*t):03}")
js("typeof __trainer.scene==='function'?__trainer.scene():null")
cmd("viewport",w=1728,h=1117)
if args.swings:
    for clip,row in clips.items():
        if not row.get("trailHands"):continue
        t=row["markers"]["contact"]
        js(f'__trainer.play("warrior","{clip}");__trainer.fastForward({max(0,t-3/30)});true')
        frames(clip,7)
if args.close:
    pose("idle_combat",.5)
    for mode in ("warrior_back","warrior_front","warrior_side","warrior_close"):
        view(mode)
        shot(mode)
    for clip,t,rot,pitch in [("whirlwind",.4,4.04,.1),("whirlwind",.25,1.571,.1),("whirlwind",.25,0,.45),("sunder_armor",.25,4.04,.1),("execute",.3,-1.571,.1),("potion",.3,-1.571,.1),("idle_combat",.5,4.04,.1)]:
        pose(clip,t)
        view(dict(distance=5.4,yaw=rot,pitch=pitch,height=1.39,fov=35,lookAt=[0,0,2.32]))
        shot(clip+"_"+str(rot).replace(".","_"))
if args.manual:
    cmd("open",query="?duration=30")
    js("__trainer.freeze(true);true")
    cmd("start",mode="manual",seed=7)
    js("__trainer.freeze(true);true")
    cmd("realkey",k="KeyX")
    cmd("realkey",k="Digit2")
    frames("approach",23)
    cmd("realkey",k="Digit8")
    frames("fight",17)
    js("({phase:__trainer.state().phase,t:__trainer.state().t})")
    shot("manual")
    cmd("keydown",k="KeyD")
    frames("move",9)
    cmd("keyup",k="KeyD")
    cmd("realkey",k="Space")
    frames("air",18)
    cmd("ff",s=31)
    shot("results")
(folder/"steps.json").write_text(json.dumps(steps,indent=2)+"\n")
print(args.name,len(steps),"steps")
