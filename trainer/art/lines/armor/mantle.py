from forge import *

pelt=("cloth","e1d5c2")
underfur=("cloth","493331")
topcoat=("cloth","76503b")
hackle=("cloth","a9855d")
binding=("leather","5e3123")

def smooth(t):
    s=clamp(t)
    return s*s*(3-2*s)

def cloak(g,spec,torso):
    bones={b["name"]:b for b in spec["bones"]}
    def joint(name,field="head"):return V(bones[name][field])
    hip=joint("hips").y
    waist=joint("spine_01").y
    shoulder=joint("upper_arm_l")
    top=joint("spine_04","tail").y
    knee=joint("shin_l").y
    mid=(knee+joint("foot_l").y)*.5
    scale=(top-mid)/1.55
    half=shoulder.x
    hemline=hip-.268*scale
    depth=abs(spec["sockets"]["back"]["position"][2])
    levels=[(hip,"hips"),(waist,"spine_01")]+[(joint("spine_0"+str(j)).y,"spine_0"+str(j)) for j in [2,3,4]]
    levels.append((top,"spine_04"))
    if torso:
        from mathutils.bvhtree import BVHTree
        from mathutils.geometry import barycentric_transform
        mesh=torso.data
        mesh.calc_loop_triangles()
        vs=[V((v.co.x,v.co.z,-v.co.y)) for v in mesh.vertices]
        fs=[tuple(f.vertices) for f in mesh.loop_triangles]
        wt=[{torso.vertex_groups[c.group].name:c.weight for c in v.groups} for v in mesh.vertices]
        tree=BVHTree.FromPolygons(vs,fs,all_triangles=True)
        def sample(x,y):
            p,n,index,dist=tree.ray_cast(V((x,y,-1)),Z,2)
            if p is None or p.z>-.017:return None
            ids=fs[index]
            q=barycentric_transform(p,*(vs[i] for i in ids),X,Y,Z)
            w={}
            for i,f in zip(ids,q):
                for k,t in wt[i].items():w[k]=w.get(k,0)+t*max(0,f)
            return P(p,-Z,w)
    
    else:
        def sample(x,y):return None
    drape_profile=[
        (hemline-.09*scale,depth*3.08,1.237),
        (hemline+.08*scale,depth*2.62,1.143),
        (hip,depth*2.11,.89),
        (waist,depth*1.802,.746),
        (waist+.103*scale,depth*1.55,.807),
        (waist+.178*scale,depth*1.244,.875),
        (shoulder.y,depth*.958,.936),
        (top,depth*.637,.642)]
    def furrow(u,v):
        return u*1.97+.101*sin(4*u+4*v)-.226*v+.047*cos(7*u+4.5*v)
    def drape(w,a,v):
        if v<=.29:return w
        carrier=blend(w,"hips",smooth((v-.32)/.228))
        arc=v+.044*sin(4*a+1.35)*smooth((v-.29)/.41)
        swing=(.863+.036*a-.056*max(0,-a)**2)*smooth((arc-.296)/.664)
        middle=smooth((arc-.411)/.31)
        hem=smooth((arc-.57)/.356)
        chain=blend("tabard_01","tabard_02",middle)
        return blend(carrier,blend(chain,"tabard_03",hem),swing)
    def panel(u,v):
        a=2*u-1
        b=abs(a)
        root=top-.166+.077*smooth((b-.18)/.8)-.006*cos(4*pi*u)
        bottom=hemline+scale*(.05*b**1.52+.053*a+.016*cos(3*pi*u+.42)+.004*sin(11*pi*u))
        y=lerp(root,bottom,v)+.032*scale*v*(1-v)*sin(a*pi)
        z,r=profile(drape_profile,y)
        edge=.005*sin(3*pi*v+1.7*a)+.003*cos(6*pi*v)
        loose=smooth((top-y-.33*scale)/(.27*scale))
        x=half*r*a+scale*(edge*b**6+.027*sin(v*4.8+.51)*v-.036*v**3)*loose
        spread=smooth((v-.16)/.61)
        fold=furrow(u,v)
        wave=cos(tau*fold)+.17*sin(tau*fold*2+.34)+.26*cos(3*tau*u+.5*v)
        folds=(.006+.031*spread)*wave*(1-.55*b**3)
        curl=(.006+.014*spread)*b**2+.015*b**6*sin(7.8*v+2*a)*spread
        z=-(z+scale*(folds-curl+.013*sin(9*u+3*v)*spread))
        n=V((a*.32+.55*sin(tau*fold)*(.32+spread),.1-.4*v,-1))
        w=ramp(y,levels)
        w=blend(w,"spine_04",smooth((y-waist)/(.41*scale))*.39)
        trailing=smooth((v-.672)/.328)
        x+=scale*(.053*max(0,-a)**2+.026*a+.031)*trailing
        y+=scale*(.049*v**3+trailing*(.092*max(0,-a)**1.45+.018*sin(4*pi*u+.8))+.015*b**5*spread*sin(7*v-.9*a))
        z-=scale*(.036*spread+.095*trailing+.022*sin(3*pi*v+.7*a)*spread)
        free=P((x,y,z),n,drape(w,a,v))
        match=smooth((y-waist-.041*scale)/(.319*scale))
        if match<=0:return free
        x=half*a*(.923-.083*sin(pi*v)**2)
        p=sample(x,y)
        if not p:
            for j in range(1,9):
                p=sample(x*(1-.08*j),y)
                if p:break
        if not p:p=P((x,y,-.153*scale),-Z,"spine_04")
        p.w=blend(p.w,"spine_04",.52*smooth((b-.378)/.556))
        p=p+scale*(.021+.002*wave+.011*smooth((abs(x)-.133*scale)/(.09*scale)))
        return free.mix(p,match)
    start=len(g.xyz)
    def nap(u):
        return .42*sin(13*pi*u+.1)+.32*cos(27*pi*u+.63)+.26*cos(9*pi*u+1.67)
    def hide(u,v):
        p=panel(u,v)
        a=2*u-1
        flare=smooth((v-.248)/.694)
        fall=max(0,(v-.31)/.69)
        length=hemline-mid-.179*scale
        p.p.x+=scale*flare*(.036*a+.019*a*fall+.016*sin(6.7*v+1.1*a)+.052*fall)
        p.p.y-=fall**1.27*(length-scale*(.113*a*a+.021*sin(4*pi*u+.42)))
        curve=.078*smooth((v-.718)/.282)*(1-.44*a*a)
        p.p.z+=scale*flare*(.034+.098*fall-.026*cos(tau*furrow(u,v))+.031*a*a-curve)
        if v>.66:
            corner=smooth((v-.66)/.34)*max(0,1-u/.212)**2
            p.p+=V((-.016,-.03,.018))*(scale*corner)
        if v>.90:
            tuft=nap(u)
            curl=smooth((v-.90)/.065)
            p.p.y-=scale*.014*tuft*curl
            p.p.z-=.003*abs(tuft)*curl
        return p
    g.patch(hide,pelt,46,38,0,shade=False)
    for i in range(start,len(g.xyz)):
        uv,_=g.uv[i]
        u,v=uv
        arc=furrow(u,v)
        ridge=cos(tau*arc)*.61+sin(tau*arc*2+.34)*.19+.2*cos(3*tau*u+.5*v)
        value=(.51+.49*smooth((v-.112)/.17))*(.84+.29*ridge*smooth((v-.08)/.43))
        g.uv[i]=(uv,value*(1-.31*abs(2*u-1)**3))
    def pile(first,offset,fall):
        for k in range(first,len(g.xyz)):
            (u,v),tint=g.uv[k]
            g.uv[k]=((offset+u,.014+v*fall),tint)
    def ruff(u,v):
        p=panel(u,.076*v)
        arch=.128-.084*smooth((sin(pi*u)-.32)/.61)
        return p.slide(Y*(arch*scale*(1-v)*sin(pi*u)**.68))+scale*(.008+.061*sin(pi*v)+.014*(1-v))
    start=len(g.xyz)
    g.patch(ruff,underfur,28,7,.026,uvscale=(.67,.26))
    def roll(u,v):
        q=ruff(u,.06+.884*v)
        return q+scale*(.002+(.008+.012*abs(2*u-1))*sin(pi*v)+.005*sin(7*pi*u+.11*v))
    g.patch(roll,topcoat,35,7,.01,uvscale=(.76,.235))
    pile(start,.12,.31)
    start=len(g.xyz)
    hem(g,roll,0,.008,underfur,N=37)
    pile(start,.4,.075)
    rng=g.rng
    for j,count in enumerate([9,10,8]):
        for i in range(count):
            u=.06+.902*(i+.52+rng.uniform(-.31,.31))/count
            base=.008+.054*j+rng.uniform(-.009,.012)
            w=rng.uniform(.069,.097)
            h=rng.uniform(.088,.147)*(1+.38*sin(u*pi))
            shift=rng.uniform(-.043,.043)-.132*(u-.5)
            r=rng.uniform(.009,.021)
            mat=rng.choice([[hackle,topcoat,hackle],[topcoat,hackle,topcoat],[underfur,topcoat,underfur]][j])
            def lock(s,t):
                side=2*s-1
                spread=w*(.47+.53*sin(t*pi))*(1-.963*t*t)
                x=u+spread*side+shift*(.35*t+.65*t*t)
                y=base+t*h+.012*side*side*(1-t)
                q=panel(clamp(x),max(.003,y))
                crown=(.003+r*(sin(2.31*t)**1.19)*(.55+.62*(1-abs(side)))+.01*t)*scale
                if j==0:crown+=.055*(1-t)
                return q+crown
            start=len(g.xyz)
            g.patch(lock,mat,2,4,.003,uvscale=(.108,.131))
            pile(start,.119+(.247*i+.196*j)%.66,.632)
    for side in [0,1]:
        sign=side*2-1
        q=roll(.093+.814*side,.743)+.012*scale
        g.disk(q,[(-.022,.038),(.009,.038),(.015,.029)],lambda i,j:bronze if not j else gold,10)
        g.stud(q+.015*scale,.017*scale,rare)
        target=joint("pauldron_l" if side else "pauldron_r","tail")
        anchor=P((.507*target.x,target.y+.009*scale,target.z-.109*scale),-Z,"clavicle_l" if side else "clavicle_r")
        g.pipe([q,q.mix(anchor,.44)+.006,anchor],[.015,.017,.016],dark,8)
        def bib(u,v):
            t=.5+sign*.413*u
            return panel(t,.245-.192*u+.058*v)+(.027*scale+.004*sin(pi*v)+.032*u**5)
        g.patch(bib,binding,15,3,.012)
        for v in [0,1]:hem(g,bib,v,.0055,brass,N=15)
        for u in [.31,.64]:g.stud(bib(u,.5)+.004,.009,brass)
    clasp=panel(.5,.264)+.041*scale
    clasp.n=V((0,.28,-1)).normalized()
    g.plaque(clasp,outline(.068,.086),.016,bronze,edge=brass)
    g.plaque(clasp+.014,outline(.051,.067),.012,navy,edge=brass)
    g.jewel(clasp+.024,.028,rare,1.37,cut=4)

def profile(rows,y):
    for a,b in zip(rows,rows[1:]):
        if y<=b[0]:
            t=clamp((y-a[0])/(b[0]-a[0]))
            return tuple(lerp(start,end,t) for start,end in zip(a[1:],b[1:]))
    return rows[-1][1:]

