from pathlib import Path
import sys,hashlib,json,subprocess,time
import numpy as np
from mathutils.bvhtree import BVHTree
sys.dont_write_bytecode=True
workspace=Path(__file__).resolve().parent
out=workspace.parents[3]/"out"
sys.path[:0]=[str(workspace.parent/"contacts/hem")]
from motion import motion
args=sys.argv[sys.argv.index("--")+1:]
directory=workspace/args[0]
fps=int(args[1]) if len(args)>1 else 10
sec=time.monotonic()
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
cliphash=digest(out/"warrior_clips.glb")
cache=workspace/(cliphash[:8]+f"-{fps}.npz")
if "p11" in args:
    cliphash="2821566f"
    cache=workspace.parent/"poses"/(cliphash+f"-{fps}.npz")
    assert cache.exists()
if cache.exists():
    data=np.load(cache)
    poses,names,D=list(zip(data["names"].tolist(),data["times"].tolist())),data["bones"].tolist(),data["D"]
else:
    poses,names,D,world=motion(fps,out)
    np.savez_compressed(cache,names=[p[0] for p in poses],times=[p[1] for p in poses],bones=names,D=D)
spec=json.loads((out/"skeleton.json").read_bytes())
assert names==[b["name"] for b in spec["bones"]]
I=np.linalg.inv(D[:,names.index("spine_04"),None])
D=I@D
class Node:
    def __init__(self,name):
        file=np.load(directory/(name+".npz"))
        if name in ("head","back","ranged") and "p11" in args:
            from motion import GLB,Surface
            g=GLB(workspace.parent/("studio/pass11/"+("weapons.glb" if name=="ranged" else "warrior_armor.glb")))
            g.bind(names)
            m=Surface(g,"ranged" if name=="ranged" else "armor_"+name,0 if name=="ranged" else None)
            weights=np.zeros((len(m.source),len(names)),"f")
            if name=="ranged":
                weights[:,names.index("spine_04")]=1
                m.source[:]=m.source*[-1,1,-1]+np.array(spec["sockets"]["back"]["position"])
            else:
                for i,j in enumerate(g.bones[0][0]):
                    v,c=np.nonzero(m.joints==i)
                    if len(v):np.add.at(weights[:,j],v,m.weights[v,c])
            file={"positions":m.source,"tri":m.faces,"mi":np.zeros(len(m.faces),int),"materials":np.array(["other"]),"weights":weights}
            assert np.allclose(weights.sum(axis=1),1.,atol=.001)
        self.name=name
        self.b=file["positions"]
        self.f=file["tri"]
        self.m=file["materials"][file["mi"]]
        self.weights=file["weights"]
        self.p=np.column_stack((self.b,np.ones(len(self.b),dtype="f")))
        self.s=[]
        for i in np.flatnonzero(self.weights.max(axis=0)):
            tab=np.flatnonzero(self.weights[:,i])
            self.s.append((i,tab,self.p[tab]*self.weights[tab,i,None]))
        self.polygon=self.f.tolist()
    def deform(self,d):
        self.x=np.zeros_like(self.b)
        self.bvh=None
        for i,idx,p in self.s:self.x[idx]+=p@d[i,:3].T
        self.lo=self.x.min(axis=0)
        self.hi=self.x.max(axis=0)
    def tree(self):
        if self.bvh is None:self.bvh=BVHTree.FromPolygons(self.x.tolist(),self.polygon,all_triangles=True)
        return self.bvh
plate=Node("shoulder")
checks=["Reef_head","Reef_Ivory","head","ranged","back","Reef_upperArms","Reef_forearms","mace","axe"]
if "focus" in args:checks=["Reef_head","Reef_Ivory","head","ranged","back","Reef_upperArms"]
if "rapid" in args:checks+=["Reef_Crest","Reef_Strands","wrist"]
if "all" in args:checks+=["Reef_Crest","Reef_Strands","hands","chest","wrist"]
obs={n:Node(n) for n in checks}
stats={}
rows={}
def note(key,fa,fb):
    if not len(fa):return
    pts=plate.b[plate.f[fa]].reshape(-1,3)
    q=b.b[b.f[fb]].reshape(-1,3)
    def bounds(x):return np.rint(1000*np.array([x.min(axis=0),x.mean(axis=0),x.max(axis=0)])).astype(int).tolist()
    label=pose+"@"+format(t,".5f").rstrip("0").rstrip(".")
    rows.setdefault(label,{})[key]=[len(fa),bounds(pts),bounds(q)]
    stat=stats.setdefault(key,{"samples":0,"held":0,"by_pose":{},"max":0})
    stat["samples"]+=1
    stat["by_pose"][pose]=stat["by_pose"].get(pose,0)+1
    if i<16:stat["held"]+=1
    if len(fa)>stat["max"]:stat.update(max=len(fa),worst=label)
rapid=set()
if "rapid" in args:
    for label in ("kite","bastion","eagle"):
        old=workspace/label/"check30-2821566f.json"
        table=json.loads(old.read_bytes())["frames"]
        rapid.update(k for k,v in table.items() if any(n not in ("Reef_head+leather","Reef_Ivory+leather","Reef_forearms+leather","chest+leather","head+leather") for n in v))
for i,((pose,t),d) in enumerate(zip(poses,D)):
    if "rapid" in args and i>=16 and pose+"@"+format(t,".5f").rstrip("0").rstrip(".") not in rapid:continue
    if "stress" in args and i>=16 and not (pose in ("overpower","dynamite","bloodthirst","attack_oh","attack_mh","execute","hamstring","heroic_strike","attack_mh_2","attack_oh_2","sunder_armor")):continue
    if "held" in args and i>=16:break
    plate.deform(d)
    for key,b in obs.items():
        b.deform(d)
        if np.any(plate.hi<b.lo) or np.any(plate.lo>b.hi):continue
        overlap=plate.tree().overlap(b.tree())
        if not overlap:continue
        fa,fb=np.array(overlap).T
        steel=plate.m[fa]!="Foundry_leather"
        note(key,fa[steel],fb[steel])
        if key!="Reef_upperArms":note(key+"+leather",fa[~steel],fb[~steel])
        if key=="Reef_head":
            base=b.b[b.f[fb]].mean(axis=1)
            ears=(np.abs(base[:,0])>.165)&(base[:,1]>2.16)
            note("ears",fa[ears],fb[ears])
    if i<16:
        label=pose+"@"+format(t,".5f").rstrip("0").rstrip(".")
        print(label,{k:v for k,v in rows.get(label,{}).items() if k not in ("Reef_forearms+leather","chest+leather")},flush=True)
    if i==15 or i%250==249:print(i,len(poses),round(time.monotonic()-sec,2),{k:v["samples"] for k,v in stats.items()},flush=True)
total=dict(hash=cliphash,fps=fps,elapsed=round(time.monotonic()-sec,2),samples=len(poses),stats=stats,frames=rows)
(directory/f"check{fps}-{cliphash[:8]}{'-stress' if 'stress' in args else '-rapid' if 'rapid' in args else '-held' if 'held' in args else ''}.json").write_text(json.dumps(total,indent=1)+"\n")
print("Total",len(poses),total["elapsed"],cliphash)
for k,v in stats.items():print(k,v["samples"],v["held"],v["worst"],rows[v["worst"]][k],flush=True)

