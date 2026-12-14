import sys,time,json
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from clasp import fixture
from mount import frames
import numpy as np
import verify
pivot,orient=fixture()
sleeve=np.array([pivot+orient@[0,y,-.024] for y in (.018,.138)])
anchors=np.array([[-.638,.115,.010],[-.645,.249,.008]])
alternates=np.array([[-.647,.113,-.006],[-.641,.236,-.006]])
routes={}
for k,a in enumerate(sleeve):
    for t,end in enumerate((anchors[k],alternates[k])):
        delta=orient.T@(end-a)
        print('Brace',k,t,np.round(a,5),np.round(end,5),'offset',np.round(delta,6))
        routes[f'brace{k}_{t}']=(a.tolist(),end.tolist(),.026)
        routes[f'cap{k}_{t}']=(end.tolist(),end.tolist(),.029)
verify.routes.clear()
verify.routes.update(routes)
verify.root=root/'attach'
verify.root.mkdir(exist_ok=True)
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    verify.verify(args[0] if args else 'attack_mh,attack_mh_2,attack_oh_3,rend,recklessness,whirlwind',int(args[1]) if len(args)>1 else 60,True)

