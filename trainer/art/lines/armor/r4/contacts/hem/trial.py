import solve as s, numpy as np, sys,time
from fit import hem_fit
def trial(desc=(.46,.14,.05),vals=(.215,.099,.043),bias=1,ex=1):
    f,l,a=desc
    pts=s.p.copy()
    x,y,z=pts.T
    span=1.245-.4225
    h=np.clip((1.245-y)/span,0,1)
    t=(1-bias)*h+bias*s.smooth(h)
    e=np.minimum(1,(x/(.324*1.22))**2)
    z+=span*((vals[0]-vals[1]*e)*s.smooth(h)+vals[2]*h*(1-h))
    w={"hips":1-(f+l+a)*t,"foot_r":f*t,"foot_l":l*t,"tabard_01":a*t}
    return pts,w
def report(desc=(.46,.14,.05),vals=(.215,.099,.043),bias=1,full=False):
    pts,w=trial(desc,vals,bias)
    sel=np.where(pts[:,1]<1.245)[0] if full else s.filterpoints(.03,.03)
    frames=np.arange(len(s.labels)) if full else s.crit
    q=s.deformed(pts[sel],frames,{k:v[sel] for k,v in w.items()})
    g=s.gap(q,frames)
    f,v=np.unravel_index(g.argmin(),g.shape)
    bad=(g.min(axis=1)<0).sum()
    print(desc,vals,bias,round(g.min()*1000),bad,s.labels[frames[f]],np.round(pts[sel[v]]*1000).astype(int),np.round(q[f,v]*1000).astype(int))
    return q,pts,sel
if __name__=="__main__":
    for bias in [.0,.5,1]:
        for d in [(.46,.14,.05),(.45,.12,.08),(.48,.12,.05),(.45,.18,.04),(.50,.12,.05)]:
            for v in [(.215,.099,.043),(.223,.127,.064),(.20,.12,.04),(.18,.114,.04)]:
                report(d,v,bias)

