import sys,json,math
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
import numpy as np
import verify
p,q,r=verify.routes['broad']
p,q=np.array(p),np.array(q)
axis=(q-p)/np.linalg.norm(q-p)
lo=p-.18*axis
hi=q-.23*axis
cross=np.array([axis[1],-axis[0],0])
cross/=np.linalg.norm(cross)
print('Endpoints',lo,hi,'cross',cross,flush=True)
routes={'short':(lo.tolist(),hi.tolist(),.046),'tail':(lo.tolist(),(lo+.075*axis).tolist(),.08)}
for sign in [-1,1]:
    for length in [.10,.15,.20]:
        v=lo+.035*axis
        routes[f'wing{sign:+d}_{length}']=(v.tolist(),(v+sign*cross*length).tolist(),.025)
for k,z in enumerate([.09,.11,.13,.15,.17]):
    routes[f'level{k}']=((-.58,-.39,z),(-.32,-.39,z),.025)
routes['yoke']=((-.635,.226,.051),(-.62,.241,-.024),.018)
verify.routes.clear()
verify.routes.update(routes)
verify.root=root/'extend'
verify.root.mkdir(exist_ok=True)
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    verify.verify(args[0] if args else 'attack_mh,attack_oh_3,rend,whirlwind',int(args[1]) if len(args)>1 else 60,'current' in args)

