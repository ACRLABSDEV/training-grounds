import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mantle_path import *
def test(sweep,fps):
    gear=GLB(out/'warrior_armor.glb')
    held=GLB(out/'weapons.glb')
    names=[e['name'] for e in json.load(open(out/'skeleton.json'))['bones']]
    gear.bind(names)
    prop=Surface(held,'ranged',0)
    prop.bvh=None
    prop.xyz[:]=prop.source
    prop.low,prop.high=prop.xyz.min(axis=0),prop.xyz.max(axis=0)
    cape=Surface(gear,'armor_back')
    rest=(cape.source-[0,1.815,-.235])*[-1,1,-1]
    print('gear',gear.sha,'prop',held.sha,flush=True)
    other={'prop':prop,'leg':Surface(gear,'armor_legs'),'waist':Surface(gear,'armor_waist')}
    x,y,z=cape.source.T
    factors={'untouched':np.zeros_like(x)}
    for left,right,low,interval in [(.095,.27,1.10,.24),(.095,.27,1.15,.24),(.095,.27,1.15,.22),(.035,.22,1.18,.22),(.04,.15,1.20,.21),(-.08,.07,1.20,.24),(-.23,-.15,1.22,.19)]:
        factors[f'{left}_{right}_{low}_{interval}']=fade((y-low)/interval)*fade((x-left)/(right-left))
    scores={k:{o:{} for o in other} for k in factors}
    start=time.monotonic()
    use=cape.faces[((x[cape.faces].max(axis=1)>-.26)&(y[cape.faces].max(axis=1)>1.09)&(y[cape.faces].min(axis=1)<1.74))]
    vertices,inv=np.unique(use,return_inverse=True)
    faces=inv.reshape(-1,3).tolist()
    for i,(label,back,mat) in enumerate(transforms(sweep,fps)):
        matrices={gear:{k:np.asarray([mat[names[j]] for j in values[0]],dtype=np.float32) for k,values in gear.bones.items()}}
        cape.update(None,matrices)
        for n,m in other.items():
            if n!='prop':m.update(None,matrices)
        raw=cape.xyz[vertices]
        delta=rest[vertices]-raw
        for key,w in factors.items():
            points=raw+delta*w[vertices,None]
            lo,hi=points.min(axis=0),points.max(axis=0)
            tree=None
            for n,m in other.items():
                if np.any(lo>m.high) or np.any(hi<m.low):continue
                if tree is None:tree=BVHTree.FromPolygons(points.tolist(),faces,all_triangles=True)
                hits=tree.overlap(m.tree())
                if hits:scores[key][n][label]=len(hits)
        if (i+1)%240==0:print(i+1,round(time.monotonic()-start,1),{k:[len(z) for z in s.values()] for k,s in scores.items()},flush=True)
    print(i+1,round(time.monotonic()-start,1),flush=True)
    for k,items in scores.items():
        print(k,{n:(len(it),max(it,key=it.get) if it else '') for n,it in items.items()})
    (root/f'bias-{gear.sha[:8]}-{fps}.json').write_text(json.dumps(scores))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    test(args[0] if args else 'all',int(args[1]) if len(args)>1 else 30)

