import sys,json,subprocess,time
from pathlib import Path
from types import SimpleNamespace
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path[:0]=[str(root),str(root.parents[2]),str(root.parents[3]/'skeleton')]
import numpy as np
from mount import GLB,Surface,out,checked_poses
from extend import verify,routes,lo,hi,axis,cross
import mantle
def transforms(sweep,fps):
    clips=json.load(open(out/'manifest.d/clips.json'))['assets']['warriorClips']
    poses=checked_poses(clips['clips'],sweep,fps)
    result=subprocess.run(['node',str(root.parents[1]/'contacts/sample.mjs'),str(out/clips['path']),str(out/'skeleton.json')],input=json.dumps(poses).encode(),stdout=subprocess.PIPE,check=True)
    it=iter(result.stdout.splitlines())
    meta=json.loads(next(it))
    names=meta['names']
    sockets=meta['mounts']
    getter=lambda k:len(names)+sockets.index(k)
    count=len(names)
    inv=np.linalg.inv(np.array(meta['bind']).reshape(-1,4,4).transpose((0,2,1))[:count])
    for (label,t),line in zip(poses,it):
        world=np.array(json.loads(line)).reshape(-1,4,4).transpose((0,2,1))
        back=world[getter('back')]
        mat=np.linalg.inv(back)@world[:count]@inv
        yield f'{label}@{t:.4f}',back,dict(zip(names,mat[:,:3,:]))
def mesh(sweep,fps,current):
    spec=json.load(open(out/'skeleton.json'))
    skin=GLB(out/'warrior_body.glb')
    source=Surface(skin,'Reef_torso').source
    torso=SimpleNamespace(data=SimpleNamespace(vertices=[SimpleNamespace(co=mantle.blender(p)) for p in source]))
    g=mantle.Mesh('armor_back')
    mantle.cloak(g,spec,torso)
    ob=Surface.__new__(Surface)
    ob.source=np.asarray(g.xyz,dtype=np.float32)[:,[0,2,1]]*[1,1,-1]
    ob.xyz=np.empty_like(ob.source)
    ob.polygons=[[f[0],f[i],f[i+1]] for f in g.faces for i in range(1,len(f)-1)]
    shape=np.column_stack([ob.source,np.ones(len(ob.source))])
    w={}
    for i,raw in enumerate(g.weights):
        raw={raw:1.} if isinstance(raw,str) else raw
        keep=sorted(raw.items(),key=lambda x:-x[1])[:4]
        for key,value in keep:
            w.setdefault(key,np.zeros(len(shape)))[i]=value/sum(b for _,b in keep)
    blocks=[(key,np.flatnonzero(a),shape[a!=0]*a[a!=0,None]) for key,a in w.items()]
    print('Cloak',len(ob.xyz),len(ob.polygons),list(w),flush=True)
    for label,back,mat in transforms(sweep,fps):
        ob.bvh=None
        ob.xyz.fill(0)
        for key,ids,coords in blocks:ob.xyz[ids]+=coords@mat[key].T
        ob.low,ob.high=ob.xyz.min(axis=0),ob.xyz.max(axis=0)
        yield label,back,{'armor_back':ob}
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    verify.frames=mesh
    verify.root=root/'wrap'
    verify.root.mkdir(exist_ok=True)
    for x in range(34,47,2):
        for z in (7,11,15,19):
            routes[f'x{x}z{z}']=((-.01*x,-.45,.01*z),(-.01*x,-.28,.01*z),.025)
    verify.routes.update(routes)
    verify.verify(args[0] if args else 'all',int(args[1]) if len(args)>1 else 30,False)

