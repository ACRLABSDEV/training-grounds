import json
import subprocess
import sys
from pathlib import Path
import numpy as np

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
root = here.parents[5]
out = root / "art/out"
r3 = root / "gauntlet/rounds/r3/snap10/dist/assets"
contacts = here.parents[1] / "contacts"
sys.path.insert(0, str(contacts))
from check import GLB, Surface

def sample(assets, label, data, hashes, clips=None):
    source = clips if clips else assets/"warrior_clips.glb"
    model = GLB(source)
    gear = GLB(assets/"weapons.glb")
    prop = Surface(gear, "mace", "hand_r")
    target = GLB(assets/"target.glb")
    targetMesh = Surface(target, "Bellwether")
    hashes[label] = dict(clip=model.sha, gear=gear.sha, target=target.sha)
    data[label+"_v"] = prop.source
    data[label+"_t"] = prop.faces
    data[label+"_tv"] = targetMesh.source * [-1,1,-1] + [0,0,2.32]
    data[label+"_tt"] = targetMesh.faces
    clips = [(c["name"],c["extras"]) for c in model.doc["animations"] if "r" in c["extras"]["trailHands"]]
    poses = [(name, meta["markers"]["contact"] + n/30) for name, meta in clips for n in range(-2,3)]
    poses += [("idle_combat",.5),("attack_mh",.25),("attack_oh",.25)]
    raw = subprocess.check_output(["node",str(contacts/"sample.mjs"),str(source),str(assets/"skeleton.json")],input=json.dumps(poses).encode())
    header, *frames = [json.loads(row) for row in raw.splitlines()]
    i = len(header["names"]) + header["mounts"].index("hand_r")
    mats = np.array(frames).reshape(len(frames),-1,4,4)[:,i]
    data[label+"_m"] = mats[:-3].reshape(len(clips),5,4,4)
    data[label+"_play"] = mats[-3:]
    data[label+"_names"] = np.array([k for k,_ in clips])
    print(label,hashes[label], prop.source.min(axis=0), prop.source.max(axis=0),len(prop.faces),len(targetMesh.faces), flush=True)

if __name__=="__main__":
    data = {}
    hashes = {}
    name=sys.argv[sys.argv.index("--")+1] if "--" in sys.argv else "poses"
    assert name.replace("-","").isalnum()
    sample(out,"fur",data,hashes)
    sample(r3,"r3",data,hashes)
    np.savez_compressed(here/(name+".npz"),**data)
    (here/(name+".json")).write_text(json.dumps(hashes,indent=2)+"\n")
