import sys,json,math
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from ribbons import transforms,dome,anchors,ends
import numpy as np
def segment_gap(p,q,r,s):
    a=q-p
    b=s-r
    c=p-r
    aa,bb,ab,ac,bc=[np.sum(x*y,-1,keepdims=True) for x,y in [(a,a),(b,b),(a,b),(a,c),(b,c)]]
    det=aa*bb-ab*ab
    t=np.clip((ab*bc-bb*ac)/np.maximum(det,1e-16),0.,1.)
    u=np.clip((ab*t+bc)/np.maximum(bb,1e-16),0.,1.)
    t=np.clip((ab*u-ac)/np.maximum(aa,1e-16),0.,1.)
    return np.linalg.norm(c+t*a-u*b,axis=-1)
def test():
    info=json.load(open(root/'ribbons-all-60.json'))
    targets=info['targets']
    hold=[dome(u,v,d) for k,u,v,d in targets]
    t=np.array([0,.5,1.])[:,None]
    side=1.-t
    point=np.array([p for p,w in hold])[:,None,:]*side+np.array([[-ends[k,0],1.815+ends[k,1],-.235-ends[k,2]] for k,u,v,d in targets])[:,None,:]*t
    weights=np.array([w for p,w in hold])[:,None,:]*side+[0.,1.,0.]*t
    source=np.concatenate([point,np.ones_like(point[:,:,:1])],axis=-1)
    labels=[]
    rig=[]
    for i,(tag,back,mat) in enumerate(transforms('all',60)):
        labels.append(tag)
        rig.append(np.array([mat[r] for r in ('pauldron_l','spine_04','upper_arm_l')]))
    sites=np.einsum('sca,nadf,scf->nscd',weights,np.array(rig),source)
    lower=[j for j,row in enumerate(targets) if row[0]==0]
    upper=[j for j,row in enumerate(targets) if row[0]==1]
    records={}
    for i in lower:
        for j in upper:
            d=np.minimum.reduce([segment_gap(sites[:,i,a],sites[:,i,a+1],sites[:,j,b],sites[:,j,b+1]) for a in [0,1] for b in [0,1]])
            records[f'{i}_{j}']=dict(min_mm=round(float(d.min()*1000),2),label=labels[d.argmin()])
            print(i,j,targets[i],targets[j],records[f'{i}_{j}'])
    (root/'strap-clearance.json').write_text(json.dumps(dict(samples=len(rig),targets=targets,separations=records),indent=1))
if __name__=='__main__':test()
