import numpy as np
from pathlib import Path
import time,sys
here=Path(__file__).resolve().parent
fields=np.load(here/"field.npz")
cloud=np.load(here/"back.npz")
names=fields["names"].tolist()
local=fields["local"]
labels=fields["pose"]
world=fields["world"]
p=cloud["points"]
depth=fields["depth"]
depth=np.minimum.reduce([depth,np.roll(depth,1,1),np.roll(depth,-1,1)])
depth=np.minimum.reduce([depth,np.roll(depth,1,2),np.roll(depth,-1,2)])
crit=np.where((depth[:,15:70,19:62].min(axis=(1,2))<-.46)|(np.arange(len(labels))<16)|np.char.startswith(labels,"whirlwind"))[0]
rig=lambda name:local[:,names.index(name),:3]
def smooth(x):
    a=np.clip(x,0,1)
    return a*a*(3-2*a)
def deformed(points,labels,weights):
    out=np.zeros((len(labels),len(points),3),dtype="f")
    for bone,W in weights.items():
        M=rig(bone)[labels]
        out+=(points@M[:,:,:3].transpose(0,2,1)+M[:,None,:,3])*np.broadcast_to(np.asarray(W,dtype="f"),(len(points),))[None,:,None]
    return out
def gap(xyz,idx):
    i=np.clip(np.rint(xyz[:,:,0]*50).astype(int)+42,0,83)
    j=np.clip(np.rint(xyz[:,:,1]*50).astype(int)+4,0,83)
    return depth[idx[:,None],i,j]-xyz[:,:,2]
def filterpoints(x=.06,y=.04):
    ix=np.where(p[:,1]<1.25)[0]
    ix=ix[np.argsort(-p[ix,2])]
    first=np.unique(np.round(p[ix,:2]/[x,y]),axis=0,return_index=True)[1]
    return ix[first]
def bone(s):
    return dict(f="foot_r",s="shin_r",t="thigh_r",p="spine_01",a="tabard_01",b="tabard_03",l="foot_l",u="thigh_l",o="shin_l",r="root",k="shin_twist_r",g="thigh_twist_r")[s]
def weight(desc,pts):
    x,y,z=pts.T
    fade=smooth((1.245-y)/.59)
    rest=np.ones_like(y)
    weights={}
    for k,v in desc.items():
        a=fade*v
        weights[bone(k)]=a
        rest-=a
    weights["hips"]=rest
    return weights
def evaluate(desc,sample=None,vals=None):
    if sample is None:sample=filterpoints(.064,.062)
    points=p[sample].copy()
    x,y,z=points.T
    if vals is not None:
        points[:,2]+=np.interp(y,[.38,.56,.77,.99,1.18,1.245],vals)
    q=deformed(points,crit,weight(desc,points))
    g=gap(q,crit)
    h=np.argmin(g,axis=0)
    minimum=g.min(axis=0)
    bins=np.round(y/.1).astype(int)
    bads=np.unique(crit[np.where(g<0)[0]])
    j=np.argmin(minimum)
    print(str(desc).ljust(34), len(bads),[round(1e3*np.min(minimum[bins==i])) for i in range(4,13)],labels[crit[h[j]]],np.round(points[j]*1e3).astype(int),np.round(q[h[j],j]*1e3).astype(int))
if __name__=="__main__":
    print("criticals",len(crit),len(filterpoints(.064,.062)))
    for d in [{},{"p":.6},{"t":.5},{"s":.5},{"f":.3},{"f":.5},{"f":.65},{"f":.8},{"f":.4,"p":.4},{"f":.4,"t":.2,"a":.05},{"f":.48,"t":.24,"p":.22},{"f":.25,"s":.2,"t":.25},{"f":.35,"l":.15,"a":.05},{"f":.38,"k":.3},{"f":.40,"p":.42,"b":.04},{"f":.32,"p":.50,"a":.08},{"f":.34,"l":.15,"p":.5}]:
        evaluate(d)

