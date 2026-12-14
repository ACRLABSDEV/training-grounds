import json
import sys
from pathlib import Path
import numpy as np
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from explore import data,form,poses,project,projs,live
assert live
cols=352
rows=336
origin=np.array([1552,972])

def silhouette(p,t,z):
    tri=t[np.argsort(np.mean(z[t],axis=1))]
    face=(np.mean(z[tri],axis=1)>=.387).astype(np.uint8)+1
    out=np.zeros((rows,cols),np.uint8)
    for (a,b,c),s in zip(p[tri],face):
        x0,y0=np.maximum(0,np.ceil(np.minimum(np.minimum(a,b),c)-.5)).astype(int)
        x1,y1=np.minimum([cols-1,rows-1],np.floor(np.maximum(np.maximum(a,b),c)-.5)).astype(int)
        if x0>x1 or y0>y1:continue
        dx,dy=b-a
        ex,ey=c-a
        det=dx*ey-dy*ex
        if abs(det)<1e-8:continue
        X=np.arange(x0,x1+1)[None,:]+.5-a[0]
        Y=np.arange(y0,y1+1)[:,None]+.5-a[1]
        u=(X*ey-Y*ex)/det
        v=(Y*dx-X*dy)/det
        out[y0:y1+1,x0:x1+1][(u>=0)&(v>=0)&((u+v)<=1)]=s
    return out

d=json.loads((here/"dynamic.json").read_text())
stats={}
for key in ("fur","r3","case0","case1","live0","live1","tilt8","tilt12","tilt20","tilt50","tilt80","tall","wide","length0.05"):
    opts=d["params"].get(key,{"roll":[80,0,0]})
    source=opts.get("base","fur")
    v=form(opts)
    t=data[source+"_t"]
    z=data[source+"_v"][:,2]
    records={}
    for i,(k,m) in enumerate(zip(poses.keys(),projs)):
        mask=np.fromfile(here.parent/"live"/(k+".bin"),np.uint8).reshape(rows,cols)
        p=project(v,m)-origin
        img=silhouette(p,t,z)
        if i<2:
            img.tofile(here/(key+"-"+str(i)+".bin"))
        yp,xp=np.nonzero(img==2)
        a=xp+origin[0]
        b=yp+origin[1]
        free=mask[yp,xp]==0
        clipped=(a>=1846)|(b<1010)|(a<1614)|(b>=1265)
        records[k]=dict(center=[round(float(np.mean(a)+.5),2),round(float(np.mean(b)+.5),2)],bounds=[int(a.min()),int(b.min()),int(a.max()+1),int(b.max()+1)],area=len(a),open=int(sum(free)),cropLoss=int(sum(clipped)),clearInCrop=int(sum(free&~clipped)))
    stats[key]=records
    print(key,records["attack_mh_025"],records["idle_combat_050"],flush=True)
(here/"footprints.json").write_text(json.dumps(stats,indent=1)+"\n")
