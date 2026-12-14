from search import *
import time
def configure(full=False):
    sel,frames=sample(full)
    if not full:
        extra=np.where((p[:,1]<.7)&(abs(p[:,0])<.36)&(p[:,2]>-.57))[0]
        sel=np.unique(np.r_[sel,extra[::6]])
    vals=np.array([vertex(y,x) for y in [.43,.69,.96,1.245] for x in [-.28,0,.28]])
    pts=np.vstack((vals,p[sel]))
    x,y,z=pts.T
    h=np.clip((1.245-y)/.8225,0,1)
    e=np.minimum(1,(x/.395)**2)
    ss=smooth(h)
    j=ss*(1-ss)*4
    Y=world[frames,names.index("hips"),1,:3]
    Ys=Y[:,None,:]
    init=time.monotonic()
    def visit(bones,params,details=False):
        a,b,c,center,curl,fall,bias,skew,skew_y,xx,ax,bx,a1,b1=params
        t=h*(1-bias)+bias*ss
        points=pts.copy()
        points[:,0]+=xx*ss
        points[:,1]+=skew_y*ss
        points[:,2]+=.8225*((center-curl*e+skew*x)*ss+fall*j)
        qa=((a+ax*x)*t+a1*j)
        qb=((b+bx*x)*t+b1*j)
        qc=c*t
        lo=min(qa.min(),qb.min(),qc.min())
        hi=(qa+qb+qc).max()
        penalty=1000*max(0,-lo)+1000*max(0,hi-1.)
        if penalty>32 and not details:return 250+penalty
        Q=np.broadcast_to(points,(len(frames),)+points.shape).copy()
        for key,u in zip(bones,(qa,qb,qc)):
            M=rig(key)[frames]
            impact=points@M[:,:,:3].transpose(0,2,1)+M[:,None,:,3]-points
            Q+=impact*u[None,:,None]
        g=gap(Q[:,12:],frames)
        worst=g.min()
        cap=(Q[:,0:3,:]-Q[:,9:12,:])
        length=np.linalg.norm(cap,axis=-1)
        drop=-(Ys*cap).sum(axis=2)
        angle=np.degrees(np.arccos(np.clip(drop/length,-1,1)))
        width=Q[:,2,:]-Q[:,0,:]
        twist=np.degrees(np.arctan2(width[:,2],width[:,0]))
        spread=np.linalg.norm(width,axis=-1)/.56
        lengthsteps=np.linalg.norm(Q[:,3:12]-Q[:,:9],axis=2)
        vertical=(Ys*(Q[:,3:12]-Q[:,:9])).sum(axis=2)
        overhang=float(np.maximum(0,-points[:,2].min()-.70))
        cost=penalty+1200*max(0,.021-worst)+.106*angle.mean()+.06*angle.max()+.075*np.abs(twist).max()+8*(.80-length.min())+10*max(0,.88-spread.min())+7*max(0,1-spread.mean())-4*center+2*curl+8*max(0,.46-drop.min())+42*max(0,.52-length.min())+15*max(0,.1-vertical.min())+70*max(0,-vertical.min())+10*abs(xx)+8*abs(skew_y)+30*overhang+5.5*sum(w for b,w in zip(bones,[a,b,c]) if b.startswith("foot"))+3*max(0,.8-length.mean())+3*max(0,.06-c)
        if details:
            i,jj=np.unravel_index(g.argmin(),g.shape)
            return dict(score=float(cost),worst=float(worst),tilt=angle.mean().item(),max_tilt=angle.max().item(),length=length.min().item(),mean_length=length.mean().item(),drop=drop.min().item(),twist=np.abs(twist).max().item(),spread=spread.min().item(),frame=str(labels[frames[i]]),point=points[jj+12].tolist(),params=list(params),bones=list(bones),step=float(vertical.min()),overhang=overhang,local_min=round(float(lo),4),local_max=round(float(hi),4))
        return cost
    return visit
if __name__=="__main__":
    start=time.monotonic()
    fn=configure()
    deep=configure(True)
    results=[]
    rng=np.random.default_rng(854089)
    bounds=np.array([[.0,.0,.04,-.075,-.15,-.148,0.,-.24,-.12,-.08,-.4,-.4,-.16,-.16],[.85,.85,.22,.32,.22,.15,1.,.24,.08,.12,.4,.4,.24,.24]])
    priors=json.load(open(here/"results.json"))
    groups=[r for r in priors if r["score"]<13 and r["bones"][0]!=r["bones"][1] and r["bones"][0]!="foot_l"]
    groups.extend([dict(bones=[k[0],k[1],"tabard_02"],params=[k[2],k[3],.05,.07,.09,.04,.65,.025]) for k in [("spine_02","thigh_twist_r",.66,.24),("spine_02","thigh_r",.74,.17),("shin_twist_r","shin_twist_l",.38,.18),("spine_01","shin_twist_l",.3,.37),("spine_01","thigh_twist_r",.62,.24),("thigh_twist_r","foot_r",.24,.38)]])
    for ri,r in enumerate(groups):
        genes=tuple(r["bones"])
        initial=np.array([*r["params"],0.,0.,0.,0.,0.,0.])
        initial[5]*=.25
        initial[2]=max(.04,initial[2])
        vals=[initial,bounds[0]*.15+initial*.85,bounds[0]*.25+initial*.75]
        for phase in range(15):
            for _ in range(40):
                if _<12:
                    cand=vals[_%min(3,len(vals))].copy()
                    group=rng.choice(14,3,replace=False)
                    cand[group]+=rng.normal(size=3)*np.array([.13,.12,.025,.074,.07,.047,.24,.10,.045,.048,.12,.12,.069,.069])[group]*(.85**phase)
                else:
                    cand=vals[_%min(len(vals),5)]+rng.normal(size=14)*np.array([.104,.105,.023,.075,.06,.039,.22,.07,.046,.044,.14,.14,.059,.059])*(.85**phase)
                cand=cand.clip(*bounds)
                for k in range(2):
                    cand[10+k]=cand[10+k].clip(-1.85*cand[k],1.85*cand[k])
                    cand[12+k]=max(-.12*cand[k],cand[12+k])
                vals.append(cand)
            scores=[fn(genes,v) for v in vals]
            vals=[vals[j] for j in np.argsort(scores)[:5]]
        pick=min([deep(genes,v,True) for v in vals[:2]],key=lambda x:x["score"])
        results.append(pick)
        print(genes,round(pick["score"],2),np.round(pick["params"],3),round(pick["worst"]*1000),pick["frame"],round(pick["length"],2),round(pick["twist"]),round(pick["step"],2),round(pick["tilt"]),flush=True)
        (here/"optima.json").write_text(json.dumps(sorted(results,key=lambda r:r["score"]),indent=2))
    print("Elapsed",time.monotonic()-start)

