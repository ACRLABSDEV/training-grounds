import sys,time
sys.dont_write_bytecode=True
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from motion import *
start=time.monotonic()
poses,names,d,world=motion()
local=np.linalg.inv(d[:,names.index("hips"),None])@d
slots=models(names)
points=[]
weights=[]
indices=[]
for n,obj in slots.items():
    if n=="armor_back":continue
    head=names_for(obj,names)
    select=np.unique(np.rint(obj.source*600),axis=0,return_index=True)[1]
    p=obj.homogeneous[select]
    w=obj.weights[select]
    j=obj.model.bones[obj.skin][0][obj.joints[select]]
    points.append(p)
    indices.append(j)
    weights.append(w)
p=np.concatenate(points)
w=np.concatenate(weights)
j=np.concatenate(indices)
print("points",len(p),"pose count",len(poses),flush=True)
blocks=[]
for jid in np.unique(j):
    v,c=np.nonzero((j==jid)&(w>0))
    if len(v):
        blocks.append((jid,v,p[v]*w[v,c,None]))
print("blocks",len(blocks),"elapsed",time.monotonic()-start,flush=True)
zsize=.020
shape=(len(poses),84,84)
depth=np.full(shape,.45,np.float32)
q=np.empty((len(p),3),np.float32)
for frame,m in enumerate(local):
    q.fill(0)
    for joint,v,xyz in blocks:
        q[v]+=xyz@m[joint,:3].T
    bins=np.rint(q[:,:2]/zsize).astype(np.int32)
    np.minimum.at(depth[frame],((bins[:,0]+42).clip(0,83),(bins[:,1]+4).clip(0,83)),q[:,2])
    if frame%300==0:print("frame",frame,"elapsed",round(time.monotonic()-start,2),flush=True)
back=slots["armor_back"]
np.savez(here/"back.npz",points=back.source,indices=back.model.bones[back.skin][0][back.joints],weights=back.weights,triangles=back.faces)
np.savez(here/"field.npz",depth=depth,pose=[f"{c}@{t:.4f}" for c,t in poses],names=names,local=local,world=d)
print("elapsed",time.monotonic()-start)

