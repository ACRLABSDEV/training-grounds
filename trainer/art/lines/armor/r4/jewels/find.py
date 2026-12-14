import sys,json,subprocess,math,hashlib
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here.parent/"contacts"))
from check import GLB,Surface,out
def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()
def read(path):
    return json.loads(path.read_bytes())
def save(name,data):
    (here/(name+".json")).write_text(json.dumps(data,indent=2)+"\n")
rig=out/"skeleton.json"
clips=out/"warrior_clips.glb"
zones=read(out/"manifest.d/body.json")["assets"]["warriorBody"]["regions"]
manifest=read(out/"manifest.d/armor.json")["assets"]
slots=manifest["warriorArmor"]["slots"]
mounts=manifest["weapons"]["slots"]
hidden={m for piece in slots.values() for r in piece["hides"] for m in zones[r]}
assets=[GLB(out/name) for name in ("warrior_armor.glb","warrior_body.glb","weapons.glb")]
gear,body,props=assets
samples=[["idle_combat",.50],["attack_mh",.25],["attack_oh",.25],["idle_combat_2",.5],["idle_combat_3",.5],["whirlwind",.25],["whirlwind",.40],["heroic_strike",.25],["execute",.30],["bloodthirst",.25],["attack_mh_2",.25],["sunder_armor",.25],["battle_shout",.25],["recklessness",.3]]
checksums={m.path.name:m.sha for m in assets}
checksums.update({p.name:digest(p) for p in [rig,clips]})
engine=subprocess.run(["node",str(here.parent/"contacts/sample.mjs"),str(clips),str(rig)],input=json.dumps(samples).encode(),stdout=subprocess.PIPE,check=True)
assert digest(clips)==checksums[clips.name]
lines=iter(engine.stdout.splitlines())
meta=json.loads(next(lines))
for model in assets:model.bind(meta["names"])
worn={v["model"]:len(meta["names"])+meta["mounts"].index(v["socket"]) for v in mounts.values()}
meshes={name:Surface(gear,name) for name in gear.meshes}
meshes.update({name:Surface(body,name) for name in body.meshes if name not in hidden})
meshes.update({k:Surface(props,k,socket) for k,socket in worn.items()})
jewels=["armor_finger1","armor_finger2"]
joints={b["name"]:b for b in read(rig)["bones"]}
def pose(world):
    skin={model:model.matrices(world) for model in assets[:2]}
    faces=[]
    centers=[]
    indices=[]
    shift=0
    for i,(name,s) in enumerate(meshes.items()):
        s.update(world,skin)
        s.xyz[:]=s.xyz*[-1,1,-1]+[0,0,2.32]
        faces.append(s.faces+shift)
        indices.extend([i+1]*len(s.faces))
        centers.append(s.xyz)
        shift+=len(s.xyz)
    xyz=np.concatenate(centers)
    tris=np.concatenate(faces)
    tree=BVHTree.FromPolygons(xyz.tolist(),tris.tolist(),all_triangles=True)
    return tree,np.asarray(indices),xyz,tris
def ring_data(name):
    m=meshes[name]
    labels=m.materials.astype(str)
    gem=(labels=="Foundry_steel")&(m.source[m.faces].mean(axis=1)[:,2]<.126)
    center=(m.xyz.min(axis=0)+m.xyz.max(axis=0))*.5
    focal=m.xyz[m.faces[gem]].mean(axis=(0,1))
    normal=focal-center
    normal/=np.linalg.norm(normal)
    return m,gem,center,focal,normal
def sweep(name,clip,t,tree,ids):
    mesh,gem,center,focal,normal=ring_data(name)
    assert 20<=sum(gem)<=50
    faces=mesh.xyz[mesh.faces]
    centers=faces.mean(axis=1)
    area=np.cross(faces[:,1]-faces[:,0],faces[:,2]-faces[:,0])*.5
    tag=list(meshes).index(name)+1
    def test(d):
        q=center+.3*(focal-center)
        origin=q+.72*d
        if min(origin[2],center[2])<1.03 or origin[1]<.45:return
        to=origin-centers
        depth=to@d
        weighted=np.einsum('ij,ij->i',area,to)/depth**3
        mask=weighted>0
        total=weighted[gem&mask].sum()
        visible=0
        stone=0
        for j in np.flatnonzero(mask):
            point,n,face,dist=tree.ray_cast(origin,to[j]*-1)
            if face is None or ids[face]!=tag: continue
            if abs(dist-np.linalg.norm(to[j]))>.0002: continue
            visible+=weighted[j]
            if gem[j]:stone+=weighted[j]
        score=float(visible+8.5*stone)
        camera=dict(lookAt=list(map(float,q)),height=0,distance=.72,pitch=float(np.arcsin(d[1])),yaw=float(np.arctan2(d[0],d[2])),fov=26)
        return dict(key=name.replace("armor_finger","ring_"),clip=clip,t=t,view=camera,score=score,gem=float(stone),total=float(total),visible=float(visible),origin=list(map(float,origin)))
    n=115
    k=np.arange(n)
    y=1-2*(k+.5)/n
    a=(3-math.sqrt(5))*math.pi*k
    directions=np.stack([np.sin(a)*np.sqrt(1-y*y),y,np.cos(a)*np.sqrt(1-y*y)],axis=1)
    rows=[test(d) for d in directions if d@normal>-.05]
    rows=[r for r in rows if r]
    return sorted(rows,key=lambda d:-d['score'])[:4]
search={name:[] for name in jewels}
worlds={}
for (clip,t),line in zip(samples,lines):
    world=np.asarray(json.loads(line)).reshape(-1,4,4).transpose(0,2,1)
    worlds[(clip,t)]=world
if __name__=="__main__":
    for (clip,t),world in worlds.items():
        tree,ids,xyz,tris=pose(world)
        for k in jewels:
            rows=sweep(k,clip,t,tree,ids)
            search[k].extend(rows)
            if rows:print(clip,t,k,'score',round(rows[0]['score'],6),'gem',round(rows[0]['gem'],6),flush=True)
    for name in search:search[name].sort(key=lambda d:-d['score'])
    save('rankings',dict(checksums=checksums,candidates=search))
    for name in jewels:print(name,search[name][0],flush=True)
