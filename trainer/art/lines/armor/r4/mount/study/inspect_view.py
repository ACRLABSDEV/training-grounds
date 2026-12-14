import sys,math,json
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from sight import *
for i,(label,back,obs) in enumerate(frames('',60,False)):
    print(label,back,lens(back))
    p,q,r=routes['broad']
    pts=np.linspace(p,q,20)
    for key,m in obs.items():
        if key not in ['armor_shoulder','armor_chest','armor_head','armor_wrist','Reef_upperArms','Reef_Strands','axe','mace']:continue
        px=project(back,m.xyz)
        print(key,np.round(px.min(axis=0)),np.round(px.max(axis=0)),np.round(m.low,3),np.round(m.high,3))
        p=pts.copy()
        c=project(back,p)
        dist=[]
        for s in c:
            d=np.linalg.norm(px-s,axis=1)
            dist.append(round(float(d.min()),1))
        print('gap',dist)
    if i==1:break
