from forge import *
from mantle import cloak
from diadem import helm
from pattern import Pattern
from pauldrons import spaulders

sides=[(1,"_l"),(-1,"_r")]
spines=[(1.31,"hips"),(1.475,"spine_01"),(1.61,"spine_02"),(1.768,"spine_03"),(1.965,"spine_04")]
def spine(y):return ramp(y,spines)

def envelope(rows,y):
    for a,b in zip(rows,rows[1:]):
        if y<=b[0]:
            t=clamp((y-a[0])/(b[0]-a[0]))
            return [lerp(u,v,t) for u,v in zip(a[1:],b[1:])]
    return rows[-1][1:]

def chest(u,v):
    a=u*tau
    y=1.39+.64*v
    z,r,d=envelope([(1.36,-.061,.262,.194),(1.445,-.037,.235,.174),(1.54,-.017,.236,.168),(1.64,-.007,.278,.197),(1.73,.005,.315,.231),(1.825,.014,.337,.25),(1.915,.026,.327,.228),(1.97,.035,.29,.194),(2.03,.061,.161,.15)],y)
    r+=.044*clamp((y-1.51)/.29)*clamp((2.058-y)/.125)
    n=V((sin(a),0,cos(a)))
    w=blend(spine(y),"clavicle_l" if sin(a)>0 else "clavicle_r",clamp((y-1.74)/.25)*sin(a)**2*.71)
    return P((sin(a)*r,y,z+cos(a)*d),n,w)

def tunic(g,lined):
    if not lined:g.patch(chest,dark,32,18,.006,True)
    for s,_ in sides:
        def flap(u,v):
            return chest(s*(.004+u*(.168+.009*sin(pi*v)-.067*clamp((v-.32)/.36))),.062+.063*u+v*(.883-.08*u)-.09*(1-u)**2*v)+(.015+.017*sin(pi*u)*sin(pi*v))
        g.patch(flap,bark,14,15,.009)
        for u in [0,.98]:
            g.pipe([flap(u,v) for v in series(13)],.006,hide)
            g.seam([flap(.024 if u==0 else .947,v)+.002 for v in series(32)])
        hem(g,flap,1,.008,hide,N=14)
        for j in range(3):
            def leaf(u,v):
                return flap(u*.96+.02,.038+j*.135+v*.14+.117*sin(u*pi*.70))+(.024-j*.005)
            g.patch(leaf,hide if j==1 else bark,13,3,.006)
            hem(g,leaf,0,.004,raw,N=13)
            for u in [.06,.94]:g.stud(leaf(u,.36),.007,brass)
        def yoke(u,v):
            return flap(.99-v*(.73-.16*u)-.105*u,.84+.157*u-.43*v)+.025
        g.patch(yoke,dark,4,13,.008)
        for u in (0,1):
            g.pipe([yoke(u,v) for v in series(14)],.004,raw)
            g.seam([yoke(.07+.86*u,v)+.002 for v in series(20)],hide)
        for v in [.21,.71,.92]:g.stud(yoke(.5,v),.011,brass)
        for i in range(3):
            a=flap(.45+i*.109,.74+i*.02)+.006
            b=flap(.32+i*.105,.56+i*.026)+.008
            g.pipe([a,a.mix(b,.39)+.005,b],[.008,.005,.001],raw,5)
    for i in range(6):
        a=.11+.066*i
        for s,_ in sides:
            g.pipe([chest(s*.013,a)+.045,chest(-s*.013,a+.055)+.046],.0045,raw,5)
    g.jewel(chest(0,.475)+.048,.024,epic,1.13)

    def collar(u,v):
        x=u*2-1
        return chest(.116*x,.814+.114*v+.066*x*x)+(.016+.021*v)
    g.patch(collar,bark,24,4,.009)
    hem(g,collar,1,.006,raw)
    g.seam([collar(u,.82)+.002 for u in series(36)])
    for u in [.082,.167,.835,.917]:g.stud(collar(u,.49),.007,brass)

def mark(g):
    def chain(u):
        x=(u-.5)*2
        return chest(x*.089,.67+.244*abs(x)**1.34)+(.069-.027*x*x)
    g.pipe([chain(u) for u in series(24)],.004,bronze)
    for u in series(26):g.stud(chain(u),.006,gold,6)
    p=chain(.5)
    g.plaque(p,outline(.055,.069),.012,brass,edge=gold)
    g.plaque(p+.012,outline(.043,.053),.006,navy,edge=silver)
    g.jewel(p+.018,.023,rare,1.3,cut=4)

def faceplate(g,lined):
    if not lined:g.patch(chest,dark,32,18,.006,True)
    def throat(u,v):
        a=2*u-1
        return chest(.139*a,.683+.255*v+.061*a*a-.058*v*cos(pi*a/2))+.024
    g.patch(throat,navy,24,6,.013)
    hem(g,throat,1,.007,brass)
    hem(g,throat,.932,.004,rimsteel)
    for s,k in sides:
        def brace(u,v):
            a=.059+.143*u+.017*sin(pi*v)
            return chest(s*a,.056+.585*v-.042*u)+(.018-.008*u)
        g.patch(brace,("leather","372938"),13,9,.01)
        for j in range(3):
            def band(u,v):
                return brace(.18+.796*u,.165+.252*j+.117*v+.02*sin(u*pi))+.015
            g.patch(band,dark,8,3,.008)
            hem(g,band,.072,.003,edgehide,N=9)
            g.stud(band(.822,.49),.009,bronze)
    for j in range(4):
        def lamina(u,v):
            a=2*u-1
            b=abs(a)
            width=.173+.011*j
            rise=.066+.123*j+.155*v+.084*b**.65
            return chest(width*a,rise)+(.035+.005*j+.017*(1-v)+.018*(1-b)**7)
        g.patch(lamina,navy if j in (0,2) else iron,24,4,.015,uvscale=(.56,.128))
        hem(g,lamina,0,.007,pearl if j==3 else rimsteel,N=24)
        for u in [.05,.95]:g.stud(lamina(u,.375),.011,brass)
    def arch(u,v):
        a=2*u-1
        b=abs(a)
        span=.182-.069*v
        base=.435+.196*b**.83
        top=.826+.091*b
        y=lerp(base,top,v)
        return chest(a*span,y)+(.037+.034*(1-v)+.022*sin(pi*v)+.014*(1-b)**7)
    g.patch(arch,iron,32,9,.018,uvscale=(.55,.245))
    edges(g,arch,.008,rimsteel,32)
    hem(g,arch,.06,.003,brass,N=32)
    for s,k in sides:
        def flute(u,v):
            p=arch(.5+s*(.028+.453*u),.077+.869*v)
            return p+(.004+.018*sin(pi*u)**.75*sin(pi*v))
        g.patch(flute,("steel","80a3bc"),16,6,.007,uvscale=(.214,.215))
        for j in range(3):
            def feather(u,v):
                q=flute(u*.698+.065+.058*j,.059+.184*j+.188*u**1.4+.134*v*sin(pi*u))
                return q+.007
            g.patch(feather,navy,8,2,.006)
            hem(g,feather,.126,.003,rimsteel,N=9)
        g.pipe([flute(.94,t)+.003 for t in series(10)],.006,bronze)
        for v in [.093,.384,.796]:g.stud(flute(.832,v),.009,brass)
    p=arch(.5,.214)+.017
    g.plaque(p,[(0,.044),(.071,.074),(.066,.013),(0,-.076),(-.066,.013),(-.071,.074)],.013,navy,edge=pearl)
    g.plaque(p+.011,outline(.046,.052),.01,brass,edge=gold)
    g.jewel(p+.021,.023,rare,1.38,cut=4)

def beads(g):
    def strand(u):
        a=2*u-1
        return chest(.092*a,.687+.208*abs(a)**1.42)+(.127-.083*a*a)
    path=[strand(t) for t in series(18)]
    g.pipe(path,.009,dark,8)
    for i,p in enumerate(path):
        n=abs(i-9)
        r=.032-.0019*n
        if n==0:continue
        d=path[min(i+1,18)].p-path[max(i-1,0)].p
        m=brass if n%2==0 else ("steel","d6c9a1") if n in [1,5] else rare
        g.disk(P(p.p,d,p.w),[(-r*.771,r*.607),(-r*.391,r),(r*.391,r),(r*.771,r*.607)],m,9)
    a=strand(.5)
    g.disk(a,[(-.023,.027),(.004,.044),(.024,.036)],brass,8,aspect=1.12)
    g.jewel(a+.024,.023,rare,1.29)

def fitter(ob):
    if not ob:return None
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    mesh=ob.data
    mesh.calc_loop_triangles()
    vertices=[V((v.co.x,v.co.z,-v.co.y)) for v in mesh.vertices]
    faces=[tuple(f.vertices) for f in mesh.loop_triangles]
    tree=BVHTree.FromPolygons(vertices,faces,all_triangles=True)
    def sample(d,n):
        p,norm,j,dist=tree.ray_cast(d,n.normalized(),.225)
        if p is None:return None
        f=faces[j]
        w={}
        t=barycentric_transform(p,*(vertices[i] for i in f),X,Y,Z)
        for idx,m in zip(f,t):
            for group in mesh.vertices[idx].groups:
                name=ob.vertex_groups[group.group].name
                w[name]=w.get(name,0)+group.weight*max(m,0)
        return P(p,n,w)
    return sample

def yoke(g,body):
    chestcast=fitter(body.get("Reef_torso"))
    headcast=fitter(body.get("Reef_head"))
    if not chestcast or not headcast:return
    def neck(u,y):
        a=u*tau
        n=V((sin(a),0,cos(a)))
        base=V((0,y,.087+.96*(y-2.36)))
        p=chestcast(base,n) or headcast(base,n)
        if not p:p=P(base+.126*n,n,"neck")
        return p
    def band(u,v):
        y=2.271+.076*v-.023*max(cos(tau*u),0)**6
        return neck(u,y)+(.006+.009*sin(v*pi))
    g.patch(band,("leather","412833"),40,7,.008,True,uvscale=(1,.19))
    def gorget(u,v):
        a=tau*u
        t,r=[(0,.016),(.045,.036),(.103,.039),(.146,.032),(.178,.037),(.397,.044),(.624,.036),
             (.809,.021),(.844,.025),(.919,.022),(.972,.012),(1,.002)][round(v*11)]
        y=lerp(2.294,2.431,t)-(.019+.017*t)*max(cos(a),0)**4
        y+=.007*sin(2*a+.296)*t+.011*max(-cos(a),0)
        p=neck(u,y)
        for delta,strength in [(.023,.49),(.045,.18)]:
            p=p.mix(neck(u-delta,y).mix(neck(u+delta,y),.5),strength)
        return p+r
    colors=[dark,navy,navy,("leather","3f1a22"),("leather","582031"),("leather","682631"),("leather","742530"),bronze,brass,gold,dark]
    g.patch(gorget,lambda i,j:colors[j],60,11,.017,True,uvscale=(1,.126),shade=False,lining=dark)
    for s,k in sides:
        def belt(u,v):
            a=lerp(-.18,2.41,v)
            n=V((s*.16,sin(a),cos(a))).normalized()
            x=.091+.103*sin(v*2.14)+.068*(u-.5)
            origin=V((s*x,2.13+.046*v,.049))
            skin=chestcast(origin,n)
            if not skin:skin=P(origin+.175*n,n,blend("spine_04","clavicle"+k,.61))
            return skin+(.011+.005*sin(pi*u)+.017*(1-v)**8)
        g.patch(belt,bark,6,16,.012)
        for u in (0,1):
            g.pipe([belt(u,t) for t in series(17)],.005,edgehide,6)
            g.seam([belt(.136+.728*u,t)+.002 for t in series(24)],("leather","937558"))
        for j in range(2):
            a=window(belt,.05,.95,.172+.108*j,.228+.108*j,.009)
            g.patch(a,iron,6,2,.009)
            g.stud(a(.5,.5),.008,bronze)

def belt(u,v):
    a=u*tau
    n=V((sin(a),0,cos(a)))
    return P(((.294-v*.059)*n.x,1.297+v*.141-.018*max(n.z,0)**8,-.064+.026*v+(.224-v*.044)*n.z),n,blend("hips","spine_01",.05+.73*v))

def waist(g):
    g.patch(belt,dark,44,5,.042,True)
    for v in (.035,.965):hem(g,belt,v,.008,edgehide,True,40)
    for i in range(12):
        f=window(belt,(i-.45)/12,(i+.45)/12,.11,.89,.015)
        g.patch(f,navy if i%2 else bronze,4,3,.012)
        for v in [0,1]:hem(g,f,v,.006,brass,N=4)
        for u in [.14,.86]:g.stud(f(u,.52),.009,rivet)
    p=belt(0,.53)+.044
    g.plaque(p,[(-.121,.046),(-.065,.054),(0,.094),(.065,.054),(.121,.046),(.105,-.033),(0,-.119),(-.105,-.033)],.019,brass,edge=gold)
    g.plaque(p+.02,outline(.087,.082),.014,navy,edge=pearl)
    g.jewel(p+.035,.042,epic,1.1,cut=4)
    def fall(u,v):
        x=u*2-1
        y=1.334-.406*v+.082*abs(x)*v**3+.009*sin(16*u)*v**3
        z=.188+.222*v+.012*sin(u*5*pi+.65*v)*(.3+v)+.012*cos(pi*x*.5)
        link=blend("tabard_01","tabard_02",.5-.5*cos(pi*clamp((v-.162)/.501)))
        link=blend(link,"tabard_03",.5-.5*cos(pi*clamp((v-.533)/.461)))
        anchor=belt(x*.052,.45).w
        w=blend(anchor,link,.5-.5*cos(pi*clamp(v/.349)))
        return P((x*(.113-.061*v)+.027*v*v,y,z),Z,w)
    g.patch(fall,lambda i,j:silk if i in (1,22) or j==19 else wine if i in (0,2,21,23) or j>19 else red,24,22,.005)
    for u in (0,1):
        g.pipe([fall(u,t) for t in series(20)],.004,silk,6)
        g.seam([fall(.122+.756*u,v)+.002 for v in series(22,.06,.84)],silk)
    for j in (0,1,2):
        def vmark(u,v):
            x=u*2-1
            return fall(.5+.292*x,.33+.135*j+.061*v+.10*(1-abs(x)))+.006
        g.patch(vmark,silk,14,2,.002)

def charms(g,card,item):
    a=.173 if card else -.182
    p=belt(a,.415)+.057
    for s in (-1,1):
        q=belt(a+s*.021,.71)+.039
        g.pipe([q,q.slide(-Y*.045)+.006,p.slide(-Y*.028)+.008],[.014,.011,.009],hide,6)
        g.stud(q,.009)
    b=p.slide(-.076*Y)+.016
    b.w=blend(b.w,"thigh_l" if card else "thigh_r",.23)
    b.w=blend(b.w,"tabard_01",.08)
    if item==20130:
        g.disk(P(b.p,Y,b.w),[(-.083,.009),(-.051,.049),(.004,.063),(.031,.029)],lambda i,j:[rimsteel,("steel","72beda"),pearl,rare][(i+j)%4],8,b.n,False,aspect=.65)
        g.disk(P(b.p,Y,b.w),[(.026,.033),(.033,.036),(.052,.021),(.064,.028),(.074,.028)],lambda i,j:[gold,bronze,timber,brass][j],8,b.n)
        g.disk(P(b.p,Y,b.w),[(-.017,.061),(-.008,.065),(.009,.065)],brass,8,b.n,False,aspect=.69)
        g.jewel(b+.041,.018,rare,1.04,cut=4)
    elif item==274444:
        g.plaque(b,[(0,.082),(.069,.026),(.061,-.019),(0,-.087),(-.061,-.019),(-.069,.026)],.018,brass,edge=gold)
        g.plaque(b+.017,outline(.058,.074),.009,("cloth","831937"))
        for s in [-1,1]:
            shape=[(s*x,y) for x,y in [(.006,-.042),(.044,.013),(.034,.041),(.026,.012),(.008,.003)]]
            g.plaque(b+.025,shape,.005,gold)
        g.jewel(b+.028,.013,ruby,1.69,cut=4)
    elif card:
        rect=[(-.056,.081),(.056,.081),(.056,-.081),(-.056,-.081)]
        g.plaque(b,rect,.013,brass,edge=gold)
        g.plaque(b+.013,[(.87*x,.9*y) for x,y in rect],.006,navy)
        h,k,n=basis(b.n)
        path=[]
        for t in series(30):
            r=.041-.029*t
            path.append((b+.021).slide(r*(sin(4*pi*t)*h+cos(4*pi*t)*k)))
        g.pipe(path,.0036,gold,5)
        g.jewel(b+.023,.011,epic,1.19)
    else:
        g.disk(b,[(-.017,.037),(.013,.062),(.029,.059),(.042,.043)],iron,9,aspect=1.27)
        g.jewel(b+.042,.035,rare,1.24)
        for i in [-1,0,1]:
            c=b.slide(.032*i*basis(b.n)[0]-.052*Y)
            g.pipe([c,c.slide(-Y*.04),c.slide(-Y*(.092-.023*abs(i)))+.017],[.014,.011,.001],gold,6)

def bracers(g,sample,frame):
    for s,k in sides:
        def arm(u,v):
            a=u*tau
            n=V((s*.914*cos(a),.402*cos(a)+.28*sin(a),sin(a)))
            r,d=envelope([(0,.09,.103),(.33,.116,.13),(.74,.133,.14),(1,.141,.145)],v)
            b=frame.starts["hand"+k].lerp(frame.starts["forearm"+k],.176+.422*v)
            skin=sample(b,n) if sample else None
            if skin:return skin+.012
            w=blend("forearm"+k,"forearm_twist"+k,.82*(1-v))
            return P(b+V((n.x*r,.402*r*cos(a)+.28*d*sin(a),n.z*d)),n,w)
        g.patch(arm,dark,24,8,.023,True)
        for v in (.152,.829):strap(g,arm,v,.043,hide,.012,.34,brass)
        for j in range(2):
            def plate(u,v):
                x=2*u-1
                t=.059+.425*j+.428*v+.13*(1-abs(x))**2
                return arm(x*.318,t)+(.033-.012*j+.014*(1-abs(x)))
            g.patch(plate,iron if j else navy,18,5,.028,uvscale=(.344,.111))
            edges(g,plate,.009,brass if j else iron)
            for u in [.08,.92]:
                g.stud(plate(u,.32),.01)
            g.pipe([plate(.5,v) for v in series(5)],.009,iron)
        g.jewel(plate(.5,.52)+.006,.023,rare,1.32,cut=4)

def fists(g,spec):
    for s,k in sides:
        hand="hand"+k
        def glove(u,v):
            a=(u-.5)*3.55
            b=V(spec[hand]["head"])+V((s*(-.001+.069*v),.005-.184*v,-.001+.058*v))
            n=V((.95*s*cos(a),.31*cos(a)+.28*sin(a),sin(a)))
            return P(b+V((n.x*.082,.027*cos(a)+.031*sin(a),n.z*(.087+.043*v))),n,blend("forearm_twist"+k,hand,clamp(.53+v*2.76)))
        g.patch(glove,dark,16,7,.015)
        def binding(u,v):
            a=tau*u
            n=V((s*.93*cos(a),.34*cos(a)+.29*sin(a),sin(a)))
            center=V(spec[hand]["head"])+V((s*(.029*v-.012),.041-.084*v,-.011+.027*v))
            return P(center+n*(.091+.007*sin(pi*v)),n,blend("forearm_twist"+k,hand,.28+.61*v))
        g.patch(binding,bark,22,4,.023,True)
        for v in [.07,.93]:hem(g,binding,v,.006,edgehide,True,22)
        for j in range(3):
            def plate(u,v):
                return glove(u,.02+j*.291+v*.367+.075*sin(u*pi))+(.033-.008*j)
            g.patch(plate,iron if j!=1 else navy,16,4,.009)
            hem(g,plate,1,.008,brass if j==2 else iron,N=16)
            for u in [.08,.92]:g.stud(plate(u,.58),.008)
        g.jewel(glove(.5,.523)+.035,.022,epic,1.36,cut=4)
        for digit in ["index","middle","ring","thumb"]:
            for j in [1,2]:
                if j==1 and digit in ("thumb","ring"):continue
                name=digit+"_0"+str(j)+k
                a,b=[V(spec[name][key]) for key in ["head","tail"]]
                d=(b-a).normalized()
                h=(X*s if digit!="thumb" else Z)
                side=d.cross(h).normalized()
                out=side.cross(d)
                def scale(u,v):
                    angle=(u-.5)*2.89
                    n=out*cos(angle)+side*sin(angle)
                    t=.16+.78*v
                    return P(a.lerp(b,t)+n*(.047-.003*j+.005*sin(pi*v)),n,blend(hand if j==1 else digit+"_01"+k,name,clamp(.66+v)))
                g.patch(scale,rimsteel if j==1 else iron,7,3,.006)
                hem(g,scale,0,.0036,rimsteel,N=7)
                if j==1:g.stud(scale(.5,.5),.007,rivet)

def band(g,spec,i):
    s,k=sides[i-1]
    name="ring_01"+k
    a,b=[V(spec[name][key]) for key in ["head","tail"]]
    d=(b-a).normalized()
    p=P(a.lerp(b,.65),d,name)
    h,u,_=basis(d)
    def loop(t,v):
        n=h*sin(t*tau)+u*cos(t*tau)
        return P(p.p+n*.049+d*(v-.5)*.019,n,blend("hand"+k,name,.93))
    g.patch(loop,brass if i==2 else pearl,16,2,.005,True)
    for j in [0,1]:hem(g,loop,j,.002,gold,True,16)
    g.jewel(P(p.p-.05*Z,-Z,name),.014,epic if i==2 else rare,1.1)


def leg(s,k):
    def sample(u,y):
        x,z,r,d=envelope([
            (.17,.301,-.064,.095,.128),(.225,.299,-.065,.093,.105),(.297,.29,-.058,.104,.115),(.397,.28,-.034,.128,.139),
            (.496,.269,.006,.148,.155),(.572,.259,.049,.139,.146),(.663,.246,.107,.122,.135),
            (.70,.24,.115,.124,.143),(.772,.23,.098,.137,.151),(.886,.207,.052,.157,.171),
            (.99,.188,.017,.18,.193),(1.092,.164,-.04,.176,.198),(1.2,.143,-.066,.168,.212)],y)
        a=u*tau
        w=ramp(y,[(.12,"foot"+k),(.22,"shin_twist"+k),(.5,"shin"+k),(.62,"shin"+k),(.695,blend("shin"+k,"thigh_twist"+k,.48)),(.778,blend("thigh"+k,"thigh_twist"+k,.64)),(1.026,"thigh"+k),(1.31,"hips")])
        n=V((s*sin(a),0,cos(a)))
        return P((s*x+r*n.x,y,z+d*n.z),n,w)
    return sample

def tassets(g,lined):
    if not lined:g.patch(lambda u,v:P((.315*sin(u*tau),1.165+.194*v,-.059+.211*cos(u*tau)),(sin(u*tau),0,cos(u*tau)),"hips"),coal,24,6,.006,True)
    for s,k in sides:
        surface=leg(s,k)
        if not lined:
            g.patch(lambda u,v:surface(u,.66+.55*v)+(-.009),coal,24,14,.003,True)
        for y in [.843,1.037]:strap(g,surface,y,.052,bark,.006,.39,brass)
        for j in [0,1,2]:
            def lame(u,v):
                a=2*u-1
                return surface(.161+a*.262,.819+.103*j+.125*v+.047*(a*a)-.026*cos(3*a)) + (.019+j*.011+.012*(1-abs(a))-.019*a**4)
            g.patch(lame,iron if j!=1 else navy,18,5,.023,uvscale=(.421,.15))
            hem(g,lame,0,.008,brass if j==0 else iron,N=18)
            for u in [.08,.92]:g.stud(lame(u,.24),.011)
        def cushion(u,v):
            n=surface(u,.576+.243*v+.018*sin(tau*u))
            return n+(.004+.014*sin(pi*v)+.004*sin(v*pi*5))
        g.patch(cushion,("leather","422a24"),24,8,.014,True,uvscale=(1,.253))
        def knee(u,v):
            t=u*2-1
            return surface(t*.21,.61+.197*v+.048*abs(t)*(1-2*v))+(.053-.025*t*t+.031*(1-abs(t))*sin(pi*v))
        g.patch(knee,iron,20,7,.014,uvscale=(.31,.216))
        edges(g,knee,.008,rimsteel,20)
        for u in [.07,.93]:g.stud(knee(u,.5),.015,rivet)
        g.jewel(knee(.5,.54),.032,rare,1.56,cut=4)
        if s==-1:
            for z in range(3):
                g.pipe([knee(.22+.053*z,.71)+.002,knee(.27+.053*z,.52)+.002,knee(.33+.053*z,.28)+.002],[.003,.005,.001],silver,5)
 
def greaves(g,lined):
    for s,k in sides:
        surface=leg(s,k)
        if not lined:g.patch(lambda u,v:surface(u,.175+.475*v)+(-.007),dark,24,14,.006,True)
        for y in [.259,.485]:strap(g,surface,y,.047,hide,.008,.42,brass)
        def gaiter(u,v):
            return surface(u,.492+.093*v)+(.009+.008*sin(pi*v))
        g.patch(gaiter,lambda i,j:edgehide if j==3 else bark,24,4,.024,True)
        borders=[0,.035,.127,.164,.201,.38,.57,.799,.836,.873,.965,1]
        slopes=[0,.011,.01,-.004,0,.005,.005,0,-.004,.011,.013,0]
        skirt=[bronze,brass,bronze,navy,iron,iron,iron,navy,bronze,brass,gold]
        def calf(u,v):
            t=2*u-1
            j=round(v*11)
            b=borders[j]
            y=.283+.277*b+(.057-.029*b)*(1-abs(t))*(2*b-1)
            ridge=(1-abs(t))**2
            crest=max(0,1-abs(t)/(.36+.48*b))*sin(pi*b)
            lip=.014 if abs(t)>.86 else -.002 if abs(t)>.79 else 0
            return surface(.5+t*(.178+.028*b),y)+(.043+.004*b+.016*ridge+.024*crest+slopes[j]+lip)
        def bluing(i,j):
            if j<4 or j>=7:return skirt[j]
            if i in (0,19):return rimsteel
            if i in (1,18):return navy
            return ("steel","1a2c52")
        start=len(g.xyz)
        g.patch(calf,bluing,20,11,.024,uvscale=(.49,.424))
        for i in range(start,len(g.xyz),2):
            uv,light=g.uv[i]
            u,v=uv[0]/.49,uv[1]/.424
            width=.31+.28*v
            edge=abs(2*u-1)
            ridge=clamp((width-edge)/.21)
            luster=clamp((.55-abs(v-.5))*5)
            value=lerp(.94,.41+.73*ridge,luster)
            g.uv[i]=uv,light*value
        def shin(u,v):
            t=2*u-1
            return surface(.344*t,.179+.381*v+.033*(1-abs(t))*(2*v-1))+(.024+.03*(1-abs(t))**3)
        g.patch(shin,lambda i,j:iron if i in (0,23) or j in (0,9) else navy,24,10,.025,uvscale=(.417,.363))
        for j in range(3):
            def wing(u,v):
                t=u*2-1
                return shin(.5+t*(.36-.044*j),.097+.228*j+.135*abs(t)+v*.237)+(.01+j*.011)
            g.patch(wing,lambda i,k:rimsteel if k==0 else iron if j!=2 else ("steel","7698bc"),16,4,.015,uvscale=(.352,.122))
            for u in [.07,.93]:g.stud(wing(u,.45),.011)
        g.pipe([shin(.5,v)+(.018+.037*v) for v in series(13,.03,.977)],.013,rimsteel)
        g.jewel(shin(.5,.755)+.057,.027,epic,1.52,cut=4)
        def heel(u,v):
            a=.224+u*.552
            n=V((s*sin(a*tau),0,cos(a*tau)))
            b=V((s*.307,.025+.179*v,-.042))
            return P(b+V((n.x*(.121-.016*v),0,n.z*(.162-.028*v))),n,blend("foot"+k,"shin_twist"+k,.48*v**3))
        g.patch(heel,hide,12,6,.01)
        patch=window(heel,.076,.924,.20,.799,.015)
        g.patch(patch,lambda i,j:[iron,navy,navy,brass][j],16,4,.02)
        for u in [.1,.9]:g.stud(patch(u,.52),.011)
        def shoe(u,v):
            a=(u-.5)*3.65
            n=V((s*sin(a),cos(a),.34*cos(a)))
            b=V((s*(.297+.065*v),.096-.039*v,-.058+.275*v))
            w=blend("foot"+k,"toes"+k,clamp((v-.67)*2.26))
            return P(b+V((n.x*(.108+.042*v),n.y*(.14-.059*v),n.z*.118)),n,w)
        g.patch(shoe,bark,14,7,.008)
        for j in range(3):
            f=window(shoe,.05,.95,.059+j*.296,.4+j*.296,.036-j*.011)
            g.patch(f,iron,16,4,.01,uvscale=(.286,.129))
            hem(g,f,1,.006,rimsteel,N=16)
            for u in (.056,.944):g.stud(f(u,.52),.01)
        def sole(u,v):
            a=u*tau
            n=V((s*sin(a),0,cos(a)))
            return P((s*.32+.126*n.x+s*.038*n.z,.003+v*.047,.018+.192*n.z),n,blend("foot"+k,"toes"+k,clamp((n.z-.65)*1.3)))
        g.patch(sole,dark,24,2,.009,True)
        hem(g,sole,.78,.007,edgehide,True)
        for i in (1,2,3):
            joint=f"toe_0{i}"+k
            slide=V(specbones["foot"+k]["head"])-V((s*.304,.148,-.071))
            a,b=[V(specbones[joint][key])-slide for key in ["head","tail"]]
            def toe(u,v):
                angle=(u-.5)*3.76
                n=V((s*sin(angle),cos(angle),.53*v))
                return P(a.lerp(b,v*.894+.12)+n*(.053-.022*v**7),n,blend("toes"+k,joint,clamp(.16+v)))
            g.patch(toe,iron,9,6,.008)
            hem(g,toe,.47,.004,rimsteel,N=9)

hides={"chest":["torso"],"legs":["hips","thighs"],"feet":["shins","feet"],"hands":["hands"]}

def make(spec,lining,body,profile):
    global specbones
    specbones={b["name"]:b for b in spec["bones"]}
    armor={}
    frame=Pattern(spec)
    ids={k:s["id"] for k,s in profile.items()}
    for slot,design in {
        "head":lambda g:helm(g,frame,ids["head"]),"neck":beads if ids["neck"]==22150 else mark,"shoulder":lambda g:spaulders(g,fitter(body.get("Reef_upperArms")),specbones,spec),"back":lambda g:cloak(g,spec,body.get("Reef_torso")),
        "chest":lambda g:(faceplate if ids["chest"]==272479 else tunic)(g,bool(lining)),"wrist":lambda g:bracers(g,fitter(body.get("Reef_forearms")),frame),
        "hands":lambda g:fists(g,specbones),"waist":waist,
        "legs":lambda g:tassets(g,bool(lining)),"feet":lambda g:greaves(g,bool(lining)),
        "finger1":lambda g:band(g,specbones,1),"finger2":lambda g:band(g,specbones,2),
        "trinket1":lambda g:charms(g,False,ids["trinket1"]),"trinket2":lambda g:charms(g,True,ids["trinket2"])
    }.items():
        g=Mesh("armor_"+slot)
        for region in hides.get(slot,[]):
            for ob in lining.get(region,[]):
                if ob.name in ("Reef_Claws","Reef_Nails"):continue
                offset=len(g.xyz)
                chart=ob.data.uv_layers.active
                uv={loop.vertex_index:tuple(chart.data[loop.index].uv) for loop in ob.data.loops} if chart else {}
                for vert in ob.data.vertices:
                    p=vert.co
                    w={ob.vertex_groups[t.group].name:t.weight for t in vert.groups}
                    pos=V((p.x,p.z,-p.y))
                    if region=="hands":
                        s=1 if p.x>0 else -1
                        socket=spec["sockets"]["hand_l" if s==1 else "hand_r"]
                        base=V(socket["position"])
                        up=V(socket["up"])
                        dy=(pos-base).dot(up)
                        dx=(pos-base).x*s
                        thumb=sum(t for b,t in w.items() if b.startswith("thumb"))
                        fade=clamp((.079-abs(dy))/.052)*clamp((.087-abs(dx))/.055)
                        shift=(max(.036-dx,0)*(1-thumb)-max(.037+dx,0)*thumb)
                        pos.x+=s*fade*shift*.88
                    g.add(P(pos,Z,w),uv.get(vert.index))
                for f in ob.data.polygons:
                    g.face([i+offset for i in f.vertices],{"torso":("leather","302a38"),"hips":coal,"thighs":("leather","2b212a"),"shins":dark,"hands":dark,"feet":coal}[region])
        g.lining=len(g.faces)
        start=len(g.xyz)
        design(g)
        frame.transfer(g,slot,start)
        if slot=="chest":yoke(g,body)
        armor[slot]=g
    return armor

