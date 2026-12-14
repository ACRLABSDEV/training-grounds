from pathlib import Path
import numpy as np
import sys
ws=Path(__file__).resolve().parent
f=np.load(ws.parent/"poses"/"2821566f-30.npz")
labels=[str(n)+"@"+str(round(t,3)) for n,t in zip(f["names"],f["times"])]
names=f["bones"].tolist()
D=f["D"]
D=np.linalg.inv(D[:,names.index("spine_04"),None])@D
def sample(name):
    file=np.load(ws/"baseline"/(name+".npz"))
    b=file["positions"]
    w=file["weights"]
    p=np.column_stack((b,np.ones(len(b),dtype="f")))
    pts=np.zeros((len(D),len(p),4),dtype="f")
    for i in np.flatnonzero(w.max(axis=0)):
        ix=np.flatnonzero(w[:,i])
        pts[:,ix]+=(D[:,i]@p[ix].T).transpose(0,2,1)*w[ix,i,None]
    return pts
front=sample("Reef_forearms")
wrist=sample("wrist")
arm=sample("Reef_upperArms")
head=sample("head")
back=sample("back")
ranged=sample("ranged")
def grid(pts,lo,step,n,m,order,s):
    pts=pts*[s,1,1]
    out=np.full((m,n),-999,dtype="f")
    j,k,l=order
    mask=(pts[...,j]>lo[0]-.5*step)&(pts[...,j]<lo[0]+step*(n-.5))&(pts[...,k]>lo[1]-.5*step)&(pts[...,k]<lo[1]+step*(m-.5))
    x=np.clip(np.rint((pts[...,j][mask]-lo[0])/step).astype(int),0,n-1)
    z=np.clip(np.rint((pts[...,k][mask]-lo[1])/step).astype(int),0,m-1)
    np.maximum.at(out,(z,x),pts[...,l][mask])
    print("    "+"".join("%5d"%round(1000*(lo[0]+j*step)) for j in range(n)))
    for i,val in enumerate(out):print(f"{round(1000*(lo[1]+i*step)):4d}","".join("%5d"%round(1000*q) if q>.25 else "    ." for q in val))
args=sys.argv[sys.argv.index("--")+1:]
for s in (-1,):
    for wp in map(float,args):
        w=(1-wp)*D[:,names.index("spine_04")]+wp*D[:,names.index("pauldron_l" if s==1 else "pauldron_r")]
        R=np.linalg.inv(w)
        def project(model):
            return model@R[:,:3].transpose(0,2,1)
        for k,f in [("fore",front),("wrist",wrist),("upper",arm),("head",head),("cape",back)]:
            print(k,s,wp)
            p=project(f)
            q=p[p[...,0]<-.181]
            n,m=17,12
            z=np.rint((q[:,2]+.24)/.03).astype(int)
            y=np.rint((q[:,1]-1.94)/.03).astype(int)
            mask=(z>=0)&(z<n)&(y>=0)&(y<m)
            arr=np.full((m,n),-999,dtype="f")
            sign=1 if k in ("fore","wrist") else -1
            np.maximum.at(arr,(y[mask],z[mask]),sign*q[mask,0])
            print("    "+"".join("%5d"%round(-240+j*30) for j in range(n)))
            for i,val in enumerate(arr):print(f"{round(1940+i*30):4d}","".join("%5d"%round(1000*abs(b)) if b>-3 else "    ." for b in val))

