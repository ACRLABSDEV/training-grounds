import sys,os,math,itertools
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
import verify,sight
import numpy as np
profile=np.load(root/'profile-all-30.npz')
steps=np.linspace(0,1,85)
y=np.round(-25+steps*84).astype(int)+60
z=profile['z']
candidates=[]
for x1,x2 in itertools.product(range(43,63),range(55,81)):
    x=np.round(x1+steps*(x2-x1)).astype(int)
    thresholds=np.maximum.reduce([z[x+u,y+v] for u,v in [(0,0),(-1,0),(1,0),(0,-1),(0,1)]])
    for z1 in range(5,14):
        maximum_margin=float(z1*.01-thresholds[0])
        if maximum_margin<-.003:continue
        z2=math.ceil(max((thresholds[1:]*100-z1*(1-steps[1:]))/steps[1:]))
        if z2>5:continue
        p=np.array([-x1,-25,z1])*.01
        q=np.array([-x2,59,z2])*.01
        control=np.vstack([p,p+(q-p)*.55,q])
        val=control[:,0]-.78*control[:,2]
        score=(val[1]+.65)**2 + .5*(val[2]+.64)**2 + (val[0]+.54)**2+.25*((x1-49)*.01)**2
        candidates.append((score,(x1,x2,z1,z2)))
res={}
for score,k in sorted(candidates):
    if not res or min(np.linalg.norm(np.subtract(k,prev)) for prev in res.values())>=4:
        res['v'+str(len(res))]=k
    if len(res)>=8:break
print(res,flush=True)
routes=verify.routes
routes.clear()
for name,(x1,x2,z1,z2) in res.items():
    routes[name]=((-.01*x1,-.25,.01*z1),(-.01*x2,.59,.01*z2),.046)
routes.update({
    'flat': ((-.52,-.25,.095),(-.74,.59,-.055),.046),
    'settled': ((-.515,-.25,.10),(-.735,.59,-.035),.046),
    'flush' : ((-.53,-.25,.085),(-.72,.59,-.015),.046),
    'dense' : ((-.495,-.25,.095),(-.745,.59,-.02),.046),
    'low' : ((-.515,-.25,.103),(-.70,.59,-.03),.046),
    'clip' : ((-.60,.20,.033),(-.63,.25,-.018),.018),
})
verify.root=root/'shallow'
sight.root=verify.root
verify.root.mkdir(exist_ok=True)
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    verify.verify(args[0] if args else 'attack_mh,attack_oh_3,rend,whirlwind',int(args[1]) if len(args)>1 else 60,'current' in args)
    sight.sight('current' in args)

