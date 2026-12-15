from forge import *


def hinge(spec):
    bones={b["name"]:b for b in spec["bones"]}
    scale=V(bones["upper_arm_l"]["head"]).x/.324
    vertical=(V(bones["spine_04"]["tail"]).y-V(bones["hips"]["head"]).y)/.751
    depth=abs(spec["sockets"]["back"]["position"][2])/.235
    a=V((-.370*scale,-.34*vertical,.39*depth))
    b=V((-.412*scale,.201*vertical,.159*depth))
    up=(b-a).normalized()
    right=up.cross(Z).normalized()
    return Matrix((right,up,right.cross(up))).transposed()*.77,a.lerp(b,.664),right,up,scale


def mounts():
    for j,y in enumerate([.018,.138]):
        p=P((0,y,-.024),-Z)
        q=p.slide(V((.006,.005,-.121) if j else (.019,.002,-.136)))
        yield p,q


def case(g):
    def sleeve(u,v):
        a=tau*u
        y=lerp(-.139,.196,v)
        x=-.016+.008*sin(v*pi)
        z=-.146-.047*(1-v)**2
        radius=.059+.011*sin(v*pi)+.015*v
        n=V((sin(a),0,cos(a)))
        return P((x+radius*n.x,y,z+(.046+.009*sin(pi*v))*n.z),n)
    g.patch(sleeve,bark,16,6,0,True)
    for t,k in [(0,-1),(1,1)]:
        a=sleeve(0,t)
        b=sleeve(.5,t)
        c=P((a.p+b.p)*.5,Y*k)
        w=.06+.015*t
        g.disk(c,[(-.025,w),(-.013,w+.009),(0,w+.009),(.008,w-.004)],lambda i,j:[dark,rivet,hide][j],16,up=Z,aspect=.78)
    for t in (.119,.488,.863):
        band=window(sleeve,0,1,t-.053,t+.053,.007)
        g.patch(band,dark,14,2,.009,True)
        hem(g,band,.18,.003,edgehide,True,14)
        g.stud(band(.92,.57),.009,rivet)
    p=sleeve(0,.303)
    g.plaque(p,outline(.031,.038),.009,navy,edge=rivet)
    g.jewel(p+.011,.021,rare,1.18,cut=4)
    for p,q in mounts():
        g.disk(q,[(-.014,.026),(.001,.035),(.01,.024)],hide,10)


def harness(g,spec):
    matrix,pivot,right,up,scale=hinge(spec)
    slot=spec["sockets"]["back"]
    f=V(slot["forward"])
    v=V(slot["up"])
    orientation=Matrix((v.cross(f),v,f)).transposed()
    for p,q in mounts():
        a=V(slot["position"])+orientation@(matrix@q.p+pivot)
        n=orientation@matrix@Z
        link=P(a,n,slot["bone"])
        g.disk(link,[(-.102,.029),(-.031,.036),(-.012,.029)],dark,10)
