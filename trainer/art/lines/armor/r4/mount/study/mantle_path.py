import sys,time,math,json
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from wrap import transforms
from mount import out,GLB,Surface
import numpy as np
from mathutils.bvhtree import BVHTree
def fade(t):
    t=np.clip(t,0,1)
    return t*t*(3.-2.*t)
def check(sweep,fps):
    gear=GLB(out/'warrior_armor.glb')
    held=GLB(out/'weapons.glb')
    names=[e['name'] for e in json.load(open(out/'skeleton.json'))['bones']]
    gear.bind(names)
    prop=Surface(held,'ranged',0)
    prop.bvh=None
    prop.xyz[:]=prop.source
    capes=Surface(gear,'armor_back')
    rest=(capes.source-[0,1.815,-.235])*[-1,1,-1]
    tri=prop.tree()
    sleeve_low=prop.xyz.min(axis=0)
    sleeve_high=prop.xyz.max(axis=0)
    poses={}
    x,y,z=capes.source.T
    factors={'base':np.zeros_like(x)}
    for low in [1.05,1.10,1.15,1.20,1.25,1.3]:
        for interval in [.24,.32]:
            factors[f'{low}_{interval}']=fade((y-low)/interval)*fade((x-.095)/.175)
    score={k:{} for k in factors}
    selectors=[]
    source=[]
    start=time.monotonic()
    for i,(tag,back,mat) in enumerate(transforms(sweep,fps)):
        matrices={gear:{k:np.asarray([mat[names[j]] for j in values[0]],dtype=np.float32) for k,values in gear.bones.items()}}
        capes.update(None,matrices)
        end=capes.xyz
        possible=np.where(np.all((np.minimum(end,rest)<sleeve_high+.07)&(np.maximum(end,rest)>sleeve_low-.07),axis=1))[0]
        use=np.zeros(len(rest),bool)
        use[possible]=1
        faces=capes.faces[use[capes.faces].any(axis=1)]
        if not len(faces):continue
        vertices,local=np.unique(faces,return_inverse=True)
        fl=local.reshape(-1,3).tolist()
        delta=rest[vertices]-end[vertices]
        for k,w in factors.items():
            pts=end[vertices]+delta*w[vertices,None]
            if np.any(pts.min(axis=0)>sleeve_high) or np.any(pts.max(axis=0)<sleeve_low):continue
            pairs=tri.overlap(BVHTree.FromPolygons(pts.tolist(),fl,all_triangles=True))
            if not pairs:continue
            score[k][tag]=len(pairs)
            if k=='base':
                sel=np.unique(faces[np.array(pairs)[:,1]])
                source.append(capes.source[sel])
                if i<16:print(tag,len(pairs),'source',np.round(capes.source[sel].min(axis=0),3),np.round(capes.source[sel].max(axis=0),3),flush=True)
        if (i+1)%300==0:print('progress',i+1,round(time.monotonic()-start,1),{k:len(v) for k,v in score.items()},flush=True)
    print(i+1,'frames',gear.sha[:8],held.sha[:8],flush=True)
    if source:
        p=np.concatenate(source)
        print('All affected vertices',np.round(p.min(axis=0),3),np.round(p.max(axis=0),3))
    print({k:(len(v),max(v,key=v.get) if v else None) for k,v in score.items()},flush=True)
    (root/f'mantle-path-{gear.sha[:8]}-{sweep}-{fps}.json').write_text(json.dumps(score))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    check(args[0] if args else 'all',int(args[1]) if len(args)>1 else 30)

