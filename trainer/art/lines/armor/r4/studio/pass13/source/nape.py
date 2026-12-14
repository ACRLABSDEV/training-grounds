from forge import *

def nape(g,bones):
    chain=[f"braid_0{i}" for i in range(1,5)]
    nodes=[V(bones[k]["head"]) for k in chain]+[V(bones[chain[-1]]["tail"])]
    size=(nodes[0].y-nodes[-1].y)/.631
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
    def comb(u,v):
        a=(u-.5)*2
        side=abs(a)
        head=V(bones["head"]["tail"])
        x,y,z=section(v)
        factor=1-.24*side**1.4
        root=V((0,.08+.06*sin(pi*v),.364-.437*v))
        crest=V((0,y*1.38,z*1.12))
        p=root.lerp(crest,factor)+X*(1.19*x*a)
        return P(head+(p-V((0,0,.206)))*size,(a,.25+.8*sin(v*pi),.71-v*1.4),"head")
    def section(v):
        rows=[(0,.031,.089,.378),(.12,.045,.163,.321),(.27,.064,.227,.229),(.47,.082,.249,.111),(.64,.084,.244,.025),(.83,.07,.208,-.072),(.95,.041,.158,-.117),(1,.014,.119,-.144)]
        return [ramp_size(v,[(p[0],p[i]) for p in rows]) for i in (1,2,3)]
    def bridge(a,u,v):
        q=comb(a,u)
        p=hood(a*.65+.175,1-u*.83)
        p.p.z=lerp(.367,-.034,u)
        p.p.y=V(bones["head"]["tail"]).y+size*(.072+.052*sin(1.41*pi*u))
        p.p.x=(a-.5)*.114*size
        return P(q.p.lerp(p.p,v),((a-.5)*2,.11,.23-.4*u),"head")
    g.patch(comb,lambda i,j:("brass","c79969") if i in (0,1,6,7) else rimsteel,8,18,.023)
    for s in [0,1]:
        side=lambda u,v:bridge(s,u,v)
        g.patch(side,navy,18,5,.014)
        g.pipe([side(u,.08)+.003 for u in series(21)],.012,("brass","e6b67a"),6)
        for i in range(4):
            t=.204+.174*i
            g.pipe([side(t-.081*v,v) for v in (0,.42,.86)],.006,rivet,5)
    g.pipe([comb(.5,v)+.003 for v in series(14,.117,.941)],[.006+.009*sin(t*pi) for t in series(14)],iron,6)

def ramp_size(t,row):
    for (a,x),(b,y) in zip(row,row[1:]):
        if t<=b:return lerp(x,y,clamp((t-a)/(b-a)))
    return row[-1][1]

