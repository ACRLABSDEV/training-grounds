import sys,time
import numpy as np
from pathlib import Path
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/"contacts"))
from screen import mask,project,width,height
from check import GLB,Surface
from types import SimpleNamespace
data=np.load(here.parent/"poses"/"2821566f-30.npz")
D=data["D"][0]
names=data["bones"].tolist()
head=GLB(here.parents[3]/"out/warrior_body.glb")
head.bind(names)
ear=Surface(head,"Reef_head")
ear.update(D,{head:{0:D[head.bones[0][0],:3]}})
live={"Reef_head":ear}
links=names.index("pauldron_l")
spine=names.index("spine_04")
pixels=[mask("ear_l",live,"frontr",wide)[0] for wide in (False,True)]
def object_for(tag):
    f=np.load(here/tag/"shoulder.npz")
    src=f["positions"]
    weight=f["weights"]
    faces=f["tri"]
    material=f["materials"][f["mi"]]
    shape=SimpleNamespace(source=src,faces=faces)
    return shape,weight,material
def deform(o,w):
    x=np.zeros_like(o.source)
    p=np.column_stack([o.source,np.ones(len(x),dtype="f")])
    for j in np.flatnonzero(w.max(axis=0)):
        inds=np.flatnonzero(w[:,j])
        x[inds]+=(p[inds]@D[j,:3].T)*w[inds,j,None]
    o.xyz=x
def analyze(tag,dump):
    o,w,mat=object_for(tag)
    live["armor_shoulder"]=o
    deform(o,w)
    for wide,p in enumerate(pixels):
        plate=mask("armor_shoulder",live,"frontr",bool(wide))[0]
        pct=(plate>p)&(p>0)
        iy,ix=np.where(p>0)
        print(tag,wide,ix.min(),ix.max(),iy.min(),iy.max(),np.count_nonzero(pct))
        if not dump:continue
        pts=project(o.xyz,"frontr",bool(wide))
        inside=(pts[:,0]>ix.min())&(pts[:,0]<ix.max())&(pts[:,1]>iy.min())&(pts[:,1]<iy.max())&(o.source[:,0]>0)
        for m in np.unique(mat):
            ids=np.unique(o.faces[mat==m])
            ids=ids[inside[ids]]
            if not len(ids):continue
            orig=o.source[ids]
            print(m,len(ids),np.rint(np.quantile(orig,[0,.5,1],axis=0)*1000).astype(int).tolist(),np.round(np.quantile(w[ids,links],[0,.5,1]),2))
    return o,w
args=sys.argv[sys.argv.index("--")+1:]
o,w=analyze(args[0],True)
if "sweep" in args:
    src=o.source.copy()
    base=w.copy()
    active=(o.source[:,0]>0)&(base[:,links]>.01)
    for alpha in [1,.75,.5,.25,.08]:
        w[:]=base
        w[active,links]*=alpha
        w[active,spine]+=(1-alpha)*base[active,links]
        for dx,dz in [(0,0),(.07,0),(0,-.05),(-.05,0),(0,.05)]:
            row=[]
            for y in [0,-.04,-.08,-.12,-.16]:
                o.source[active]=src[active]+np.array([dx,y,dz])*np.clip(base[active,links]/.765,0,1)[:,None]
                deform(o,w)
                a=mask("armor_shoulder",live,"frontr",False)[0]
                row.append(int(((a>pixels[0])&(pixels[0]>0)).sum()))
            print(alpha,dx,dz,row,flush=True)

