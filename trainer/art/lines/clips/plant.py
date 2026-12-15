import numpy as np


def normalize(q):
    return q / np.linalg.norm(q,axis=-1,keepdims=True)


def rotate(q,p):
    xyz=q[...,:3]
    return p+2*np.cross(xyz,np.cross(xyz,p)+q[...,3:]*p)


def pin_feet(tracks,offsets,plants):
    t=np.linspace(.1,.9,9)
    weights=np.stack([(1-t)**2*(1+2*t),t*(1-t)**2,t*t*(3-2*t),t*t*(t-1)],axis=1)

    def sample(k):
        data=tracks[k]
        return np.stack([data[1:-2:3],data[2:-2:3]/30,data[4::3],data[3::3]/30],axis=1).astype(float)

    root=normalize(weights@sample('hips'))
    hips=weights@sample('translation')
    for side in ['l','r']:
        leg=[name+'_'+side for name in ['thigh','shin','foot']]
        row=np.stack([sample(k) for k in leg],axis=1)
        toe=offsets['toes_'+side]
        end=toe
        for key in leg[::-1]:
            end=offsets[key]+rotate(tracks[key][1:-2:3],end)
        origin=(tracks['translation'][1:-2:3]+rotate(tracks['hips'][1:-2:3],end))[:,None]
        fixed=np.zeros(len(row),dtype=bool)
        for first,last in plants[side]:
            fixed[first:last]=True

        def error(x):
            q=row.copy()
            q[:,:,1]+=x[:,:6:2,None]*q[:,:,0]
            q[:,:,3]+=x[:,1:6:2,None]*q[:,:,2]
            extra=.052*x[:,6:].reshape(len(row),3,2,4)
            q[:,:,1]+=extra[:,:,0]
            q[:,:,3]+=extra[:,:,1]
            pose=normalize(weights@q)
            p=toe
            for i,key in reversed(list(enumerate(leg))):
                p=offsets[key]+rotate(pose[:,i],p)
            return (hips+rotate(root,p)-origin).reshape(len(row),-1)

        x=np.zeros((len(row),30))
        eps=1e-4
        for _ in range(2):
            e=error(x)
            j=np.stack([(error(x+eps*v)-e)/eps for v in np.eye(30)],axis=2)
            jt=j.transpose(0,2,1)
            target=jt@(j@x[:,:,None]-e[:,:,None])
            y=np.linalg.solve(jt@j+np.eye(30)*1.0e-8,target)[:,:,0]
            y/=np.maximum(1,np.abs(y[:,:6]).max(axis=1,keepdims=True)/1.4)
            x=np.where((np.linalg.norm(error(y),axis=1)<np.linalg.norm(e,axis=1))[:,None],y,x)
        x[[0,-1]]=0
        x[~fixed]=0
        extra=.052*x[:,6:].reshape(len(row),3,2,4)
        for i,key in enumerate(leg):
            tracks[key][2:-2:3]+=30*(x[:,i*2,None]*row[:,i,0]+extra[:,i,0])
            tracks[key][3::3]+=30*(x[:,i*2+1,None]*row[:,i,2]+extra[:,i,1])
