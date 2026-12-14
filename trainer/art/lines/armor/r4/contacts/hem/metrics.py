import importlib,sys,json
if "--" in sys.argv:
    import argparse
    from pathlib import Path
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from motion import *
    out=here.parents[4]/"out"
    parser=argparse.ArgumentParser()
    parser.add_argument("name")
    parser.add_argument("--frame",type=Path,default=out)
    parser.add_argument("--armor",type=Path,default=out)
    parser.add_argument("--variants",nargs="+",default=["base"])
    opts=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    assert opts.name.replace("-","").replace("_","").isalnum()
    poses,names,world,_=motion(60,opts.frame)
    local=np.linalg.inv(world[:,names.index("hips"),None])@world
    labels=np.array([f"{c}@{t:.4f}" for c,t in poses])
    asset=GLB(opts.armor/"warrior_armor.glb")
    asset.bind(names)
    back=Surface(asset,"armor_back")
    p=back.source
    cloud=dict(indices=asset.bones[back.skin][0][back.joints],weights=back.weights)
else:
    from solve import *
def apply(name):
    i=cloud["indices"].copy()
    w=cloud["weights"].copy()
    q=p.copy()
    if name!="base":
        fn=importlib.import_module(name).hem_fit
        for n,(x,y,z) in enumerate(p):
            z,wts=fn(float(x),float(y),float(z),1.245,.4225,.324,None)
            if wts is None:continue
            q[n,2]=z
            i[n]=0
            w[n]=0
            assert abs(sum(wts.values())-1)<.00001 and min(wts.values())>=0
            for k,(j,v) in enumerate(wts.items()):
                i[n,k]=names.index(j)
                w[n,k]=v
    return q,i,w
def transform(nodes,frame_ids,coords,sels,amounts):
    nodes=np.asarray(nodes)
    starts=coords[nodes]
    vals=np.zeros((len(frame_ids),len(nodes),3),dtype="f")
    for j in np.unique(sels[nodes]):
        active,w=np.nonzero((sels[nodes]==j)&(amounts[nodes]>0))
        if len(w)==0:continue
        M=local[frame_ids,j,:3]
        z=starts[active]@M[:,:,:3].transpose(0,2,1)+M[:,None,:,3]
        vals[:,active]+=z*amounts[nodes[active],w][None,:,None]
    return vals
seq=np.argsort(labels)
pts=lambda h,x:np.argmin((p[:,0]-x)**2+(p[:,1]-h)**2)
track=[pts(y,x) for y in [.46,.64,.84,1.05,1.245,1.54,1.79,1.945] for x in [-.245,0,.245]]
spin=seq[np.char.startswith(labels[seq],"whirlwind@")]
def stat(a):
    return np.round(np.quantile(a,[0,.5,.95,1]),3).tolist()
def metrics(name):
    coords,sels,amounts=apply(name)
    nodes=np.arange(len(labels))
    parts=transform(track,nodes,coords,sels,amounts)
    H=world[:,names.index("hips"),:3,:3]
    positions=parts.reshape(len(labels),8,3,3)
    vec=np.einsum("fij,fhvj->fhvi",H,positions-positions[:,0:1])
    stiff=np.linalg.norm(vec[:,4],axis=2)
    length=np.linalg.norm(np.diff(vec,axis=1),axis=3)
    center=positions[:,0,1]
    drop=vec[:,4,:,1]
    angle=np.degrees(np.arccos(np.clip(drop/stiff,-1,1)))
    hem=positions[:,0,2]-positions[:,0,0]
    ref=np.arctan2((p[track[2]]-p[track[0]])[2],(p[track[2]]-p[track[0]])[0])
    yaw=np.arctan2(hem[:,2],hem[:,0])-ref
    x_world=np.einsum("fij,fj->fi",H,hem)
    turns=np.unwrap(np.arctan2(x_world[spin,2],x_world[spin,0]))
    spin_hips=np.unwrap(np.arctan2(H[spin,2,0],H[spin,0,0]))
    turn=np.diff(turns)
    hip=np.diff(spin_hips)
    opp=(np.abs(hip)>.025)&((turn*hip)<0)
    clips=np.char.partition(labels,"@")[:,0]
    f_jerk=[]
    for c in np.unique(clips):
        order=seq[clips[seq]==c]
        f_jerk.extend(np.linalg.norm(np.diff(center[order],n=3,axis=0),axis=1))
    assert len(spin)>20
    return dict(
        bind_rearmost_mm=int(-coords[:,2].min()*1000),
        idle_tilt_deg=round(angle[0,1].item(),2),
        tilt_deg=stat(angle),
        lower_length=stat(length[:,:4].sum(axis=1)),
        full_length=stat(length.sum(axis=1)),
        spin_length=stat(length[spin].sum(axis=1)),
        spin_min_vertical_step=round(float(np.diff(vec[spin,:5],axis=1)[:,:,:,1].min()),3),
        min_vertical_step=round(float(np.diff(vec[:,:5],axis=1)[:,:,:,1].min()),3),
        drop=stat(drop),
        full_drop=stat(vec[:,-1,:,1]),
        back_depth_mm=stat(-center[:,2]*1000),
        yaw_error_deg=stat(np.abs(np.degrees(yaw))),
        turn_deg=np.round(np.degrees([spin_hips[-1]-spin_hips[0],turns[-1]-turns[0]]),3).tolist(),
        opposing_steps=int(opp.sum()),
        peak_delta_yaw_deg=round(float(np.degrees(np.abs(turn-hip)).max()),2),
        jerk_mm_per_frame3=stat(np.array(f_jerk)*1000),
        spin_jerk_mm_per_frame3=stat(np.linalg.norm(np.diff(center[spin],n=3,axis=0),axis=1)*1000)
    )
def fieldcheck(name):
    coords,sels,amounts=apply(name)
    idx=np.where(p[:,1]<1.245)[0]
    frames=np.arange(len(labels))
    q=transform(idx,frames,coords,sels,amounts)
    d=gap(q,frames)
    i,j=np.unravel_index(d.argmin(),d.shape)
    return dict(worst=int(d.min()*1000),sample=str(labels[i]),vertex=p[idx[j]].tolist(),affected=int((d.min(axis=1)<0).sum()))
if __name__=="__main__" and "--" in sys.argv:
    result=dict(armor_sha=asset.sha,clip_sha=hashlib.sha256((opts.frame/"warrior_clips.glb").read_bytes()).hexdigest(),samples=len(labels),fps=60,marker_ids=[int(i) for i in track],percentiles=[0,50,95,100],tests={})
    for name in opts.variants:
        info=metrics(name)
        result["tests"][name]=info
        print(name,info)
    (here/f"{opts.name}-stability.json").write_text(json.dumps(result,indent=2)+"\n")
elif __name__=="__main__":
    checks={}
    for name in sys.argv[1:]:
        info=metrics(name)
        info["field"]=fieldcheck(name)
        checks[name]=info
        print(name,info)
    (here/"motion_stats.json").write_text(json.dumps(checks,indent=2))

