import sys,json,time,math,os
from pathlib import Path
sys.dont_write_bytecode=True
root = Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import frames, base, out, GLB, Surface
import numpy as np
routes={
    'clear': ((-.520,-.25,.10),(-.74,.59,.082),.046),
    'left': ((-.49,-.25,.09),(-.79,.59,.075),.046),
    'highlean': ((-.50,-.19,.105),(-.79,.63,.075),.046),
    'flush': ((-.53,-.25,.089),(-.74,.59,.05),.046),
    'vertical': ((-.585,-.25,.10),(-.63,.59,.075),.046),
    'broad': ((-.495,-.25,.11),(-.74,.59,.095),.046),
    'upright': ((-.555,-.25,.11),(-.625,.59,.095),.046),
    'lean': ((-.475,-.25,.11),(-.775,.59,.095),.046),
    'high': ((-.525,-.18,.11),(-.695,.63,.095),.046),
    'near': ((-.46,-.25,.11),(-.55,.59,.095),.046),
    'compact': ((-.46,-.23,.10),(-.48,.48,.085),.046),
    'long': ((-.46,-.25,.11),(-.70,.59,.10),.046),
    'slant': ((-.45,-.28,.12),(-.64,.59,.070),.046),
    'tight': ((-.45,-.27,.095),(-.51,.60,.075),.046),
    'inboard': ((-.45,-.23,.125),(-.42,.62,.105),.046)
}
def project(back,pts):
    size=2.42/2.12
    yaw,pitch=.415,.3855
    cy,sy,cp,sp=math.cos(yaw),math.sin(yaw),math.cos(pitch),math.sin(pitch)
    delta=(pts@back[:3,:3].T+back[:3,3])*[-1.,1.,-1.] - [0,1.36*size,0.]
    view=delta@np.array([[cy,0,-sy],[-sy*sp,cp,-cy*sp],[sy*cp,sp,cy*cp]]).T
    px=1117/math.tan(math.radians(27))/(25.35*size-view[:,2])
    return np.array([1728.,1117.])+view[:,:2]*px[:,None]*[1,-1]
def verify(sweep,fps,current=False):
    started=time.monotonic()
    samples={}
    results={}
    px={}
    old_ranged=Surface(GLB(base/'weapons.glb'),'ranged',socket=0).source
    print('r3 socket bounds',old_ranged.min(axis=0),old_ranged.max(axis=0),flush=True)
    radius=.2
    step=.004
    for k,(p,q,r) in routes.items():
        start,end=np.array([p,q])
        count=math.ceil(np.linalg.norm(start-end)/step)
        samples[k]=np.linspace(start,end,count+1)
        results[k]={}
        px[k]={}
    allpos=np.concatenate(list(samples.values()))
    lower,upper=allpos.min(axis=0)-radius,allpos.max(axis=0)+radius
    for i,(label,back,obs) in enumerate(frames(sweep,fps,current)):
        if i<16:
            for k,pts in samples.items():
                p=project(back,pts[[0,-1]])
                px[k][label]=dict(pixels=np.round(p,1).tolist(),length=round(np.linalg.norm(p[0]-p[1]),1),min_z=round(float((pts@back[:3,:3].T+back[:3,3])[:,2].min()-routes[k][2]),4),old_min_z=round(float((old_ranged@back[:3,:3].T+back[:3,3])[:,2].min()),4))
                if i<2:print(k,label,px[k][label],flush=True)
        for n,obj in obs.items():
            if np.any(obj.high<lower) or np.any(obj.low>upper):continue
            find=obj.tree().find_nearest
            for name,pts in samples.items():
                limit=results[name].get(n,{}).get('distance',radius)
                close=np.where(np.all((pts>=obj.low-limit)&(pts<=obj.high+limit),axis=1))[0]
                if not close.size:continue
                best=limit
                for j,x in zip(close,pts[close].tolist()):
                    co,_,face,d=find(x,best)
                    if co is not None and d<best:
                        point,surface,fid=x,list(co),face
                        best=d
                if best<limit:
                    results[name][n]=dict(distance=best,mm=round(1000*(best-routes[name][2]-step*.5),2),pose=label,axis=np.round(point,4).tolist(),surface=np.round(surface,4).tolist(),face=fid)
        if i==15 or i%100==99:
            print(i+1,'frames',round(time.monotonic()-started,1),{k:min(((v['mm'],p,v['pose']) for p,v in item.items()),default=None) for k,item in results.items()},flush=True)
    for k,item in results.items():
        print(k,sorted((v['mm'],p,v['pose']) for p,v in item.items())[:6])
    print(i+1,'frames',round(time.monotonic()-started,1),flush=True)
    (root/f'results-{sweep}-{fps}-{"new" if current else "base"}.json').write_text(json.dumps(dict(count=i+1,sweep=sweep,fps=fps,sampling=step,tubes=routes,projections=px,minima=results),indent=1))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    verify(args[0] if args else 'whirlwind',int(args[1]) if len(args)>1 else 60,'current' in args)

