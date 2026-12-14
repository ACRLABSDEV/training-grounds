from forge import *

def nape(g,bones):
    chain=[f"braid_0{i}" for i in range(1,5)]
    nodes=[V(bones[k]["head"]) for k in chain]+[V(bones[chain[-1]]["tail"])]
    size=(nodes[0].y-nodes[-1].y)/.631
    nodes.append(nodes[-1]+V((.009,-.118,-.003))*size)
    def weights(y):
        for i,key in enumerate(chain):
            t=clamp((nodes[i].y-y)/(nodes[i].y-nodes[i+1].y))
            if t>=1:continue
            left=chain[i-1] if i else "head"
            right=chain[min(i+1,3)]
            if t<.36:return blend(left,key,.5+.5*t/.36)
            return blend(key,right,max(0,.5*(t-.64)/.36))
        return chain[-1]
    def path(t):
        x=clamp(t)*5
        i=min(4,int(x))
        u=x-i
        b,c=nodes[i:i+2]
        v=(c-nodes[i-1])/2 if i else c-b
        w=(nodes[i+2]-b)/2 if i<4 else c-b
        return b+(v+(3*(c-b)-2*v-w+(2*(b-c)+v+w)*u)*u)*u
    def guard(u,v):
        t=lerp(.115,.986,v)-.038*(u*2-1)**2*(2*v-1)
        p=path(t)
        axis=(path(t+.005)-path(t-.005)).normalized()
        out=X.cross(axis).normalized()
        theta=(u-.5)*4.89
        radius=ramp_size(t,[(.07,.106),(.196,.102),(.313,.093),(.504,.081),(.707,.072),(.803,.071),(.986,.094)])*size
        n=out*cos(theta)+X*sin(theta)
        q=p+(X*sin(theta)+out*.906*cos(theta))*radius
        if v>.83:q+=V((.011,.021*abs(u-.5),-.002))*clamp((v-.83)/.17)
        return P(q,n,weights(q.y))
    heavy=("leather","243133")
    welt=("leather","313b3a")
    g.patch(guard,heavy,18,24,.006)
    for u in (0,1):
        g.pipe([guard(u,t) for t in series(23)],.005,welt,5)
    for i in range(6):
        def scale(u,v):
            a=2*u-1
            return guard(u,.082+i*.135+v*.15+.053*(1-abs(a)))+(.004+.009*v)
        g.patch(scale,navy if i<2 else heavy,15,3,.007)
        hem(g,scale,1,.004,rimsteel if i==0 else welt,N=18)
    for t in (0,.986):
        hem(g,guard,t,.006,iron if t else brass,N=18)
    g.seam([guard(u,.969)+.002 for u in series(20)],("leather","756256"),.0016)

def ramp_size(t,row):
    for (a,x),(b,y) in zip(row,row[1:]):
        if t<=b:return lerp(x,y,clamp((t-a)/(b-a)))
    return row[-1][1]

