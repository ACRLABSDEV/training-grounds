from pathlib import Path
import numpy as np
import sys
ws=Path(__file__).resolve().parent
f=np.load(ws.parent/"poses"/"2821566f-30.npz")
labels=[str(n)+"@"+str(round(t,3)) for n,t in zip(f["names"],f["times"])]
names=f["bones"].tolist()
D=f["D"]
D=np.linalg.inv(D[:,names.index("spine_04"),None])@D
def list_pts(name):
    file=np.load(ws/"baseline"/(name+".npz"))
    b=file["positions"]
    w=file["weights"]
    p=np.column_stack((b,np.ones(len(b),dtype="f")))
    def shape(d):
        pts=np.zeros_like(b)
        for i in np.flatnonzero(w.max(axis=0)):
            ix=np.flatnonzero(w[:,i])
            pts[ix]+=(p[ix]@d[i,:3].T)*w[ix,i,None]
        return pts
    return shape
body={name:list_pts(name) for name in ["Reef_upperArms","Reef_head","head","ranged","back","Reef_Ivory"]}
for c in ["idle_combat@0.5","attack_mh@0.25","attack_oh@0.25","execute@0.3","execute@0.4","bloodthirst@0.25","dynamite@0.3","recklessness@0.3"]:
    d=D[labels.index(c)]
    print(c)
    side=1 if c.startswith(("blood","attack_oh")) else -1
    L="l" if side==1 else "r"
    def print_row(n,pts):
        y=pts[:,1];z=pts[:,2]
        pts=pts[(y>1.89)&(z>-.205)&(z<.245)]
        if len(pts):
            print(n.ljust(16),("low",np.rint(1000*pts.min(axis=0)).astype(int)),("high",np.rint(1000*pts.max(axis=0)).astype(int)))
    for name,f in body.items():print_row(name,f(d)*[side,1,1])
    p=np.array([[side*x,y,z,1] for x,y,z in [[.37,2.04,-.03],[.38,2.12,.088],[.47,2.15,.03],[.7,2.16,.03],[.81,2.21,.03]]])
    for n in ["spine_04","clavicle_"+L,"pauldron_"+L,"upper_arm_"+L]:print(n.ljust(16),np.rint(1000*(p@d[names.index(n),:3].T)*[side,1,1]).astype(int).tolist())
