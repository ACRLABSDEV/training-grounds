from pathlib import Path
import json,sys,subprocess,hashlib
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from check import GLB,Surface,checked_poses
import numpy as np
source=here/"inputs"

def motion(fps=60,frame=source):
    clips=json.load(open(frame/"manifest.d/clips.json"))["assets"]["warriorClips"]["clips"]
    assert (frame/"skeleton.json").read_bytes()==(source/"skeleton.json").read_bytes()
    sha=hashlib.sha256((frame/"warrior_clips.glb").read_bytes()).hexdigest()
    poses=checked_poses(clips,"all",fps)
    result=subprocess.run(["node",str(here.parent/"sample.mjs"),str(frame/"warrior_clips.glb"),str(frame/"skeleton.json")],input=json.dumps(poses).encode(),stdout=subprocess.PIPE,check=True)
    it=iter(result.stdout.splitlines())
    meta=json.loads(next(it))
    names=meta["names"]
    world=np.asarray([json.loads(line) for line in it]).reshape(len(poses),-1,4,4).transpose(0,1,3,2)
    bind=np.asarray(meta["bind"]).reshape(-1,4,4).transpose(0,2,1)
    deform=world@np.linalg.inv(bind)[None]
    assert sha==hashlib.sha256((frame/"warrior_clips.glb").read_bytes()).hexdigest(), "Clips changed while sampling"
    return poses,names,deform[:,:len(names)].astype("f"),world[:,:len(names)].astype("f")

def models(names,folder=source):
    gear=GLB(folder/"warrior_armor.glb")
    body=GLB(folder/"warrior_body.glb")
    gear.bind(names)
    body.bind(names)
    slots={n:Surface(gear,n) for n in ["armor_legs","armor_feet","armor_back","armor_waist"]}
    slots.update({n:Surface(body,n) for n in ["Reef_hips","Reef_thighs","Reef_shins","Reef_feet","Reef_Claws"]})
    return slots

def names_for(ob,names):
    return [names[j] for j in ob.model.bones[ob.skin][0]]

if __name__=="__main__":
    poses,names,d,w=motion()
    print("poses",len(poses))
    bones={b["name"]:np.array(b["head"]) for b in json.load(open(source/"skeleton.json"))["bones"]}
    slots=models(names)
    for key,ob in slots.items():
        used=names_for(ob,names)
        print(key,len(ob.xyz),len(ob.faces),{used[j]:len(v) for j,v,p in ob.blocks},flush=True)
    hip=names.index("hips")
    local=np.linalg.inv(d[:,hip,None])@d
    targets=["hips","spine_01","tabard_01","tabard_03","thigh_r","shin_r","foot_r","thigh_l","shin_l","foot_l"]
    for key in targets:
        i=names.index(key)
        print(key,"origin",np.round(bones[key]*1e3))
    print("Pose",*(f'{j:>16}' for j in targets))
    for k,(c,t) in enumerate(poses):
        if k>=16 and not(c=="whirlwind" and round(t*60)%3==0):continue
        fields=[]
        for b in targets:
            p=local[k,names.index(b),:3]@np.array([-.32,.55,-.56,1])
            fields.append("".join(f"{i*1e3:5.0f}" for i in p))
        print(f"{c}@{t:.3f}".ljust(20),*fields)
    for k,(c,t) in enumerate(poses):
        if k>=16 and not(c=="whirlwind" and round(t*60)%3==0):continue
        print(f"{c}@{t:.3f}".ljust(20),*[np.round(local[k,names.index(b),:3]@np.append(bones[b],1)*1e3).astype(int).tolist() for b in ["shin_r","foot_r","shin_l","foot_l"]])
    print("max joint",np.max(abs(local)))

