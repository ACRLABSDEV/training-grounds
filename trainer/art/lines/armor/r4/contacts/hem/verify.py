from pathlib import Path
import sys,time,importlib
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from motion import *
from mathutils.bvhtree import BVHTree

def refit(back,fit,names):
    head={b["name"]:b["head"] for b in json.load(open(source/"skeleton.json"))["bones"]}
    hip=head["hips"][1]
    mid=(head["shin_l"][1]+head["foot_l"][1])*.5
    half=head["upper_arm_l"][0]
    local=names_for(back,names)
    for i,(x,y,z) in enumerate(back.source):
        new,w=fit(float(x),float(y),float(z),hip,mid,half,None)
        if w is None: continue
        assert abs(sum(w.values())-1)<1e-6 and min(w.values())>=0 and len(w)<=4
        back.source[i,2]=new
        back.homogeneous[i,2]=new
        back.joints[i]=0
        back.weights[i]=0
        for k,(key,value) in enumerate(w.items()):
            back.joints[i,k]=local.index(key)
            back.weights[i,k]=value
    back.blocks=[]
    for joint in np.unique(back.joints):
        v,c=np.nonzero((back.joints==joint)&(back.weights>0))
        if len(v):
            back.blocks.append((int(joint),v,back.homogeneous[v]*back.weights[v,c,None]))

def overlap(a,b):
    lo=np.maximum(a.low,b.low)
    hi=np.minimum(a.high,b.high)
    if np.any(lo>hi):return 0
    def region(obj):
        p=obj.xyz
        f=obj.faces
        mask=np.ones(len(f),dtype=bool)
        for aid in (2,1,0):
            coord=p[:,aid]
            if lo[aid]>obj.low[aid]:
                inside=coord>=lo[aid]
                mask &= inside[f[:,0]]|inside[f[:,1]]|inside[f[:,2]]
            if hi[aid]<obj.high[aid]:
                inside=coord<=hi[aid]
                mask &= inside[f[:,0]]|inside[f[:,1]]|inside[f[:,2]]
        if not mask.any():return None
        faces=f[mask]
        v=np.unique(faces)
        verts=p[v]
        return verts.min(axis=0),verts.max(axis=0),verts,faces
    pa,pb=region(a),region(b)
    if pa is None or pb is None:return 0
    lo=np.maximum(pa[0],pb[0])
    hi=np.minimum(pa[1],pb[1])
    if np.any(lo>hi):return 0
    def tree(obj,region):
        f=region[3]
        pts=obj.xyz
        m=np.ones(len(f),bool)
        for k in (2,0,1):
            c=pts[:,k]
            for test in (c>=lo[k],c<=hi[k]):
                m &= test[f[:,0]]|test[f[:,1]]|test[f[:,2]]
        if not m.any():return None
        verts,idx=np.unique(f[m],return_inverse=True)
        return BVHTree.FromPolygons(pts[verts].tolist(),idx.reshape(-1,3).tolist(),all_triangles=True)
    ta=tree(a,pa)
    tb=tree(b,pb)
    if ta is None or tb is None:return 0
    return len(ta.overlap(tb))

def main():
    start=time.monotonic()
    params=sys.argv[sys.argv.index("--")+1:]
    name=params[0] if params else "flow"
    fps=int(params[1]) if len(params)>1 else 60
    sweep=params[2] if len(params)>2 else "all"
    active="published" in params[3:]
    framepath=here.parents[4]/"out" if active else here/params[3] if len(params)>3 else source
    result_suffix="-published" if active else "" if framepath==source else "-"+framepath.name
    clip_digest=hashlib.sha256((framepath/"warrior_clips.glb").read_bytes()).hexdigest()
    poses,names,d,_=motion(fps,framepath)
    assert clip_digest==hashlib.sha256((framepath/"warrior_clips.glb").read_bytes()).hexdigest()
    ids=[j for j,(c,t) in enumerate(poses) if j<16 or sweep=="all" or c in sweep.split(",")]
    local=np.linalg.inv(d[:,names.index("hips"),None])@d
    meshes=models(names,framepath if active else source)
    skin={m.model:m.model.bones[m.skin][0] for m in meshes.values()}
    back=meshes.pop("armor_back")
    if name!="base":refit(back,importlib.import_module(name).hem_fit,names)
    hits={}
    for count,frame in enumerate(ids,1):
        c,t=poses[frame]
        mat={asset:{0:local[frame,ids_,:3,:]} for asset,ids_ in skin.items()}
        back.update(None,mat)
        for key,obj in meshes.items():
            obj.update(None,mat)
            inter=overlap(back,obj)
            if inter:
                hits.setdefault(key,{})[f"{c}@{t:.6f}"]=inter
        if count%200==0:print("tested",count,"of",len(ids),"affected",{k:len(v) for k,v in hits.items()},"seconds",round(time.monotonic()-start,1),flush=True)
    result=dict(method=name,fps=fps,sweep=sweep,checked=len(ids),clips=len(set(poses[i][0] for i in ids)),against=list(meshes),overlaps=hits,hashes={model.path.name:model.sha for model in skin})
    result["hashes"]["warrior_clips.glb"]=clip_digest
    (here/f"{name}-{sweep}-{fps}{result_suffix}.json").write_text(json.dumps(result,indent=2)+"\n")
    print("tested",len(ids),"against",list(meshes),"affected",{k:len(v) for k,v in hits.items()},"seconds",round(time.monotonic()-start,1),flush=True)
    for k,v in hits.items():print(k,sorted(v.items(),key=lambda x:-x[1])[:8])
    if name=="base" and not active:
        assert hits and hits.get("armor_feet",{}).get("whirlwind@0.300000",0)>1000
    else:
        assert not hits
if __name__=="__main__":main()
