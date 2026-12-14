import sys,json,time,hashlib
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import GLB,Surface,out,frames
from clasp import fixture
from cleararc import ease
from coverage import render,pixel_gap
from mathutils.bvhtree import BVHTree
import numpy as np
def test():
    start=time.monotonic()
    props=GLB(out/'weapons.glb')
    ob=Surface(props,'ranged',0)
    pivot,orient=fixture()
    x,y,z=((ob.source-pivot)@orient).T
    profiles={'original':(0.,0.,.13),'left50':(.050,0.,.13),'left56':(.056,0.,.13),'left60':(.060,0.,.13),'left70':(.070,0.,.13),'left60r':(.060,0.,.15),'left70r':(.070,0.,.18),'outward':(.03,.048,.13),'outward2':(.035,.04,.13)}
    entries={}
    for name,(dx,dz,w) in profiles.items():
        rigid=ease((.011-y)/w)
        p=ob.source+rigid[:,None]*(orient@[-dx,0,dz])
        entries[name]=dict(tree=BVHTree.FromPolygons(p.tolist(),ob.polygons,all_triangles=True),xyz=p,lo=p.min(axis=0),hi=p.max(axis=0))
    lower=np.min([v['lo'] for v in entries.values()],axis=0)
    upper=np.max([v['hi'] for v in entries.values()],axis=0)
    overlap={k:{} for k in profiles}
    pixels={k:{} for k in profiles}
    for i,(tag,back,obs) in enumerate(frames('all',60,True)):
        if i<2:
            cape=render([obs['armor_back']],back,'play')
            axe=render([obs['axe']],back,'play')
            others=render([m for n,m in obs.items() if n not in ['armor_back','axe']],back,'play')
            for key,e in entries.items():
                ob.xyz[:]=e['xyz']
                z=render([ob],back,'play')
                vis=(z>cape)&(z>axe)&(z>others)
                rr,cc=np.where(vis)
                pixels[key][tag]=dict(visible=int(vis.sum()),total=int((z>0).sum()),over_cloak=int((vis&(cape>axe)&(cape>others)).sum()),shared_axe=int(((z>0)&(axe>cape)&(axe>others)).sum()),bounds=[int(cc.min()),int(rr.min()),int(cc.max()),int(rr.max())])
        for name,m in obs.items():
            if np.any(m.low>upper) or np.any(m.high<lower):continue
            for key,e in entries.items():
                if np.any(m.low>e['hi']) or np.any(m.high<e['lo']):continue
                pairs=e['tree'].overlap(m.tree())
                if pairs:overlap[key].setdefault(name,{})[tag]=len(pairs)
        if (i+1)%400==0:print(i+1,'samples',round(time.monotonic()-start,1),{k:sum(len(v) for v in z.values()) for k,z in overlap.items()},flush=True)
    print(i+1,'final',props.sha,flush=True)
    for k,counts in overlap.items():
        print(k,{n:len(rows) for n,rows in counts.items()},pixels[k],flush=True)
    (root/f'shift-{props.sha[:8]}.json').write_text(json.dumps(dict(weapons=props.sha,profiles=profiles,contacts=overlap,pixels=pixels,frames=i+1),indent=1))
if __name__=='__main__':test()
