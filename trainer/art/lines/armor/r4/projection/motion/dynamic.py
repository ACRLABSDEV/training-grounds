import json
import sys
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
sys.path.insert(0,str(here.parents[1]/"contacts"))
from check import GLB,Surface
from explore import form,data
out=here.parents[5]/"art/out"
play=json.loads((here/"play.json").read_text())
rig=GLB(out/"target.glb")
assert rig.sha==play["hashes"]["target"]
dummy=Surface(rig,"Bellwether")
skin=rig
gear=GLB(out/"weapons.glb")
current=Surface(gear,"mace","hand_r")
print("Current",gear.sha,"equals frozen fur vertices",np.array_equal(current.source,data["fur_v"]),"faces",np.array_equal(current.faces,data["fur_t"]),flush=True)
tests=json.loads((here/"sweep.json").read_text())["current"]
search=json.loads((here/"search.json").read_text())
newer=json.loads((here/"search-live.json").read_text())
params={k:v["params"] for k,v in tests.items() if k in ["r3","fur","length0.025","length0.05","tilt4","tilt8","tilt12","tilt16","tilt20","tilt30","tilt50","sweep0.05","sweep0.1","sweep0.15","scale0.9","scale1.1","scale1.2","tall","wide","asym"]}
for i,r in enumerate(search):
    if any(r["params"]==z["params"] for z in newer):params["case"+str(i)]=r["params"]
for i,r in enumerate(newer):
    if i<5 or r["kind"]=="tilt":params["live"+str(i)]=r["params"]
if not np.array_equal(current.source,data["fur_v"]):
    params["published"]={}
meshes={k:np.c_[v,np.ones(len(v))] for k,opts in params.items() for v in [current.source if k=="published" else form(opts)]}
faces={k:data[k+"_t"].tolist() for k in ("r3","fur")}
faces["published"]=current.polygons
results={k:[] for k in meshes}
entries=[]
for e in play["entries"]:
    entries.append({k:v for k,v in e.items() if k!="states"})
    for k in results:results[k].append([])
    for state in e["states"]:
        skin=np.asarray(state["target"]).reshape(-1,4,4).transpose(0,2,1)[:,:3]
        dummy.update(None,{rig:{dummy.skin:skin}})
        prop=np.asarray(state["prop"]).reshape(4,4)[:,:3]
        located={k:v@prop for k,v in meshes.items()}
        world=np.concatenate(list(located.values()))
        lo,hi=world.min(axis=0),world.max(axis=0)
        p=dummy.xyz
        f=dummy.faces
        bits=np.zeros(len(p),np.uint8)
        for i in range(3):
            bits[p[:,i]<lo[i]]|=1<<i
            bits[p[:,i]>hi[i]]|=8<<i
        subset=f[(bits[f[:,0]]&bits[f[:,1]]&bits[f[:,2]])==0]
        tree=None
        if len(subset):
            ids,idx=np.unique(subset,return_inverse=True)
            tree=BVHTree.FromPolygons(p[ids].tolist(),idx.reshape(-1,3).tolist(),all_triangles=True)
        for k,points in located.items():
            pairs=0
            if tree:
                bvh=BVHTree.FromPolygons(points.tolist(),faces.get(k,faces["fur"]),all_triangles=True)
                pairs=len(bvh.overlap(tree))
            results[k][-1].append(pairs)
valid=np.array([e["damage"]>0 for e in entries])
whites=np.array([e["source"] in ("mh_white","heroic_strike") for e in entries])&valid
base=np.asarray(results["fur"])>0
summary={}
for k,v in results.items():
    m=np.asarray(v)>0
    summary[k]=dict(
        valid=m[valid].sum(axis=0).tolist(),
        whites=m[whites].sum(axis=0).tolist(),
        diff=(m!=base).sum(axis=0).tolist(),
        gained=np.flatnonzero((m&~base)[:,1]&valid).tolist(),
        lost=np.flatnonzero((~m&base)[:,1]&valid).tolist()
    )
    print(k,summary[k])
print("Valid",int(valid.sum()),"white+hero",int(whites.sum()))
for i,e in enumerate(entries):print(i,e["source"],e["frame"],e["result"],results["fur"][i])
(here/"dynamic.json").write_text(json.dumps(dict(hashes=play["hashes"],entries=entries,summary=summary,results=results,params=params),indent=1)+"\n")
