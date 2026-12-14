import json
import math
import sys
import time
from pathlib import Path
from mathutils import Euler
from mathutils.bvhtree import BVHTree
import numpy as np

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
live="--live" in sys.argv
data=dict(np.load(here/("live.npz" if live else "poses.npz")))
poses=json.loads((here.parent/("live" if live else "curve")/"centers.json").read_text())
projs=[np.array(p["sockets"]["hand_r"]["projection"]).reshape(4,4) for p in list(poses.values())[:3]]
camera=[1728,1117]

def form(opts):
    v=data[opts.get("base","fur")+"_v"].astype(float).copy()
    z=v[:,2].copy()
    q=np.clip((z-.18)/.25,0,1)
    q=(q*q*(3-2*q))[:,None]
    center=np.array([0.,0.,.665])
    scale=np.asarray(opts.get("scale",[1,1,1]))
    spin=np.array(Euler(tuple(math.radians(x) for x in opts.get("spin",(0,0,0))),"ZYX").to_matrix()).T
    roll=np.array(Euler(tuple(math.radians(x) for x in opts.get("roll",(0,0,0))),"ZYX").to_matrix()).T
    delta=np.asarray(opts.get("shift",(0.,0.,0.)))
    v+=q*((v-center)*scale@spin+center+delta-v)
    return v@roll

def project(v,m):
    p=np.c_[v,np.ones(len(v))]@m
    return camera + p[:,:2] / p[:,3:4] * [1728,-1117]

class Screen:
    def __init__(self,label="fur"):
        prefix="base" if label=="r3" else "live" if live else "curve"
        states=json.loads((here.parent/prefix/"centers.json").read_text())
        self.masks=[np.fromfile(here.parent/prefix/(k+".bin"),np.uint8).reshape(336,352) for k in list(states.keys())[:3]]
        self.projs=[np.array(p["sockets"]["hand_r"]["projection"]).reshape(4,4) for p in list(states.values())[:3]]
    def describe(self,v,name):
        z=data[name+"_v"][:,2]
        v=v[z>.387]
        stats=[]
        for m,mask in zip(self.projs,self.masks):
            p=project(v,m)
            a=p.min(axis=0)
            b=p.max(axis=0)
            c=(a+b)/2
            xy=np.round(p-[1552,972]).astype(int)
            x=np.clip(xy[:,0],0,351)
            y=np.clip(xy[:,1],0,335)
            hit=mask[y,x]
            free=np.mean(hit==0)
            stats.append([float(x) for x in np.round([*c,*a,*b,free],3)])
        return stats

class Contacts:
    def __init__(self,label):
        self.target=BVHTree.FromPolygons(data[label+"_tv"].tolist(),data[label+"_tt"].tolist(),all_triangles=True)
        self.poses=data[label+"_m"][:,:,:,:3]
        self.names=data[label+"_names"].tolist()
        self.faces={k:data[k+"_t"].tolist() for k in ("fur","r3")}
    def run(self,verts,base,early=False):
        v=np.c_[verts,np.ones(len(verts))]
        faces=self.faces[base]
        out={}
        for key,transforms in zip(self.names,self.poses):
            counts=[0]*5
            tests=(2,1,3,0,4)
            for i in tests:
                mesh=BVHTree.FromPolygons((v@transforms[i]).tolist(),faces,all_triangles=True)
                counts[i]=len(mesh.overlap(self.target))
                if early and ((i==2 and not counts[i]) or (i<2 and counts[i])):return False
            out[key]=counts
        return out

def audit(label,cases,quick=False):
    contact=Contacts(label)
    screen=Screen(label)
    result={}
    for key,opts in cases.items():
        v=form(opts)
        base=opts.get("base","fur")
        overlaps=contact.run(v,base,quick)
        if not overlaps:continue
        stats=screen.describe(v,base)
        loss=[k for k,t in overlaps.items() if t[2]==0]
        early=[k for k,t in overlaps.items() if sum(t[:2])>0]
        late=[k for k,t in overlaps.items() if sum(t[3:])>0]
        result[key]=dict(params=opts,miss=loss,early=early,late=late,hits=overlaps,screen=stats)
        print(key, "MH",np.round(stats[1][:4],1),"idle",np.round(stats[0][:2],1),"miss",loss,"early",early,"late",late, flush=True)
    return result

if __name__=="__main__":
    t0=time.perf_counter()
    cases={"r3":{"base":"r3"},"fur":{}}
    prev=audit("r3",cases)
    for n in [4,8,12,16,20,25,30,40,50,65,80]:
        cases["tilt"+str(n)]={"roll":[n,0,0]}
    for n in [-.1,-.05,.025,.05,.075,.10,.15,.2]:
        cases["length"+str(n)]={"shift":[0,0,n]}
    for n in [0.8,0.9,1.1,1.2,1.3]:
        cases["scale"+str(n)]={"scale":[n,n,n]}
    for n in [.05,.10,.15,.20,.25]:
        cases["sweep"+str(n)]={"shift":[0,-n,0]}
        cases["sweepUp"+str(n)]={"shift":[0,-n,.055]}
    for d in [12,24,36,48,60]:
        cases["spin"+str(d)]={"spin":[0,0,d]}
    cases["tall"]={"scale":[.8,.8,1.25]}
    cases["wide"]={"scale":[1.15,1.15,.8]}
    cases["asym"]={"scale":[1,1.28,.87],"shift":[0,-.05,.045]}
    result=audit("fur",cases)
    (here/("sweep-live.json" if live else "sweep.json")).write_text(json.dumps(dict(current=result,old=prev),indent=1)+"\n")
    print("Time",time.perf_counter()-t0)
