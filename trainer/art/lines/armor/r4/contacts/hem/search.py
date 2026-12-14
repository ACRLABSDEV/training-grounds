from solve import *
import itertools,json
P="hips"
blends=["spine_01","spine_02","spine_03","thigh_r","thigh_twist_r","shin_r","shin_twist_r","shin_l","foot_l","foot_r"]
combinations=[(a,b,"tabard_02") for a,b in itertools.combinations(blends,2)]
def sample(full):
    if full:
        return np.where(p[:,1]<1.245)[0],np.arange(len(labels))
    candidates=filterpoints(.069,.066)
    ids=np.unique(np.r_[np.arange(16),np.where(np.char.startswith(labels,"whirlwind"))[0],np.where(depth[:,16:65,18:55].min(axis=(1,2))<-.78)[0],crit[::32]])
    return candidates,ids
def vertex(y,x):
    return np.array([x,y,-np.interp(y,[.34,.68,1.055,1.245],[.725,.653,.507,.423])+.08*(x/.38)**2],dtype="f")
def setup(check=False):
    sel,frames=sample(check)
    pts=np.vstack(([vertex(.43,-.28),vertex(.43,0),vertex(.43,.28)],p[sel]))
    x,y,z=pts.T
    h=np.clip((1.245-y)/.8225,0,1)
    e=np.minimum(1,(x/.395)**2)
    ss=smooth(h)
    Y=world[frames,names.index("hips"),1,:3]
    Ys=Y[:,None,:]
    ref=rig(P)[frames]
    init=time.monotonic()
    def visit(bones,params,details=False):
        a,b,c,center,curl,fall,bias,skew=params
        weights=(a,b,c,1-a-b-c)
        t=h*(1-bias)+bias*ss
        points=pts.copy()
        edge=center-curl*e+skew*x
        points[:,2]+=.8225*(edge*ss+fall*h*(1-h))
        D=sum((float(w)*rig(bone)[frames] for w,bone in zip(weights,bones+(P,))))
        Q=points@D[:,:,:3].transpose(0,2,1)+D[:,None,:,3]
        Q=(Q-points)*t[None,:,None]+points
        g=gap(Q[:,3:],frames)
        worst=g.min()
        cap=(Q[:,0:3,:]-np.array([vertex(1.245,x) for x in [-.28,0,.28]]))
        length=np.linalg.norm(cap,axis=-1)
        drop=-(Ys*cap).sum(axis=2)
        angle=np.degrees(np.arccos(np.clip(drop/length,-1,1)))
        width=Q[:,2,:]-Q[:,0,:]
        twist=np.degrees(np.arctan2(width[:,2],width[:,0]))
        spread=np.linalg.norm(width,axis=-1)/.56
        score=180*max(0,.024-worst)+800*max(0,.005-worst)+.085*angle.mean()+.043*angle.max()+.05*np.abs(twist).max()+9*(.80-length.min())+5*max(0,.9-spread.min())+6*max(0,1-spread.mean())-7*center+3*curl+3.5*max(0,.5-drop.min())+5*sum(w for b,w in zip(bones,weights) if b.startswith("foot"))
        if details:
            i,j=np.unravel_index(g.argmin(),g.shape)
            return dict(score=float(score),worst=float(worst),tilt=angle.mean().item(),max_tilt=angle.max().item(),length=length.min().item(),mean_length=length.mean().item(),drop=drop.min().item(),twist=np.abs(twist).max().item(),spread=spread.min().item(),frame=str(labels[frames[i]]),point=points[j+3].tolist(),params=list(params),bones=list(bones))
        return score
    return visit
if __name__=="__main__":
    start=time.monotonic()
    visit=setup()
    results=[]
    rng=np.random.default_rng(134156)
    bounds=np.array([[.02,.02,.035,-.04,.02,-.15,0.,-.20],[.85,.85,.14,.29,.21,.35,1,.2]])
    for genes in combinations:
        vals=[np.array([a,b,.05,.09,.085,.065,.57,.0]) for a,b in itertools.product(np.arange(.1,.81,.10),repeat=2) if a+b<.95]
        for phase in range(7):
            scores=[visit(genes,v) for v in vals]
            vals=[vals[i] for i in np.argsort(scores)[:4]]
            if phase==6:break
            for i in range(21):
                cand=vals[i%4]+rng.normal(size=8)*np.array([.11,.12,.022,.055,.055,.09,.22,.08])*(.75**phase)
                cand=cand.clip(*bounds)
                if sum(cand[:3])>.995:cand[:3]*=.99/sum(cand[:3])
                vals.append(cand)
        results.append(visit(genes,vals[0],True))
        r=results[-1]
        print(genes,round(r["score"],2),np.round(vals[0],3),round(r["worst"]*1000),r["frame"],round(r["length"],2),round(r["twist"]),flush=True)
    (here/"results.json").write_text(json.dumps(sorted(results,key=lambda r:r["score"]),indent=2))
    print("Elapsed",time.monotonic()-start)

