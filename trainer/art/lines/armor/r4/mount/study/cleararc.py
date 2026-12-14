import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from wrap import transforms
from mount import GLB,Surface,out
from clasp import fixture
from mathutils.bvhtree import BVHTree
import numpy as np
def ease(x):
    t=np.clip(x,0.,1.)
    return t*t*(3.-2.*t)
def deforms(prop):
    origin,orient=fixture()
    local=(prop.xyz-origin)@orient
    x,y,z=local.T
    fall=ease((.011-y)/.13)
    for mask in ['inner','bottom']:
        f=fall*ease((x-.019)/.035) if mask=='inner' else fall
        for dx in (0.,.01,.02,.03,.04,.05,.06):
            for dz in (-.06,-.045,-.03,-.015,0.,.015,.03,.045,.06):
                values=prop.xyz+f[:,None]*(orient@np.array([-dx,0,dz]))
                yield f'{mask}X{round(1000*dx)}Z{round(1000*dz)}',values
def test(sweep,fps):
    start=time.monotonic()
    skin=GLB(out/'warrior_body.glb')
    gear=GLB(out/'warrior_armor.glb')
    held=GLB(out/'weapons.glb')
    prop=Surface(held,'ranged',0)
    prop.xyz[:]=prop.source
    names=[n['name'] for n in json.load(open(out/'skeleton.json'))['bones']]
    for m in gear,skin:m.bind(names)
    subjects={n:Surface(skin if n.startswith('Reef_') else gear,n) for n in ['Reef_Crest','Reef_Strands','armor_head','Reef_upperArms','Reef_forearms','armor_back','armor_wrist']}
    probes={name:(BVHTree.FromPolygons(v.tolist(),prop.polygons,all_triangles=True),v.min(axis=0),v.max(axis=0)) for name,v in deforms(prop)}
    counts={k:{} for k in probes}
    lower=np.min([t[1] for t in probes.values()],axis=0)
    upper=np.max([t[2] for t in probes.values()],axis=0)
    for i,(tag,back,mat) in enumerate(transforms(sweep,fps)):
        matrices={m:{k:np.asarray([mat[names[j]] for j in values[0]],dtype=np.float32) for k,values in m.bones.items()} for m in (skin,gear)}
        for n,m in subjects.items():
            m.update(None,matrices)
            if np.any(m.low>upper) or np.any(m.high<lower):continue
            for name,(tree,lo,hi) in probes.items():
                if np.any(m.low>hi) or np.any(m.high<lo):continue
                hits=tree.overlap(m.tree())
                if hits:counts[name].setdefault(n,[]).append(tag)
    print(i+1,'frames',held.sha[:8],round(time.monotonic()-start,1))
    print('rows for dx in 0..60, dz −60 to +60 step 15')
    for mask in ['inner','bottom']:
        print(mask)
        for dx in range(0,61,10):
            print(dx,[sum(len(poses) for poses in counts[f'{mask}X{dx}Z{dz}'].values()) for dz in range(-60,61,15)])
    (root/f'cleararc-{held.sha[:8]}-{sweep}.json').write_text(json.dumps(counts))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    test(args[0] if args else 'dynamite,bloodthirst,attack_mh,rend',int(args[1]) if len(args)>1 else 60)

