import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
import wrap
from mount import GLB,Surface,out
from mathutils.bvhtree import BVHTree
import numpy as np
def test(sweep,fps,low=1.10):
    p=wrap.mantle.P
    def adjusted(pos,n,w):
        x,y,z=pos
        w=wrap.mantle.blend(w,'spine_04',wrap.mantle.smooth((y-low)/.24)*wrap.mantle.smooth((x-.095)/.175))
        return p(pos,n,w)
    if low:wrap.mantle.P=adjusted
    prop=GLB(out/'weapons.glb')
    ob=Surface(prop,'ranged',0)
    ob.xyz[:]=ob.source
    ob.bvh=None
    tree=ob.tree()
    lo,hi=ob.xyz.min(axis=0),ob.xyz.max(axis=0)
    hits={}
    min_upper=.5
    worst=''
    for i,(label,back,items) in enumerate(wrap.mesh(sweep,fps,True)):
        obj=items['armor_back']
        if i==0:
            allfaces=np.array(obj.polygons)
            use=np.where((obj.source[:,0]>.03)&(obj.source[:,1]>1.20))[0]
            mask=np.zeros(len(obj.source),bool)
            mask[use]=1
            faces=allfaces[mask[allfaces].any(axis=1)]
            verts,local=np.unique(faces,return_inverse=True)
            idx=local.reshape(-1,3).tolist()
        points=obj.xyz[verts]
        if (points.max(axis=0)<lo-.04).any() or (points.min(axis=0)>hi+.04).any():continue
        contact=tree.overlap(BVHTree.FromPolygons(points.tolist(),idx,all_triangles=True))
        if contact:hits[label]=len(contact)
        if not hits:
            selected=points[np.all((points>=lo-min_upper)&(points<=hi+min_upper),axis=1)]
            for v in selected.tolist():
                _,_,_,d=tree.find_nearest(v,min_upper)
                if d is not None:
                    min_upper=d
                    worst=label
    print('total',i+1,'overlaps',len(hits),'examples',list(hits.items())[:10],'nearest cloth vertex',round(min_upper,5),worst,flush=True)
    (root/f'panel-{prop.sha[:8]}-{low}-{fps}.json').write_text(json.dumps(dict(samples=i+1,profile=low,prop=prop.sha,hits=hits,upper_bound=min_upper,label=worst)))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    test(args[0] if args else 'all',int(args[1]) if len(args)>1 else 60,float(args[2]) if len(args)>2 else 1.10)

