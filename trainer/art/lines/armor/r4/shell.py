import json,sys,time,hashlib
from pathlib import Path
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path[:0]=[str(here.parent),str(here.parents[1]/"skeleton"),str(here/"contacts/hem")]
from motion import GLB, Surface, motion, np
from hood import hood,series,V
from mathutils.bvhtree import BVHTree
out=here.parents[2]/"out"
arg=sys.argv[sys.argv.index('--')+1:]
key=arg[0]
fps=int(arg[1]) if len(arg)>1 else 10
spec=json.loads((out/"skeleton.json").read_bytes())
cache=here/"poses"/(hashlib.sha256((out/"warrior_clips.glb").read_bytes()).hexdigest()[:8]+f"-{fps}.npz")
cache.parent.mkdir(exist_ok=True)
if cache.exists():
    data=np.load(cache)
    poses,names,D,world=list(zip(data["names"],data["times"])),list(data["bones"]),data["D"],data["world"]
else:
    poses,names,D,world=motion(fps,out)
    np.savez(cache,names=[p[0] for p in poses],times=[p[1] for p in poses],bones=names,D=D,world=world)
shell,height=hood(spec)
hip=next(b["head"][1] for b in spec["bones"] if b["name"]=="hips")
warrior=GLB(out/"warrior_body.glb")
gear=GLB(out/"warrior_armor.glb")
prop=GLB(out/"weapons.glb")
for m in [gear,warrior,prop]:m.bind(names)
ix=names.index("spine_04")
D=np.linalg.inv(D[:,ix,None])@D
profiles={name:Surface(warrior,name) for name in ["Reef_Crest","Reef_Strands","Reef_head","Reef_torso"]}
profiles.update({name:Surface(gear,name) for name in ["armor_waist","armor_shoulder"]})
for n,m in profiles.items():
    mask=(m.source[:,2]<.169)&(m.source[:,1]>.99)
    m.faces=m.faces[mask[m.faces].any(axis=1)]
    m.polygons=m.faces.tolist()
profiles["ranged"]=Surface(prop,"ranged",len(names))
ranged=profiles["ranged"]
ranged.xyz[:]=ranged.source*[-1,1,-1]+np.asarray(spec["sockets"]["back"]["position"])
ranged.bvh=None
nu,nv=28,38
points=[shell(u,y)+(-.010) for y in series(nv,height,hip) for u in series(nu,-1,1)]
poly=[[j*(nu+1)+i+k for k in seq] for j in range(nv) for i in range(nu) for seq in [[0,1,nu+2],[nu+2,nu+1,0]]]
w=np.zeros((len(points),len(names)),dtype="f")
for i,p in enumerate(points):
    for k,v in sorted(p.w.items(),key=lambda kv:-kv[1])[:4]:w[i,names.index(k)]=v
w/=w.sum(axis=1,keepdims=True)
B=np.array([list(p.p)+[1] for p in points],dtype="f")
blocks=[(b,np.where(w[:,b]>0)[0]) for b in np.flatnonzero(w.max(axis=0))]
def deform(d):
    pts=np.zeros((len(points),3),"f")
    for b,col in blocks:
        pts[col]+=(B[col]@d[b,:3].T)*w[col,b,None]
    return pts
groups={n:[] for n in profiles}
grids={n:np.zeros((nv,nu),int) for n in profiles}
for i,(pose,d) in enumerate(zip(poses,D)):
    xyz=deform(d)
    tree=BVHTree.FromPolygons(xyz.tolist(),poly,all_triangles=True)
    skin={model:{0:d[model.bones[0][0],:3]} for model in (warrior,gear)}
    for n,m in profiles.items():
        if n!="ranged":m.update(d,skin)
        hits=tree.overlap(m.tree())
        if not hits:continue
        tiles=np.unique(np.asarray(hits)[:,0]//2)
        grids[n][tiles//nu,tiles%nu]+=1
        faces=np.unique(np.asarray(poly)[np.asarray(hits)[:,0]])
        raw=B[faces,:3]*1000
        groups[n].append([str(pose[0]),round(float(pose[1]),4),len(hits),np.array([raw.min(0),raw.mean(0),raw.max(0)]).astype(int).tolist()])
    if i==15:print("Holds", {n:len(v) for n,v in groups.items()},flush=True)
print("All",len(D),{n:len(v) for n,v in groups.items()})
for label in ["Reef_Crest","Reef_Strands","Reef_head","Reef_torso","armor_waist","ranged","armor_shoulder"]:
    g=groups[label]
    if g:print(label,max(g,key=lambda a:a[2]))
def digit(n):return "." if n==0 else str(n) if n<10 else "x" if n<=20 else "#"
print("      Hair                         Body                         Ranged                       Shoulder")
for i in range(nv):
    print(int(B[i*(nu+1),1]*1000)," ".join("".join(digit(t) for t in table[i]) for table in (grids["Reef_Crest"]+grids["Reef_Strands"],grids["Reef_head"]+grids["Reef_torso"],grids["ranged"],grids["armor_shoulder"])))
(here/"poses"/(key+".json")).write_text(json.dumps(groups)+"\n")

