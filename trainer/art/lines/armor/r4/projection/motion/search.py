import itertools
import json
import sys
import time
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from explore import Contacts,Screen,data,form,live

contact=Contacts("fur")
screen=Screen()
baseline=contact.run(form({}),"fur")
def cases():
    for x,y in itertools.product(list(range(0,23,2)),range(-15,28,3)):
        yield "tilt",dict(roll=[x,y,0])
    shapes=[(1,1,1),(.92,.92,1),(.8,.8,1.16),(.9,.82,1.15),(1.1,.8,1.2),(.75,1.15,.9),(1.15,.85,.9),(.8,.8,1),(.85,1.2,1.0),(1,1.15,1.10)]
    for (sx,sy,sz),x,y,z in itertools.product(shapes,[-.08,-.04,0,.04,.08,.12,.16,.20],[0,-.025,-.05,-.075,-.1,-.125,-.15,-.175],[-.04,-.02,0,.02,.04]):
        if x*x+y*y>.20**2:continue
        yield "shift",dict(scale=[sx,sy,sz],shift=[x,y,z])
    for (sx,sy,sz),a,b in itertools.product(shapes,[0,3,6,9,12,15,18],[-9,-6,-3,0,3,6,9,12,15,18]):
        yield "lean",dict(scale=[sx,sy,sz],roll=[a,b,0])

order=[("rend",3),("heroic_strike",2),("heroic_strike",1),("hamstring",1),("overpower",3),("attack_mh_3",2),("attack_mh_2",2),("bloodthirst",3),("attack_mh",2),("execute",1),("sunder_armor",1)]
order+=[(k,i)for k in contact.names for i in [2,1,3,0,4] if (k,i) not in order]
def test(v,strict=True):
    v=np.c_[v,np.ones(len(v))]
    counts={k:[0]*5 for k in contact.names}
    for k,i in order:
        if not strict and i>2:continue
        m=contact.poses[contact.names.index(k),i]
        mesh=BVHTree.FromPolygons((v@m).tolist(),contact.faces["fur"],all_triangles=True)
        n=len(mesh.overlap(contact.target))
        if bool(n)!=bool(baseline[k][i]):return None
        counts[k][i]=n
    return counts

def main():
    start=time.perf_counter()
    out=[]
    decisions={}
    seen=set()
    for i,(kind,opts) in enumerate(cases()):
        v=form(opts)
        lim=np.linalg.norm(v,axis=1).max()
        if lim<.80 or lim>.95:continue
        key=hash(v.tobytes())
        if key in seen:continue
        seen.add(key)
        counts=test(v)
        if counts is None:continue
        stats=screen.describe(v,"fur")
        out.append(dict(kind=kind,params=opts,reach=round(lim,4),markers=[v[2] for v in counts.values()],screen=stats))
        decisions[kind]=decisions.get(kind,0)+1
    out.sort(key=lambda r:-r["screen"][1][0])
    for kind in decisions:
        print(kind,[r for r in out if r["kind"]==kind][:2])
    print("Cases",i+1,"unique",len(seen),"matching",decisions,"time",time.perf_counter()-start)
    (here/("search-live.json" if live else "search.json")).write_text(json.dumps(out,indent=1)+"\n")

if __name__=="__main__":main()
