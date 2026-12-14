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
        t=lerp(.102,.818,v)-.024*(u*2-1)**2*(2*v-1)
        p=path(t)
        axis=(path(t+.005)-path(t-.005)).normalized()
        out=X.cross(axis).normalized()
        theta=(u-.5)*4.89
        radius=ramp_size(t,[(.07,.106),(.196,.102),(.313,.091),(.504,.078),(.707,.065),(.803,.063),(.986,.076)])*size
        n=out*cos(theta)+X*sin(theta)
        q=p+(X*sin(theta)*.97+out*.846*cos(theta))*radius*(.972+.026*sin(v*tau*5-3*abs(theta)))
        if v>.83:q+=V((.011,.021*abs(u-.5),-.002))*clamp((v-.83)/.17)
        return P(q,n,weights(q.y))
    heavy=("leather","1c3031")
    welt=("leather","213535")
    g.patch(guard,heavy,18,24,.006)
    for u in (0,1):
        g.pipe([guard(u,t) for t in series(23)],.005,welt,5)
    for i in range(5):
        for s in [-1,1]:
            def scale(u,v):
                t=.082+.143*i+(.043 if s==1 else 0)+.082*(1-u)+.134*v
                q=guard(.5+s*(.466*u-.046),t)
                return q+(.003+.009*sin(pi*v)+.004*(1-u))
            g.patch(scale,iron if i==0 else heavy if s<0 else welt,8,3,.004)
            hem(g,scale,.963,.0025,rimsteel if i==0 else ("leather","3a4441"),N=10)
    for j in [0,1]:
        q=guard(.5,.173+.656*j)+.018
        g.plaque(q,outline(.024,.046),.008,iron,edge=pearl if not j else rimsteel)
    def hood(u,v):
        a=(u-.5)*1.64
        head=V(bones["head"]["tail"])
        base=head+V((0,-.053,.004))*size
        w=.226+.020*sin(pi*v)
        q=base+V((sin(a)*w*cos(v*1.33),.188*sin(v*1.33)-.043*abs(sin(a))**2,-.257*cos(a)*cos(v*1.17)-.055*(1-v)**2))*size
        return P(q,(sin(a),sin(v*1.33),-cos(a)),"head")
    g.patch(hood,navy,19,9,.014)
    g.patch(window(hood,0,1,0,.144,.005),brass,18,2,.009)
    hem(g,hood,.15,.006,gold,N=20)
    for i in [-1,0,1]:
        def vane(u,v):
            f=hood(.5+i*.213+.11*(u-.5),v*.84+.10)
            arc=sin(pi*v)**.86*(1-.22*abs(i))
            return f.slide(V((.031*i,.169,-.073))*arc*size)+(.023*(1-abs(2*u-1)))
        g.patch(vane,rimsteel if i else iron,5,9,.024)
        g.pipe([vane(.5,t) for t in series(10)],.008,("steel","7d8a80"),6)
    for t in (0,.986):
        hem(g,guard,t,.006,iron if t else brass,N=18)
    g.seam([guard(u,.969)+.002 for u in series(20)],("leather","756256"),.0016)

def ramp_size(t,row):
    for (a,x),(b,y) in zip(row,row[1:]):
        if t<=b:return lerp(x,y,clamp((t-a)/(b-a)))
    return row[-1][1]

