from pathlib import Path
import json,sys,hashlib
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here/"contacts/hem"))
from motion import motion,GLB,Surface,np
from mathutils.bvhtree import BVHTree

out=here.parents[2]/"out"
samples,names,D,world=motion(20,out)
idx=names.index("spine_04")
local=np.linalg.inv(D[:,idx,None])@D
body=GLB(out/"warrior_body.glb")
gear=GLB(out/"warrior_armor.glb")
for model in (body,gear):model.bind(names)
layers={n:Surface(body,n) for n in ("Reef_Crest","Reef_Strands","Reef_torso","Reef_upperArms")}
layers.update({n:Surface(gear,n) for n in ("armor_head","armor_back","armor_shoulder")})
def area(x,a,b):
    v=x.source[:,1]
    return x.faces[((v>a)&(v<b))[x.faces].all(axis=1)]
def tree(x,faces):
    v,p=np.unique(faces,return_inverse=True)
    return BVHTree.FromPolygons(x.xyz[v].tolist(),p.reshape(-1,3).tolist(),all_triangles=True)
sliced={
    "hair":("Reef_Crest",area(layers["Reef_Crest"],1.5,2.26)),
    "fringe":("Reef_Strands",area(layers["Reef_Strands"],1.5,2.26)),
    "sock":("armor_head",area(layers["armor_head"],1.5,2.09)),
    "body":("Reef_torso",area(layers["Reef_torso"],1.25,2.04)),
    "arm":("Reef_upperArms",area(layers["Reef_upperArms"],1.27,2.1)),
    "fur":("armor_back",area(layers["armor_back"],1.27,2.1)),
    "plate":("armor_shoulder",area(layers["armor_shoulder"],1.27,2.1))}
tables={}
for k,(n,f) in sliced.items():
    tables[k]=[np.full((91,121),np.inf,dtype="f"),np.full((91,121),-np.inf,dtype="f")]
pairs=[(a,b) for a in ("hair","fringe","sock") for b in ("body","arm","fur","plate")]
result={a+"/"+b:[] for a,b in pairs}
for i,W in enumerate(local):
    mats={b:{0:W[b.bones[0][0],:3]} for b in (body,gear)}
    for x in layers.values():x.update(W,mats)
    acc={}
    for k,(n,f) in sliced.items():
        x,y,z=layers[n].xyz[np.unique(f)].T
        u=np.clip(np.round(x/.01+60).astype(int),0,120)
        v=np.clip(np.round((2.20-y)/.01).astype(int),0,90)
        np.minimum.at(tables[k][0],(v,u),-z)
        np.maximum.at(tables[k][1],(v,u),-z)
        acc[k]=tree(layers[n],f)
    for a,b in pairs:
        hits=acc[a].overlap(acc[b])
        if hits:result[a+"/"+b].append([*samples[i],len(hits)])
    if i==15:print("Held", {k:len(x) for k,x in result.items()},flush=True)
    if i%100==0:print(i,flush=True)
print("All",len(samples),{k:len(x) for k,x in result.items()})
(here/"valley.json").write_text(json.dumps(result)+"\n")
np.savez(here/"valley.npz",**tables)
for i in range(15,78,5):
    row=[]
    for j in range(10,111,5):
        region=np.s_[i-2:i+3,j-2:j+3]
        mn=min(tables[k][0][region].min() for k in ("hair","fringe","sock"))
        mx=tables["body"][1][region].max()
        row.append(f"{(mn-mx)*1000:4.0f}" if np.isfinite(mn) and np.isfinite(mx) else f"{mn*1000:3.0f}*" if np.isfinite(mn) else "   -")
    print(2200-i*10," ".join(row))

