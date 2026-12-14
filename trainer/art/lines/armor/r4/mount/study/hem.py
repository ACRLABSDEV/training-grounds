import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import GLB,Surface,out
from wrap import transforms
import numpy as np
from mathutils.bvhtree import BVHTree
import nape
def build(t,bones):
    old=nape.lerp
    nape.lerp=lambda a,b,x:old(a,t if abs(a-.115)<1e-6 and abs(b-.986)<1e-6 else b,x)
    g=nape.Mesh('armor_head')
    nape.nape(g,bones)
    nape.lerp=old
    p=np.asarray(g.xyz)[:,[0,2,1]]*[1,1,-1]
    faces=np.array([[f[0],f[i],f[i+1]] for f in g.faces for i in range(1,len(f)-1)])
    faces=faces[p[faces,1].min(axis=1)<1.9]
    verts,idx=np.unique(faces,return_inverse=True)
    idx=idx.reshape(-1,3).tolist()
    src=np.column_stack((p[verts],np.ones(len(verts))))
    blocks=[]
    for name in ('head','braid_01','braid_02','braid_03','braid_04'):
        w=np.array([(g.weights[i].get(name,0.) if isinstance(g.weights[i],dict) else float(g.weights[i]==name)) for i in verts])
        if not np.any(w>0):continue
        ids=np.where(w>0)[0]
        blocks.append((name,ids,src[ids]*w[ids,None]))
    return p[verts],idx,blocks
def test():
    bones={n['name']:n for n in json.load(open(out/'skeleton.json'))['bones']}
    props=GLB(out/'weapons.glb')
    prop=Surface(props,'ranged',0)
    prop.xyz[:]=prop.source
    prop.bvh=None
    tree=prop.tree()
    low,high=prop.xyz.min(axis=0),prop.xyz.max(axis=0)
    variants={t:build(t,bones) for t in (.735,.76,.77,.78,.79,.80,.815,.83,.85,.9,.986)}
    rows={t:dict(samples=[],upper_mm=150.,closest='',bind_y_min=float(v[0][:,1].min())) for t,v in variants.items()}
    for i,(tag,back,mat) in enumerate(transforms('all',60)):
        for t,(points,faces,blocks) in variants.items():
            points.fill(0)
            for name,ids,weighted in blocks:points[ids]+=weighted@mat[name].T
            limit=min(.08,rows[t]['upper_mm']*.001)
            if np.any(points.max(axis=0)<low-limit) or np.any(points.min(axis=0)>high+limit):continue
            if tree.overlap(BVHTree.FromPolygons(points.tolist(),faces,all_triangles=True)):
                rows[t]['samples'].append(tag)
                rows[t]['upper_mm']=0.
                continue
            if limit<=0:continue
            mask=np.all((points>=low-limit)&(points<=high+limit),axis=1)
            for p in points[mask].tolist():
                _,_,_,d=tree.find_nearest(p,limit)
                if d is not None:
                    limit=d
                    rows[t]['upper_mm']=d*1000
                    rows[t]['closest']=tag
    print('frames',i+1,flush=True)
    for t,r in rows.items():print(t,len(r['samples']),round(r['bind_y_min'],4),round(r['upper_mm'],3),r['closest'])
    (root/f'guard-{props.sha[:8]}.json').write_text(json.dumps(dict(count=i+1,sleeve=props.sha,variants=rows),indent=1))
if __name__=='__main__':test()
