import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from wrap import transforms
from mount import GLB,Surface,out
import numpy as np
from mathutils.bvhtree import BVHTree
def test(sweep,fps):
    spec=json.load(open(out/'skeleton.json'))
    bones={r['name']:r for r in spec['bones']}
    names=list(bones)
    nodes=[bones[f'braid_0{i}']['head'] for i in range(1,5)]+[bones['braid_04']['tail']]
    nodes=np.array(nodes)
    nodes=np.vstack((nodes,nodes[-1]+[.009,-.118,-.003]))
    print('nodes',nodes,flush=True)
    gear=GLB(out/'warrior_armor.glb')
    props=GLB(out/'weapons.glb')
    gear.bind(names)
    helm=Surface(gear,'armor_head')
    prop=Surface(props,'ranged',0)
    prop.xyz[:]=prop.source
    prop.bvh=None
    loc=prop.xyz.mean(axis=0)
    tree=prop.tree()
    rows={}
    allsel=[]
    for i,(tag,back,mat) in enumerate(transforms(sweep,fps)):
        matrices={gear:{k:np.asarray([mat[names[j]] for j in values[0]],dtype=np.float32) for k,values in gear.bones.items()}}
        helm.update(None,matrices)
        if helm.low[0]>prop.xyz[:,0].max():continue
        hits=tree.overlap(helm.tree())
        if not hits:continue
        ia,ib=np.array(hits).T
        vv=np.unique(helm.faces[ib])
        uv=np.unique(prop.faces[ia])
        ids=helm.joints[vv][helm.weights[vv]>.01]
        touched=sorted(set(names[j] for j in gear.bones[helm.skin][0][ids]))
        p=helm.source[vv]
        q=prop.xyz[uv]
        allsel.append(vv)
        rows[tag]=dict(pairs=len(hits),joints=touched,bind=np.round([p.min(axis=0),p.max(axis=0)],4).tolist(),socket=np.round([q.min(axis=0),q.max(axis=0)],4).tolist())
        if i<16:print(tag,touched,np.round(p.min(axis=0),4),np.round(p.max(axis=0),4),flush=True)
    print('samples',i+1,'nape',len(rows),flush=True)
    if rows:
        pts=helm.source[np.unique(np.concatenate(allsel))]
        print('total bounds',pts.min(axis=0),pts.max(axis=0),flush=True)
        for clip in sorted(set(tag.split('@')[0] for tag in rows)):
            group=[r for k,r in rows.items() if k.startswith(clip+'@')]
            mins=np.array([r['bind'][0] for r in group]).min(axis=0)
            maxs=np.array([r['bind'][1] for r in group]).max(axis=0)
            print(clip,len(group),np.round(mins,3),np.round(maxs,3),flush=True)
    (root/f'nape-{gear.sha[:8]}-{fps}.json').write_text(json.dumps(dict(samples=i+1,gear=gear.sha,prop=props.sha,contacts=rows)))
if __name__=='__main__':test('all',60)
