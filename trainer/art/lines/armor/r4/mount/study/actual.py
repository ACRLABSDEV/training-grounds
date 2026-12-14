import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import GLB,out,Surface,frames
import numpy as np
from collections import defaultdict
def test(sweep,fps):
    asset=GLB(out/'weapons.glb')
    ob=Surface(asset,'ranged',socket=0)
    ob.xyz[:]=ob.source
    ob.low,ob.high=ob.xyz.min(axis=0),ob.xyz.max(axis=0)
    print(asset.sha,'bounds',ob.low,ob.high,flush=True)
    ob.bvh=None
    tree=ob.tree()
    found={}
    ids=set()
    start=time.monotonic()
    for i,(label,back,obs) in enumerate(frames(sweep,fps,True)):
        for name,m in obs.items():
            if np.any(ob.low>m.high) or np.any(ob.high<m.low):continue
            hits=tree.overlap(m.tree())
            if not hits:continue
            idx=np.unique(np.array(hits)[:,0])
            pts=ob.xyz[ob.faces[idx]].mean(axis=1)
            ids.update(idx.tolist())
            low,high=np.round(pts.min(axis=0),4).tolist(),np.round(pts.max(axis=0),4).tolist()
            if name not in found or i<16:print(name,label,len(hits),np.round(low,3),np.round(high,3),flush=True)
            found.setdefault(name,{})[label]=(len(hits),low,high)
        if (i+1)%200==0:print(i+1,round(time.monotonic()-start,1),{n:len(rows) for n,rows in found.items()},flush=True)
    print(i+1,'frames',asset.sha,flush=True)
    for name,items in found.items():
        worst=max(items,key=lambda k:items[k][0])
        print(name,len(items),'worst',worst,items[worst][0],np.round(items[worst][1:],3),flush=True)
    (root/f'hits-{asset.sha[:8]}-{sweep}-{fps}.json').write_text(json.dumps(found))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    test(args[0] if args else 'attack_mh,attack_mh_2,attack_oh_3,rend,recklessness,whirlwind',int(args[1]) if len(args)>1 else 60)

