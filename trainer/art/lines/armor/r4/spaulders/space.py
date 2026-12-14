from pathlib import Path
import sys
ws=Path(__file__).resolve().parent
src=(ws/"checkfit.py").read_text().split("stats={}")[0].replace('checks=["Reef_head","Reef_Ivory","head","ranged","back","Reef_upperArms","Reef_forearms","mace","axe"]','checks=["Reef_head","head","ranged","back","Reef_upperArms","Reef_forearms","wrist"]')
exec(src)
from screen import mask
from types import SimpleNamespace
from collections import Counter
import itertools
active=(plate.b[plate.f,0].mean(axis=1)>.12)
side=plate.f[active].tolist()
metal=plate.m[active]!="Foundry_leather"
links=names.index("pauldron_l")
spine=names.index("spine_04")
arm=names.index("upper_arm_l")
bases=plate.b
weights=plate.weights
ratio=np.clip(weights[:,links]/.765,0,1)
rel=np.clip((bases[:,2]+.144)/.177,0,1)
def alt(alpha,z,y,tilt=0,wa=0):
    p=bases.copy()
    p[:,2]+=ratio*rel*z
    p[:,1]+=ratio*(y+tilt*rel)
    w=weights.copy()
    w[:,links]*=alpha/.765
    w[:,spine]+=weights[:,links]-w[:,links]-wa*ratio
    w[:,arm]+=wa*ratio
    h=np.column_stack((p,np.ones(len(p),dtype="f")))
    blocks=[]
    for i in np.flatnonzero(w.max(axis=0)):
        tab=np.flatnonzero(w[:,i])
        blocks.append((i,tab,h[tab]*w[tab,i,None]))
    def shape(d):
        x=np.zeros_like(bases)
        for i,ix,q in blocks:x[ix]+=q@d[i,:3].T
        return x
    return shape
origin=np.load(ws.parent/"poses"/"2821566f-30.npz")["D"][0]
B=obs["Reef_head"]
B.deform(origin)
actor=SimpleNamespace(source=B.b,faces=B.f,xyz=B.x)
ear=mask("ear_l",{"Reef_head":actor},"frontr",False)[0]
tests=[(.765,0,0,0,0),(.23,-.04,0,0,0),(.18,-.03,0,0,0),(.3,-.038,-.02,0,0),(.34,-.062,-.01,0,0),(.3,-.04,0,-.02,0),(.44,-.068,0,-.035,0),(.48,-.067,.005,-.047,0),(.27,-.031,0,0,.04),(.31,-.04,0,0,.08),(.36,-.04,0,0,.12),(.44,-.042,0,-.012,.19),(.6,-.058,0,-.033,.29)]
entries=[]
for t in tests:
    shape=alt(*t)
    actor=SimpleNamespace(source=bases,faces=plate.f[active],xyz=shape(origin))
    q=mask("armor_shoulder",{"armor_shoulder":actor},"frontr",False)[0]
    pixels=int(((q>ear)&(ear>0)).sum())
    print(t,pixels,flush=True)
    entries.append((t,shape,pixels,Counter(),Counter(),{}))
for i,((pose,t),d) in enumerate(zip(poses,D)):
    if i>=16 and not (pose in ("overpower","bloodthirst","attack_oh","attack_oh_2","attack_oh_3","execute","whirlwind","rend","berserking","recklessness") and t<=.9 and int(round(t*fps))%2==0):continue
    probes=[]
    for key,B in obs.items():
        B.deform(d)
        if B.hi[0]<.35 or B.hi[1]<1.75:continue
        probes.append((key,B))
    for label,shape,pixels,held,allhits,details in entries:
        xyz=shape(d)
        tree=BVHTree.FromPolygons(xyz.tolist(),side,all_triangles=True)
        for key,B in probes:
            pairs=tree.overlap(B.tree())
            if not pairs:continue
            ids=np.asarray(pairs)[:,0]
            if np.any(metal[ids]):
                k=key
            elif key in ("back","ranged"):k=key+"+leather"
            else:continue
            allhits[k]+=1
            if i<16:held[k]+=1
            details.setdefault(k,[]).append([pose,round(t,3),len(pairs)])
    if i==15:
        for label,shape,pixels,held,_,_ in entries:print(label,pixels,dict(held),flush=True)
for label,shape,pixels,held,allhits,details in entries:print("END",label,pixels,dict(held),dict(allhits),flush=True)
(ws/("space-"+cliphash[:8]+".json")).write_text(json.dumps([dict(transform=label,pixels=pixels,held=held,all=allhits,hits=details) for label,shape,pixels,held,allhits,details in entries],indent=1)+"\n")

