import sys
import json
import numpy as np
from pathlib import Path
from math import radians
from mathutils import Matrix,Quaternion

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from motion import proof,GLB,Surface,sample,next_set

args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
src=proof/(args[0] if args else "contacts7")
assets=proof/args[1]/"assets" if args else src
summary=json.loads((src/"clips.json").read_bytes())
avatar=GLB(assets/"warrior_body.glb")
kit=GLB(assets/"warrior_armor.glb" if args else proof/"pass7/warrior_armor.glb")
assert avatar.sha==summary["hashes"]["warrior_body.glb"]
assert kit.sha==summary["hashes"]["warrior_armor.glb"]
tasks=[]
for name,hits in summary["frames"].items():
    keys=[]
    if any("Ivory" in k for k in hits):keys.append("head")
    if any("Crest" in k or "Strands" in k for k in hits):keys.append("braid")
    if any("mace/" in k for k in hits):keys.append("mace")
    for k in keys:tasks.append((name.split("@")[0],float(name.split("@")[1]),k))
header,bind,worlds=sample(assets/"warrior_clips.glb",next_set/"skeleton.json",[(s,t) for s,t,key in tasks])
ids={n:i for i,n in enumerate(header["names"])}
for obj in (avatar,kit):obj.bind(header["names"])
shoulder=Surface(kit,"armor_shoulder")
coat=Surface(kit,"armor_back")
legs=Surface(kit,"armor_legs")
parts={"head":[Surface(avatar,"Reef_Ivory")],"braid":[Surface(avatar,"Reef_Crest"),Surface(avatar,"Reef_Strands")]}
if args:
    parts["mace"]=[Surface(GLB(assets/"weapons.glb"),"mace",len(ids)+header["mounts"].index("hand_r"))]
    parts["head"].extend(parts["braid"])
def q(a):return Matrix(a[:3,:3]).to_quaternion()
def turn(axis,angle):return Quaternion(axis,radians(angle))
def patch(world,key,xyz):
    adjusted=world.copy()
    rot={n:q(world[i])@q(bind[i]).inverted() for n,i in ids.items() if n in ["head","neck","spine_04","braid_01"]}
    x,y,z=xyz
    if key=="mace":
        i=parts[key][0].socket
        R=np.asarray((turn((0,1,0),y)@turn((1,0,0),x)@turn((0,0,1),z)).to_matrix())
        adjusted[i,:3,:3]=R@world[i,:3,:3]
        return adjusted
    if key=="head":
        joint="head"
        target=turn((0,1,0),y)@rot[joint]@turn((1,0,0),x)@turn((0,0,1),z)
        src=world[ids["head"],:3,3]
        neck=world[ids["neck"],:3,3]
        delta=np.asarray((rot["spine_04"].slerp(target,.48)@rot["neck"].inverted()).to_matrix())
        dst=neck+delta@(src-neck)
        names=["head","jaw","braid_01","braid_02","braid_03","braid_04"]
    else:
        joint="braid_01"
        target=rot["head"]@turn((0,0,1),z)@turn((1,0,0),x)@turn((0,1,0),y)@rot["head"].inverted()@rot[joint]
        src=dst=world[ids[joint],:3,3]
        names=["braid_01","braid_02","braid_03","braid_04"]
    R=np.asarray((target@rot[joint].inverted()).to_matrix())
    for n in names:
        i=ids[n]
        adjusted[i,:3,:3]=R@world[i,:3,:3]
        adjusted[i,:3,3]=R@(world[i,:3,3]-src)+dst
    return adjusted


def choices(key):
    directions=[(0,1,0),(0,-1,0),(-1,0,0),(1,0,0),(0,0,1),(0,0,-1)]
    directions+=([(-1,1,0),(-1,-1,0)] if key=="head" else [(1,0,1),(-1,0,1),(1,0,-1),(-1,0,-1)])
    for t in ((2,4,6,8,10,12,16,20,24) if args else (5,10,15,20,25,30)):
        for x,y,z in directions:yield (x*t,y*t,z*t)


output={}
for (name,t,key),world in zip(tasks,worlds):
    static=[legs] if key=="mace" else [shoulder,coat] if args or key=="braid" else [shoulder]
    for p in static:p.update(world,{kit:kit.matrices(world)})
    candidates=[]
    for xyz in choices(key):
        moved=patch(world,key,xyz)
        skin=avatar.matrices(moved)
        for p in parts[key]:
            p.update(moved,{avatar:skin})
            if any(f.tree().overlap(p.tree()) for f in static):break
        else:
            candidates.append(xyz)
            if len(candidates)>=4:break
    print(name,round(t*30,2),key,candidates,flush=True)
    output[name+"@"+str(t)+"_"+key]=dict(key=key,deltas=candidates)
(src/"offsets.json").write_text(json.dumps(output,indent=2)+"\n")
