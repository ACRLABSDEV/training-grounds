from forge import *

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
    for v in [.25,.28,.31]:g.pipe([chest(.5+s*.095,v)+.012 for s in series(12,-1,1)],.008,hide)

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

def helm(g):
    def crown(u,v):
        a=(u-.5)*4.858
        h=.005+1.48*v
        arch=.054*sin(a)**4+.009*cos(a)**2
        n=V((.218*sin(a)*cos(h)**.71,.25*sin(h),.246*cos(a)*cos(h)**.71))
        return P(n+V((0,2.308+arch*(1-v)**2,.204)),n,"head")
    g.patch(crown,iron,36,11,.014)
    band=window(crown,0,1,0,.158,.011)
    g.patch(band,brass,36,3,.009)
    for v in (0,1):hem(g,band,v,.006,gold,N=36)
    for u in series(18,.02,.98):g.stud(band(u,.52),.008,bronze)
    for u in (0,.225,.375,.625,.775,1):
        g.pipe([crown(u,v)+.005 for v in series(12,.17,1)],.007,brass)
    for s,_ in sides:
        def cheek(u,v):
            a=.671+u*(.541-.297*v)+.075*v
            return P((s*(.207+.015*v)*sin(a),2.358+.014*u-.213*v+.057*u*v,.213+.222*cos(a)+.023*v),(s*sin(a),.05,cos(a)),"head")
        g.patch(cheek,navy,9,8,.013)
        edges(g,cheek,.006,brass,9)
        for i in range(3):
            a=cheek(.91,.33+i*.2)
            g.pipe([a,cheek(.4,.36+i*.2)+.006,cheek(.12,.47+i*.2)], [.006,.009,.002],gold,5)
        g.stud(cheek(.67,.21),.015,brass)
        for i in range(3):
            a=crown(.5+s*(.092+i*.067),.19)+.006
            h=V((s*(.105+.008*i),.16-.024*i,-.123))
            g.pipe([a,a.slide(h*.34+Y*.02),a.slide(h*.72+Y*.016),a.slide(h)],[.027,.033,.021,.001],brass if i!=1 else gold,6,False,False)
    p=P((0,2.393,.46),Z,"head")
    g.plaque(p,[(0,.145),(.05,.083),(.101,.092),(.073,.017),(.082,-.014),(.035,-.073),(0,-.102),(-.035,-.073),(-.082,-.014),(-.073,.017),(-.101,.092),(-.05,.083)],.019,brass,edge=gold)
    g.plaque(p+.019,outline(.063,.092),.009,navy,edge=bronze)
    for s,_ in sides:
        g.plaque(p+.029,[(s*x,y) for x,y in [(.004,-.014),(.07,.021),(.053,-.009),(.021,-.032),(.044,-.055),(.014,-.05)]],.012,gold,edge=brass)
    g.jewel((p+.032).slide(.034*Y),.024,epic,1.52,cut=4)
    g.plaque((p+.031).slide(-Y*.055),outline(.018,.024),.02,brass,edge=gold)
    g.pipe([P((0,y,z),X,"head") for y,z in [(2.486,.406),(2.544,.349),(2.57,.233),(2.562,.154)]],[.026,.03,.022,.009],brass,8)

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

def spaulders(g,sample):
    for s,k in sides:
        pauldron=blend("pauldron"+k,"spine_04",.75)
        arm="upper_arm"+k
        def sling(u,v):
            n=V((s*.87*cos(tau*u),.49*cos(tau*u),sin(tau*u)))
            d=V((s*.458,1.698,.046))
            d+=V((s*.52,-.89,0))*(v-.5)*.041
            skin=sample(d,n) if sample else None
            if skin:return skin+.018
            return P(d+n*.142,n,blend(arm,"upper_arm_twist"+k,.14))
        g.patch(sling,dark,18,2,.008,True)
        for v in (0,1):hem(g,sling,v,.0032,brass,True,18)
        def bolster(u,v):
            a=(u-.5)*(2.58+.38*sin(pi*v))+.23*(1-u)**2
            n=V((s*.871*cos(a),.49*cos(a),sin(a)))
            d=V((s*.442,1.728,.045))+V((-s*.47,.88,.011))*(.185*v+.025*abs(2*u-1)**2)
            skin=sample(d,n) if sample else None
            b=skin if skin else P(d+.143*n,n,blend(arm,"clavicle"+k,.5*v))
            return b+(.031+.019*sin(pi*u)*(.37+.63*v))
        g.patch(bolster,dark,16,6,.014)
        for v in [.01,.99]:hem(g,bolster,v,.005,hide,N=16)
        for u in [.016,.984]:
            g.pipe([bolster(u,v) for v in series(7)],.006,hide)
            for v in [.18,.48,.78]:g.stud(bolster(.058+.884*u,v),.007,brass)
        def dome(u,v):
            a=u*tau
            h=.12+v*(1.345+.49*sin(a)-.317*max(0,cos(a))**4)
            x=.481+.223*sin(a)*sin(h)+.146*min(0,sin(a))**2*sin(h)+.095*max(0,cos(a))*min(0,sin(a))**2*sin(h)+.074*max(0,cos(a))**2*(1-sin(a))**1.7*sin(h)
            z=.012+.212*cos(a)*sin(h)-.147*max(0,cos(a))*min(0,sin(a))**2*sin(h)
            y=1.985+.174*cos(h)+.022*sin(a)**2-.025*v**6*abs(cos(3*a))
            n=V((s*sin(a)*sin(h),cos(h),cos(a)*sin(h)))
            w=blend(pauldron,arm,(.13+.515*max(0,sin(a))**2+.233*max(0,cos(a))**2)*v**2)
            return P((s*x,y,z),n,w)
        g.patch(dome,navy,36,11,.019,True)
        for i in [-1,1]:
            u=i*.17
            p=sling(u,.44)
            q=dome(.25-u,.94)
            g.pipe([p,p.mix(q,.46)+.041,q],[.019,.025,.027],bark,7)
            g.pipe([p+.019,p.mix(q,.46)+.066,q+.026],.003,raw,5)
            g.stud(p+.016,.01)
        for j in range(2):
            def wing(u,v):
                a=(u-.5)*3.79
                return dome(.25+a/tau,.826+.078*j+.15*v+.07*cos(a*4)*(1-v))+(.029-j*.017)
            g.patch(wing,iron if j else pearl,24,4,.012)
            hem(g,wing,1,.008,brass,N=24)
            for u in series(6,.06,.94):g.stud(wing(u,.74),.008,gold)
        def rim(u,v):return dome(u,.77+.19*v)+.036
        g.patch(rim,brass,36,3,.022,True)
        for v in [0,1]:hem(g,rim,v,.008,gold,True,36)
        for u in series(18)[:-1]:g.stud(rim(u,.48),.011,bronze)
        for j in range(7):
            def fluke(u,v):
                a=.25+(j-3)*.108+(u-.5)*.103*(.48+.52*sin(v*pi*.71))
                return dome(a,.04+v*(.697-.108*abs(u-.5)*2))+(.016+.019*(1-abs(u-.5)*2)*sin(v*pi))
            g.patch(fluke,iron if j%2 else pearl,6,7,.011)
            for u in (0,1):g.pipe([fluke(u,v) for v in series(7)],.0035,brass,5)
            g.pipe([fluke(.5,v) for v in series(6,.14,.97)],.004,gold,5)
        for a in (.043,.457):
            p=dome(a,.61)+.04
            g.plaque(p,outline(.089,.099),.015,brass,edge=gold)
            g.plaque(p+.015,outline(.069,.076),.009,navy,edge=pearl)
            g.jewel(p+.025,.041,rare,1.17,cut=4)
        for j in range(3 if s==1 else 2):
            a=.25+(.5*(1 if s==-1 else 2)-j)*.123
            q=dome(a,.32)+.025
            g.disk(q,[(-.012,.059),(.012,.056),(.022,.042)],brass,9)
            delta=V((s*(.14-j*.017),.16-j*.016,-.073-j*.025))*(1 if s==1 else .81)
            crest=[q,q.slide(delta*.39+Y*.02),q.slide(delta*.7+Y*.013),q.slide(delta)]
            for pt in crest:pt.n=Z
            g.pipe(crest,[.038,.042,.024,.0012],gold if not j else pearl,6,False,False)
        g.disk(P((s*.481,2.156,.012),Y,pauldron),[(-.02,.078),(.031,.071),(.047,.036)],brass,12)


def belt(u,v):
    a=u*tau
    n=V((sin(a),0,cos(a)))
    return P(((.319-v*.043)*n.x,1.297+v*.141-.018*max(n.z,0)**8,-.068+.028*v+(.24-v*.019)*n.z),n,blend("hips","spine_01",.05+.56*v))

def waist(g):
    g.patch(belt,dark,40,5,.015,True)
    for v in (.035,.965):hem(g,belt,v,.008,raw,True,40)
    for i in range(12):
        f=window(belt,(i-.45)/12,(i+.45)/12,.11,.89,.015)
        g.patch(f,navy if i%2 else iron,4,3,.012)
        for v in [0,1]:hem(g,f,v,.005,brass,N=4)
        for u in [.14,.86]:g.stud(f(u,.52),.009,brass)
    p=belt(0,.53)+.044
    g.plaque(p,[(-.121,.046),(-.065,.054),(0,.094),(.065,.054),(.121,.046),(.105,-.033),(0,-.119),(-.105,-.033)],.019,brass,edge=gold)
    g.plaque(p+.02,outline(.087,.082),.014,navy,edge=pearl)
    g.jewel(p+.035,.042,epic,1.1,cut=4)
    def fall(u,v):
        x=u*2-1
        y=1.334-.51*v+.095*abs(x)*v**3+.012*sin(16*u)*v**3
        z=.216+.275*v+.017*sin(u*5*pi+.65*v)*(.3+v)+.012*cos(pi*x*.5)
        w=ramp(y,[(.92,"tabard_03"),(1.116,"tabard_02"),(1.28,"tabard_01"),(1.36,"hips")])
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

def charms(g,card):
    a=.173 if card else -.182
    p=belt(a,.415)+.057
    for s in (-1,1):
        q=belt(a+s*.021,.71)+.039
        g.pipe([q,q.slide(-Y*.045)+.006,p.slide(-Y*.028)+.008],[.014,.011,.009],hide,6)
        g.stud(q,.009)
    b=p.slide(-.076*Y)+.016
    b.w=blend(b.w,"thigh_l" if card else "thigh_r",.23)
    b.w=blend(b.w,"tabard_01",.08)
    if card:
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

def cloak(g):
    wine=("cloth","083045")
    silk=("cloth","ffe6a5")
    def drape(u,v):
        t=2*u-1
        x=t*(.267+.076*v+.014*sin(4*pi*v))-.044*v*v
        y=1.978-1.125*v-.483*exp(-1.52*abs(t)**9)*(1-v)**1.92+(.113*abs(t)**2+.083*sin(16*u)+.015*cos(35*u))*v**5
        z=envelope([(.63,-.534),(.97,-.439),(1.31,-.363),(1.55,-.295),(1.84,-.246),(1.99,-.192)],y)[0]
        z+=(.051*t*t+.026*sin(u*7*pi+v*1.5)+.009*sin(15*pi*u+3*v))*(.57+.64*v)
        z+=.047*(abs(t)**4)*clamp((y-1.41)/.26)*clamp((1.927-y)/.16)
        w=blend(spine(y),"tabard_01",clamp((1.35-y)*.45))
        return P((x,y,z),-Z,w)
    g.patch(drape,lambda i,j: silk if i in (1,26) or j==19 else wine if i in (0,2,25,27) or j>19 else ('cloth','168997'),28,22,.007)
    for u in [0,1]:g.pipe([drape(u,v) for v in series(29)],.005,wine,5)
    def badge(u,v):
        t=u*2-1
        return drape(.5+t*(.34-.215*v),.427+.315*v+.115*(1-abs(t)))+.009
    g.patch(badge,wine,20,11,.004)
    edges(g,badge,.004,silk)
    for j in range(3):
        def rune(u,v):
            t=2*u-1
            return drape(.5+t*(.316-.067*j),.412+j*.089+.033*v+.154*(1-abs(t)))+.018
        g.patch(rune,silk,22,2,.004)
    for j in range(3):
        for i in range(17-j*2):
            u=(i+.25+.5*g.rng.random())/(17-j*2)
            v=.03+j*.042
            if abs(u-.5)<.362:continue
            a=drape(u,.73+j*.035)+(.034-j*.007)
            h=V(((u-.5)*.11,-g.rng.uniform(.075,.153),-.031))
            g.pipe([a,a.slide(h*.39)+.014,a.slide(h*.7)+.009,a.slide(h)],[.022,.039,.023,.001],g.rng.choice([silverfur,umber,("cloth","b29676")]),6)
    for u in [.044,.956]:
        q=drape(u,.081)+.022
        g.disk(q,[(-.033,.03),(.017,.048),(.023,.037)],brass,9)
        g.stud(q+.025,.021,silver)
        s=1 if u>.5 else -1
        tip=P((s*.399,2.02,-.152),-Z,"clavicle_l" if s==1 else "clavicle_r")
        g.pipe([q,q.mix(tip,.55)+.008,tip],[.019,.021,.016],bark,7)

def bracers(g,sample):
    for s,k in sides:
        def arm(u,v):
            a=u*tau
            n=V((s*.914*cos(a),.402*cos(a)+.28*sin(a),sin(a)))
            r,d=envelope([(0,.09,.103),(.33,.116,.13),(.74,.133,.14),(1,.141,.145)],v)
            b=V((s*(.7-.083*v),1.177+.171*v,.151-.068*v))
            skin=sample(b,n) if sample else None
            if skin:return skin+.029
            w=blend("forearm"+k,"forearm_twist"+k,.82*(1-v))
            return P(b+V((n.x*r,.402*r*cos(a)+.28*d*sin(a),n.z*d)),n,w)
        g.patch(arm,bark,24,8,.009,True)
        for v in (.152,.829):strap(g,arm,v,.032,dark,.012,.34)
        for j in range(2):
            def plate(u,v):
                x=2*u-1
                t=.059+.425*j+.428*v+.13*(1-abs(x))**2
                return arm(x*.318,t)+(.042-.013*j+.018*(1-abs(x)))
            g.patch(plate,iron if j else navy,18,5,.013)
            edges(g,plate,.006,brass)
            for u in [.08,.92]:
                g.stud(plate(u,.32),.01)
            g.pipe([plate(.5,v) for v in series(5)],.007,pearl)
        g.jewel(plate(.5,.52)+.006,.023,rare,1.32,cut=4)

def fists(g,spec):
    for s,k in sides:
        hand="hand"+k
        def glove(u,v):
            a=(u-.5)*3.55
            b=V((s*(.731+.069*v),1.112-.184*v,.178+.058*v))
            n=V((.95*s*cos(a),.31*cos(a)+.28*sin(a),sin(a)))
            return P(b+V((n.x*.082,.027*cos(a)+.031*sin(a),n.z*(.087+.043*v))),n,blend("forearm_twist"+k,hand,clamp(.53+v*2.76)))
        g.patch(glove,dark,16,7,.01)
        for j in range(3):
            def plate(u,v):
                return glove(u,.02+j*.291+v*.367+.075*sin(u*pi))+(.033-.008*j)
            g.patch(plate,iron if j!=1 else pearl,16,4,.009)
            hem(g,plate,1,.005,brass,N=16)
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
                g.patch(scale,pearl if j==1 else iron,7,3,.006)
                hem(g,scale,0,.0036,brass,N=7)
                if j==1:g.stud(scale(.5,.5),.007,brass)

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
        for y in [.843,1.037]:strap(g,surface,y,.045,bark,.009,.382)
        for j in [0,1,2]:
            def lame(u,v):
                a=2*u-1
                return surface(.158+a*.216,.819+.103*j+.125*v+.065*(a*a)-.026*cos(3*a)) + (.018+j*.013+.012*(1-abs(a)))
            g.patch(lame,iron if j!=1 else navy,18,5,.011)
            hem(g,lame,0,.008,brass,N=18)
            for u in [.08,.92]:g.stud(lame(u,.24),.011)
            for u in [.37,.63]:g.pipe([lame(u,v) for v in series(5)],.004,pearl)
        def knee(u,v):
            t=u*2-1
            return surface(t*.226,.61+.197*v+.062*abs(t)*(1-2*v))+(.055+.031*(1-abs(t))*sin(pi*v))
        g.patch(knee,iron,20,7,.014)
        edges(g,knee,.008,brass,20)
        for u in [.07,.93]:g.stud(knee(u,.5),.015,pearl)
        g.jewel(knee(.5,.54),.032,rare,1.56,cut=4)
        if s==-1:
            for z in range(3):
                g.pipe([knee(.22+.053*z,.71)+.002,knee(.27+.053*z,.52)+.002,knee(.33+.053*z,.28)+.002],[.003,.005,.001],silver,5)
 
def greaves(g,lined):
    for s,k in sides:
        surface=leg(s,k)
        if not lined:g.patch(lambda u,v:surface(u,.175+.475*v)+(-.007),dark,24,14,.006,True)
        for y in [.259,.487,.553]:strap(g,surface,y,.037,bark,.007,.42)
        def shin(u,v):
            t=2*u-1
            return surface(.351*t,.179+.381*v+.033*(1-abs(t))*(2*v-1))+(.026+.03*(1-abs(t))**3)
        g.patch(shin,navy,24,10,.014)
        edges(g,shin,.008,brass,24)
        for j in range(3):
            def wing(u,v):
                t=u*2-1
                return shin(.5+t*(.36-.044*j),.097+.228*j+.135*abs(t)+v*.237)+(.01+j*.011)
            g.patch(wing,iron if j!=2 else pearl,16,4,.009)
            hem(g,wing,0,.006,brass,N=16)
            for u in [.07,.93]:g.stud(wing(u,.28),.009)
        g.pipe([shin(.5,v)+(.018+.037*v) for v in series(13,.03,.977)],.009,gold)
        g.jewel(shin(.5,.755)+.057,.027,epic,1.52,cut=4)
        def heel(u,v):
            a=.224+u*.552
            n=V((s*sin(a*tau),0,cos(a*tau)))
            b=V((s*.307,.025+.179*v,-.042))
            return P(b+V((n.x*(.121-.016*v),0,n.z*(.162-.028*v))),n,blend("foot"+k,"shin_twist"+k,.48*v**3))
        g.patch(heel,dark,12,6,.01)
        patch=window(heel,.076,.924,.16,.76,.011)
        g.patch(patch,iron,12,4,.009)
        for t in [0,1]:hem(g,patch,t,.005,brass,N=12)
        for u in [.1,.5,.9]:g.stud(patch(u,.52),.008)
        def shoe(u,v):
            a=(u-.5)*3.65
            n=V((s*sin(a),cos(a),.34*cos(a)))
            b=V((s*(.297+.065*v),.096-.039*v,-.058+.275*v))
            w=blend("foot"+k,"toes"+k,clamp((v-.67)*2.26))
            return P(b+V((n.x*(.108+.042*v),n.y*(.14-.059*v),n.z*.118)),n,w)
        g.patch(shoe,bark,14,7,.008)
        for j in range(3):
            f=window(shoe,.05,.95,.059+j*.296,.4+j*.296,.036-j*.011)
            g.patch(f,iron,16,4,.01)
            hem(g,f,1,.006,brass,N=16)
            for u in (.056,.944):g.stud(f(u,.52),.01)
        def sole(u,v):
            a=u*tau
            n=V((s*sin(a),0,cos(a)))
            return P((s*.32+.126*n.x+s*.038*n.z,.003+v*.047,.018+.192*n.z),n,blend("foot"+k,"toes"+k,clamp((n.z-.65)*1.3)))
        g.patch(sole,dark,24,2,.009,True)
        hem(g,sole,.78,.006,raw,True)
        for i in (1,2,3):
            joint=f"toe_0{i}"+k
            a,b=[V(specbones[joint][key]) for key in ["head","tail"]]
            def toe(u,v):
                angle=(u-.5)*3.76
                n=V((s*sin(angle),cos(angle),.53*v))
                return P(a.lerp(b,v*.894+.12)+n*(.053-.022*v**7),n,blend("toes"+k,joint,clamp(.16+v)))
            g.patch(toe,iron,9,6,.008)
            hem(g,toe,.47,.004,brass,N=9)

hides={"chest":["torso"],"legs":["hips","thighs"],"feet":["shins","feet"],"hands":["hands"]}

def make(spec,lining,body):
    global specbones
    specbones={b["name"]:b for b in spec["bones"]}
    armor={}
    for slot,design in {
        "head":helm,"neck":mark,"shoulder":lambda g:spaulders(g,fitter(body.get("Reef_upperArms"))),"back":cloak,
        "chest":lambda g:tunic(g,bool(lining)),"wrist":lambda g:bracers(g,fitter(body.get("Reef_forearms"))),
        "hands":lambda g:fists(g,specbones),"waist":waist,
        "legs":lambda g:tassets(g,bool(lining)),"feet":lambda g:greaves(g,bool(lining)),
        "finger1":lambda g:band(g,specbones,1),"finger2":lambda g:band(g,specbones,2),
        "trinket1":lambda g:charms(g,False),"trinket2":lambda g:charms(g,True)
    }.items():
        g=Mesh("armor_"+slot)
        for region in hides.get(slot,[]):
            for ob in lining.get(region,[]):
                if ob.name in ("Reef_Claws","Reef_Nails"):continue
                offset=len(g.xyz)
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
                    g.add(P(pos,Z,w))
                for f in ob.data.polygons:
                    g.face([i+offset for i in f.vertices],{"torso":dark,"hips":coal,"thighs":coal,"shins":dark,"hands":dark,"feet":coal}[region])
        g.lining=len(g.faces)
        design(g)
        armor[slot]=g
    return armor

