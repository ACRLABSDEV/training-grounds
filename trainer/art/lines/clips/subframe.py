import numpy as np

def samples(asset,clip,keys):
    cubic={}
    for ch in clip['channels']:
        samp=clip['samplers'][ch['sampler']]
        if samp['interpolation']=='CUBICSPLINE':
            node=asset.nodes[ch['target']['node']]['name']
            key=ch['target']['path']
            data=asset.read(samp['output'])
            cubic[(node,key)]=data.reshape(-1,3,data.shape[1]).astype(float)
    def pose(t):
        i=int(t)
        u=t-i
        if u==0:
            return asset.world({k:{p:v[i] for p,v in a.items()} for k,a in keys.items()})
        coeff=[(1-u)**2*(1+2*u),u*(1-u)**2/30,u*u*(3-2*u),u*u*(u-1)/30]
        values={}
        for k,r in keys.items():
            values[k]={}
            for p,track in r.items():
                if (k,p) in cubic:
                    val=cubic[(k,p)]
                    mix=coeff[0]*val[i,1]+coeff[1]*val[i,2]+coeff[2]*val[i+1,1]+coeff[3]*val[i+1,0]
                else:
                    a,b=track[i:i+2]
                    if np.dot(a,b)<0: b=-b
                    angle=np.arccos(min(float(np.dot(a,b)),1))
                    mix=(1-u)*a+u*b if angle<.001 else np.sin((1-u)*angle)*a+np.sin(u*angle)*b
                values[k][p]=mix if p=='translation' else mix/np.linalg.norm(mix)
        return asset.world(values)
    return pose
