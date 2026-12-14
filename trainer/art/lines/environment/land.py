from mesh import *
from paint import coord

flint = rgb('898a98')
basalt = rgb('555d6c')
pale = rgb('b4aa9a')
moss = rgb('798035')
bark = rgb('604232')
ivory = rgb('e4bd71')
rocktones = [flint,basalt,rgb('797687'),rgb('878184'),rgb('9a8c79')]
grass = [rgb(c) for c in ['92ab42','769549','64752c','b8b34e','808f35','5a8a47']]


def smooth(x):
    x = min(1,max(0,x))
    return x*x*(3-2*x)


C,S = cos(.415),sin(.415)


def runway(x,y):
    return C*x+S*(y+2.32),S*x-C*(y+2.32)


def site(s,d):
    return C*s+S*d,S*s-C*d-2.32


def verge(x,y):
    s,d = runway(x,y)
    turn = max(.0,1.0-abs(d-4)/12)
    edge = abs(s)-16.7-(2.8 if s<0 else .8)*turn+.072*d
    return max(edge+.64*sin(.55*d)+.38*sin(.96*s),-d-.7+.53*sin(s*.8),d-24+.8*sin(s*.91))


def pad(x,y):
    bell = max(abs(.65606*(x+19.02)+.75471*(y+3.18))-3.51,abs(-.75471*(x+19.02)+.65606*(y+3.18))-3.35)
    shed = max(abs(.85717*(x-10.72)-.51504*(y-10.06))-3.71,abs(.51504*(x-10.72)+.85717*(y-10.06))-2.37)
    return min(bell,shed)


def raised(x,y):
    r = hypot(x,y)
    if r<4.91:
        return 0
    g = smooth((r-4.91)*.46)*smooth((pad(x,y)+.1)/1.5)
    s,d = runway(x,y)
    edge = verge(x,y)
    bank = smooth((edge-2)*.19)*smooth((r-9)*.22)
    lift = 1+.52*sin(.41*x+.51*y)+.49*cos(.8*y-.37*x)+.21*cos(1.34*x+.75*y)
    ground = .12+.108*sin(1.3*x-.31*y)+.12*sin(1.17*y+.92*x)+.081*cos(2.17*x+1.8*y)
    ground += .043*sin(5*x+1.3*y)*cos(3.9*y-.71*x)
    plain = .095*sin(.72*x-.41*y)+.058*sin(.6*y+.46*x)+.037*cos(1.48*x+.72*y)
    return g*(plain+ground*smooth((edge+2)/3)+bank*(lift+1.21*exp(-((s+3)/8)**2-((d+14)/4)**2)))-smooth((r-27)/9)*10


def turf(x,y):
    r = hypot(x,y)
    s,d = runway(x,y)
    t = sin(x*1.2-y*.54)+.54*sin(2.4*x+1.92*y)+.43*cos(x*2.45-y*2.51)+.38*sin(6*x+3*y)
    margin = smooth((verge(x,y)+1+.44*t)/2.45)
    path = smooth((r-5.24)*.47+.21*t)*(.78+.22*sin(.88*x-.67*y))
    return smooth((pad(x,y)+.52)/1.42)*path*margin


def block(m,p,size,color,a=0,chip=.18):
    w,d,h = size
    s = min(w,d)
    edge = [rnd(.055,chip)*s for _ in range(8)]
    with m.at(p,rot(z=a)):
        rows = []
        for z,shrink in [(0,.06),(.72,.01),(1,rnd(.054,.12))]:
            x,y = w*.5-shrink*s,d*.5-shrink*s
            b = edge
            pts = [(-x+b[0],-y),(x-b[1],-y),(x,-y+b[2]),(x,y-b[3]),(x-b[4],y),(-x+b[5],y),(-x,y-b[6]),(-x,-y+b[7])]
            rows.append([(u+rnd(-.026,.026)*s,v+rnd(-.026,.026)*s,h*(z+rnd(-.067,.067))) for u,v in pts])
        m.loft(rows,[color*.39,color*.81,color*1.22],STONE)


def crag(m,p,w,h,tint,n=8):
    slope,lean = rnd(-.27,.31),rnd(-.34,.3)
    angle = rnd(0,tau)
    around = [(angle+tau*(i+rnd(-.24,.24))/n,rnd(.71,1.26)) for i in range(n)]
    with m.at(p):
        rows = []
        for z,r in [(-.48,.79),(.32,1.02),(.82,.886),(1,.62)]:
            row = []
            for a,k in around:
                x,y = r*k*cos(a),r*k*sin(a)
                row.append((w*(x+lean*z),w*y*.86,(z+slope*x+rnd(-.11,.09))*h))
            rows.append(row)
        m.loft(rows,[tint*.21,tint*.57,tint*.885,tint*1.21],STONE)


def rubble(m,x,y,z,r,color):
    angle = rnd(0,tau)
    n = choice([4,5,6])
    around = []
    for i in range(n):
        a = angle+tau*i/n
        around.append(m.vert((x+cos(a)*r*rnd(.76,1.33),y+sin(a)*r*.83,z-r*.29),color*.45))
    apex = m.vert((x+r*rnd(-.44,.44),y+r*.2,z+r*rnd(.18,.58)),color*1.29)
    for i in range(n):
        m.face((around[i-1],around[i],apex),STONE,[(.19,.46),(.26,.47),(.22,.59)])


def scarp(m):
    for layer in range(2):
        seed = rnd(0,4)
        last = None
        for i in range(171):
            u = i*.28-26
            s = u+rnd(-.082,.082)
            ribs = .62*sin(2.1*s+seed)+.27*sin(4.3*s)+.13*cos(8.7*s)
            depth = -18.94+layer*4.64+1.3*sin(.48*s)+.65*cos(.81*s)+ribs*.59
            high = 10.92+.81*cos(.46*s)+.35*sin(1.27*s)+.43*ribs+.12*sin(3.57*s)
            high += 2.62*exp(-((s+8)/4.5)**2)+1.33*exp(-((s-5)/3.1)**2)-2.27*exp(-((s-11)/3.8)**2)
            if layer:
                high = 4.39+1.27*sin(.53*s)+.94*cos(1.06*s)+.71*ribs
            high *= smooth((s+23.5)/8)*smooth((16.6-s)/7)
            tint = rgb('4a5363' if layer else '454f61')*(.85+.14*ribs+.094*cos(s*1.71))
            row = []
            for j,(t,k,gain) in enumerate([(-.16,2.2,.34),(.16,1,.59),(.39,.8,.75),(.43,.09,.57),(.76,-.29,.9),(.94,-.39,1),(1,-1.17,1.29),(.95,-3,1.2),(.62,-4.3,.66),(-.25,-5.3,.48)]):
                h = -1.21+t*(high+1.21)+rnd(-.19,.19)+.37*sin(s*1.1+3*t)
                x,y = site(s+(2.31+1.91*cos(.22*s))*(1-t)+.22*sin(1.49*s+6*t),depth+k+1.37*cos(.31*s+4.4*t)+.79*sin(1.41*s+6.8*t)+rnd(-.23,.23))
                row.append(m.vert((x,y,h),tint*gain*rnd(.9,1.09)))
                if last and j:
                    a,b = (i-1)%10*.099,i%10*.099
                    b = b or .99
                    m.face([last[j-1],row[j-1],row[j],last[j]],STONE,[(a,.01),(b,.01),(b,.99),(a,.99)],True)
            last = row


def rockfall(m):
    rng = random.getstate()
    for s,d,w,h in [(-14,-17,3.1,9.1),(-10,-16.9,2.36,9.86),(-7.3,-16,2.1,8.2),(-2.2,-17.8,3.3,7.65),(2,-15.1,1.8,6.3),(8.2,-14,2,9.4),(12,-16,3,8)]:
        for i in range(9):
            a,b = site(s+rnd(-w,w),d+rnd(-1.48,1.91))
            crag(m,(a,b,raised(a,b)-2.2),w*rnd(.48,1.26),h*(1-.068*i)*rnd(.88,1.19),choice(rocktones)*rnd(.24,.41))
    random.setstate(rng)


def stonework(m):
    scarp(m)
    rockfall(m)
    for i in range(53):
        a = i*tau/53
        r = rnd(5.08,5.22)
        x,y = r*sin(a),r*cos(a)
        if runway(x,y)[1]>-.98 or i in (3,4,9,10,11,18,23,24,28,36,37,41,44,45,51):
            continue
        with m.at((x,y,-.154),rot(rnd(-6,7),rnd(-4,4),-math.degrees(a)+rnd(-6,6))):
            block(m,(0,0,0),(rnd(.49,.61),rnd(.44,.75),rnd(.18,.244)),choice(rocktones)*rnd(.38,.79),chip=.31)
    for j in range(3):
        for i in range(19):
            s = -11.8+1.16*i+.54*(j%2)
            d = -11.9+.018*s*s-.26*j
            x,y = site(s,d)
            if pad(x,y)>1 and (j<2 or rnd(0,1)>.31):
                block(m,(x,y,raised(x,y)-.41+.39*j),(1.157,.81,.41),choice(rocktones)*rnd(.28,.53),24-.91*s)
    for s,d,w,h in [(-23,0,3.2,4.2),(-22,-12,3.8,5.4),(-9,-12,4.3,4.71),(-4,-14,3.4,4.24),(5,-14,4,4.3),(20,-8,3.71,6.4),(22,3,3,4.7),(22,15,3.2,4.1),(-22,11,3.7,4.9),(-9,27,4,5.3),(12,27,4,6)]:
        for i in range(10):
            u,v = site(s+rnd(-w,w),d+rnd(-.69,.72)*w)
            k = 1.25-.91*i/10
            size = w*rnd(.35,.69)*k
            if pad(u,v)<1.58*size+.23 or verge(u,v)<size*1.1:
                continue
            stone = choice(rocktones)*rnd(.34,.71)*(.62 if d<-9 and abs(s)<11 else 1)
            ht = h*rnd(.74,1.22)*k
            crag(m,(u,v,raised(u,v)-1.43*k),size,ht,stone)
            for j in range(2):
                xx,yy = u+rnd(-1.11,1.11)*size,v+rnd(-1,1)*size
                if pad(xx,yy)>size:
                    crag(m,(xx,yy,raised(xx,yy)-k),size*rnd(.24,.53),ht*rnd(.26,.71),stone*rnd(.72,1.24),6)
    for i in range(258):
        x,y = site(rnd(-24,24),rnd(-13,8))
        if turf(x,y)<.47 or pad(x,y)<1.2:
            continue
        w = rnd(.18,.84)
        crag(m,(x,y,raised(x,y)-.4*w),w,w*rnd(.52,1.72),choice(rocktones)*rnd(.46,.82))
    for i in range(524):
        s,d = rnd(-22,22),rnd(-11,5)
        size = rnd(.065,.233)
        for j in range(6):
            x,y = site(s+rnd(-.52,.52),d+rnd(-.54,.54))
            if hypot(x,y)<4.75 or pad(x,y)<.03 or verge(x,y)<.36:
                continue
            w = size/(1+.66*j)
            rubble(m,x,y,raised(x,y)-.032*w,w,choice(rocktones+[rgb('b28361')])*.72)


def tuft(m,x,y,z,height):
    base = choice(grass)*rnd(.66,1.23)
    for j in range(7):
        a = rnd(0,tau)
        h = height*rnd(.39,1.19)
        p = V((x+rnd(-.13,.13),y+rnd(-.13,.13),z-.037))
        s = V((-sin(a),cos(a),0))*h*rnd(.047,.097)
        v = V((cos(a),sin(a),0))*h*rnd(.35,1.04)
        k = p+v*.33+Z*(h*.69)
        rgb1 = base*rnd(.79,1.27)
        ids = [m.vert(pt,c) for pt,c in [(p-s,base*.14),(p+s,base*.14),(k+s*.56,rgb1),(k-s*.56,rgb1),(p+v+Z*h,rgb1*1.55)]]
        m.face(ids[:4],STONE,[(.1,.1),(.13,.1),(.13,.3),(.1,.3)],True)
        m.face(ids[2:],STONE,[(.13,.3),(.1,.3),(.11,.4)],True)


def broadleaf(m,x,y,z,h):
    color = choice([rgb('5a8941'),rgb('497139'),rgb('739438')])
    for i in range(13):
        a = tau*i*.38197
        d = V((cos(a),sin(a),0))*h*(.97-.036*i)
        w = V((-sin(a),cos(a),0))*h*rnd(.081,.144)
        b = V((x,y,z-.026))
        c = b+d*.58+Z*h*(.32+.039*i)
        e = b+d+Z*h*(.14+.076*i)
        ids = [m.vert(p,color*g) for p,g in [(b,.21),(c-w,.8),(c+.04*h*Z,1.31),(c+w,.91),(e,1.63)]]
        for j,k in ((1,2),(2,3)):
            m.face([ids[0],ids[j],ids[4],ids[k]],STONE,[(.33,.31),(.37,.46),(.33,.6),(.29,.46)],True)


def fir(m,x,y,h,sapling=False):
    p = V((x,y,raised(x,y)-.43))
    lean = V((rnd(-.37,.37),rnd(-.24,.24),h))
    m.rod(p,p+lean,h*.027,bark,WOOD,8,.023)
    tone = choice([rgb('365849'),rgb('305848'),rgb('365454'),rgb('48653e')])*rnd(.67,1.21)
    taper = rnd(.135,.196)
    start = rnd(.16,.37)
    limbs = 24 if sapling else 56
    for j in range(limbs):
        t = j/limbs
        c = p+lean*(start+(1-start)*t)
        a = j*2.4+rnd(-.26,.32)
        radius = h*taper*(1-t)**.68*rnd(.63,1.26)
        u = V((cos(a),sin(a),0))*radius
        w = V((-sin(a),cos(a),0))*radius
        e = c+u+Z*radius*rnd(-.44,.11)
        b = c+Z*(.071*h+.19*radius)
        shade = tone*rnd(.74,1.27)*(1+.57*t)
        main = [m.vert(q,shade*k) for q,k in [(b,.59),(c,.41),(e,1.24)]]
        m.face(main,STONE,[(.13,.11),(.1,.2),(.29,.3)])
        for side in (-1,1):
            q = [main[0]]
            for k in range(1 if sapling else 3):
                d = .18*k
                limb = c.lerp(e,d+.47)
                tip = limb+u*rnd(.129,.33)+side*w*(.43-.4*d)-Z*rnd(.009,.034)*h
                notch = limb+side*w*.19-Z*.006*h
                q.extend([m.vert(tip,shade*rnd(.74,1.63)),m.vert(notch,shade*.93)])
            q.append(main[2])
            center = m.vert(b.lerp(e,.54)+w*(.14*side),shade*1.16)
            for k in range(1,len(q)):
                m.face([q[k-1],q[k],center],STONE,[(.18,.22),(.19,.3),(.37,.39)],True)
            keel = m.vert(c.lerp(e,.41)+w*(.12*side)-Z*.025*h,shade*.41)
            for l in range(1,len(q),2):
                m.face([keel,q[l],q[max(0,l-2)]],STONE,[(.19,.28),(.26,.36),(.29,.24)],True)


def rowan(m,x,y,h):
    p = V((x,y,raised(x,y)-.43))
    trunk = p+Z*h*.43
    m.rod(p,trunk,h*.047,bark,WOOD,9,h*.027)
    for i in range(9):
        a = 2.4*i
        d = V((cos(a),sin(a),0))
        b = p.lerp(trunk,rnd(.62,1))
        elbow = trunk+d*h*rnd(.07,.19)+Z*h*rnd(.049,.19)
        m.rod(b,elbow,h*.023,bark,WOOD,7,h*.013)
        for j in range(3):
            tip = elbow+d*h*rnd(.051,.221)+Z*h*rnd(.096,.3)
            if i==8:
                tip.z += h*.165
            tip.x += rnd(-.56,.56)
            m.rod(elbow,tip,h*.014,bark,WOOD,6,.021)
            color = choice([rgb('b0761c'),rgb('914622'),rgb('de9d2d'),rgb('967d32')])
            for k in range(9):
                center = tip+V((rnd(-1,1),rnd(-1,1),rnd(-.58,.56)))*h*.108
                tint = color*rnd(.6,1.19)*(1+(center.z-tip.z)*1.13)
                a = rnd(0,tau)
                e = V((cos(a),sin(a),rnd(-.81,.85)))
                w = V((-sin(a),cos(a),rnd(-.5,.5)))
                r = h*rnd(.048,.079)
                ids = [m.vert(center+Z*r*.39,tint*1.24)]
                for t in range(7):
                    bearing = t*tau/7
                    edge = (cos(bearing)*e+sin(bearing)*w)*r*rnd(.71,1.1)
                    ids.append(m.vert(center+edge+Z*r*rnd(-.6,.4),tint*rnd(.46,1.24)))
                for t in range(7):
                    m.face([ids[0],ids[t+1],ids[(t+1)%7+1]],STONE,[(.4,.6),(.3,.38),(.48,.39)],True)
                for j in range(4):
                    a = rnd(0,tau)
                    pos = center+r*(w*cos(a)+e*sin(a))
                    v = (e*rnd(-1,1)+w*rnd(-1,1)-Z*rnd(-.38,1))*r*.64
                    dx = (w*cos(a)+e*sin(a))*r*.27
                    mid = pos+v*.47+Z*r*.11
                    ids = [m.vert(pt,tint*k) for pt,k in [(pos,.51),(pos+dx+v*.4,.89),(mid,1.73),(pos+v,1.31),(pos-dx+v*.62,.73)]]
                    for j in range(4):
                        m.face([ids[2],ids[[0,1,3,4][j]],ids[[1,3,4,0][j]]],STONE,[(.18,.22),(.19,.3),(.37,.39)],True)

def flax(m):
    for j in range(84):
        a = rnd(0,tau)
        r = rnd(6.02,10.8)
        x,y = r*sin(a),r*cos(a)
        if pad(x,y)<.8 or turf(x,y)<.49:
            continue
        tint = choice([rgb('beb2f3'),rgb('ad89ee'),rgb('ebcd72')])
        for i in range(6):
            u,v = x+rnd(-.32,.32),y+rnd(-.32,.32)
            p = V((u,v,raised(u,v)-.053))
            q = p+V((rnd(-.13,.14),rnd(-.15,.15),rnd(.29,.56)))
            w = V((.014,.004,0))
            m.patch([p-w,p+w,q+w*.38,q-w*.38],moss)
            for k in range(6):
                t = k*1.047
                d = V((cos(t),sin(t),.62))*.07
                s = V((-sin(t),cos(t),0))*.024
                m.patch([q,q+d*.77-s,q+d,q+d*.76+s],tint*rnd(.89,1.24))


class Wind(Mesh):
    def __init__(self):
        super().__init__('Boughs, grass, bell pull and banners')
        self.hanging = None

    def attach(self,banners):
        self.cloth = len(self.points)
        self.shapes = banners.wind
        self.combine(banners)

    def finish(self):
        obj = super().finish()
        xyz = np.array(self.points,'f')
        x,y,z = xyz.T
        ground = np.array([raised(a,b) for a,b in np.round(xyz[:,:2],1)])
        rise = np.maximum(z-ground,0)
        root = np.minimum(rise/.61,1)
        strength = (.06+.012*rise)*root
        start,top = self.hanging
        strength[start:] = .144*np.clip((top-z[start:])/.89,0,1)**1.3
        phase = .54*x-.37*y+1.45*np.sin(.52*y)+.17*z
        phase[start:] = 2.1
        obj.shape_key_add(name='Basis')
        for name,angle,cloth in zip(['Crosswind','Leeward'],[0,pi*.5],self.shapes):
            shape = obj.shape_key_add(name=name,from_mix=False)
            p = xyz.copy()
            p[:,0] += np.sin(phase+angle)*strength
            p[:,1] -= np.cos(phase+angle+.55)*strength*.56
            p[:,2] += np.sin(phase*.73+angle)*strength*.16
            p[self.cloth:] = np.asarray(cloth,'f')
            shape.data.foreach_set('co',p.ravel())
        return obj


def meadow(m):
    for j in range(3000):
        x,y = site(rnd(-25,25),rnd(-12,6))
        if pad(x,y)<.18 or turf(x,y)<rnd(.21,.97) or hypot(x,y)<5.31:
            continue
        z = raised(x,y)
        s = rnd(.19,.49)
        if j%11==0:
            broadleaf(m,x,y,z,s*1.51)
        else:
            tuft(m,x,y,z,s)
    for j in range(452):
        x,y = site(rnd(-19,19),rnd(-10,2))
        if pad(x,y)<0 or hypot(x,y)<4.7 or verge(x,y)<.21:
            continue
        z = raised(x,y)
        s = rnd(.044,.124)
        with m.at((x,y,z+.012),rot(rnd(-9,9),rnd(-9,9),rnd(0,360))):
            m.patch([(-s,0,.014),(0,-.39*s,0),(s,0,.021),(.1*s,.41*s,0)],choice([ivory,rgb('c88631'),rgb('864725')]),WOOD)
    flax(m)
    rowan(m,*site(19.4,-1.9),6.18)
    rowan(m,*site(-21.3,-.64),5.34)
    for s,d,count in [(-25,-10,4),(-13,-13,4),(9,-15,6),(21,-9,4),(24,4,5),(-23,5,4),(-17,27,4),(13,28,5),(-2,30,3),(-7,-15,6),(4,-12,3)]:
        for j in range(count):
            xx,yy = site(s+rnd(-2.45,2.45),d+rnd(-1.6,1.6))
            if pad(xx,yy)>2.3:
                far = abs(s)<14 or d>15
                fir(m,xx,yy,rnd(3.5,7.6) if far else rnd(5.8,12.9),far)
    for s,d,h in [(-12,-12,10.8),(-10.4,-12.9,8.2),(-6.1,-11.43,8.87),(7.9,-10.2,10.7),(9.42,-11.6,11.5),(6.67,-10.31,7.5),(-23.9,-6.2,12.4),(23,-3,9.3)]:
        fir(m,*site(s,d),h)


def shade_grid(meshes,n):
    t = np.linspace(-1,1,n+1)
    axis = 19*t+5.9*t**5+12.1*t**13
    height = np.array([[raised(x,y) for x in axis] for y in axis])
    ambient = np.zeros_like(height)
    foundation = np.zeros_like(height)
    for m in meshes:
        x,y,z = np.array(m.points,'f').T
        i,j = [np.rint(np.interp(a,axis,np.arange(n+1))).astype('i') for a in (x,y)]
        h = z-height[j,i]
        np.maximum.at(ambient,(j,i),np.minimum(1,np.maximum(0,1.1-abs(h-.32)*.54)))
        if m.name=='Belfry and practice shelter':
            np.maximum.at(foundation,(j,i),np.clip(1.25-abs(h)*2,0,1))
    def blur(data,k):
        for _ in range(k):
            data = (np.roll(data,1,0)+np.roll(data,-1,0)+np.roll(data,1,1)+np.roll(data,-1,1)+data*2)/6
        return data
    contact = blur(ambient,4)
    pads = np.maximum(0,1-.96*blur(foundation,2)-.61*blur(foundation,8))
    return axis,height,(1-.58*contact-.27*blur(contact,32))*np.maximum(.24,pads)


def ground(meshes):
    m = Mesh('Worn clay and banks','Footwork')
    n = 156
    axis,height,shade = shade_grid(meshes,n)
    sample = np.linspace(0,1,16385)
    meters = coord(2*sample-1)
    u = np.interp(axis,meters,sample)
    v = np.interp(axis+1.1,meters,sample)
    for j,y in enumerate(axis):
        for i,x in enumerate(axis):
            r = hypot(x,y)
            green = turf(x,y)
            tint = V((.858,.745,.682)).lerp(V((.22,.51,.154)),green)
            s,d = runway(x,y)
            tint *= 1-.26*smooth((r-4)/3)
            tint *= 1-.65*smooth((r-1.38)/1.69)*(1-smooth((r-4.49)/2.73))
            tint *= 1-.41*smooth((-d-2.1)*.21)
            tint *= 1-.23*smooth((r-1.9)*.27)*smooth((d+4)*.38)
            tint *= 1-.64*exp(-((x+2.1)/5.36)**2-((y-8.06)/4.33)**2)
            tint *= .56+.44*smooth(pad(x,y)+.71)
            tint *= shade[j,i]*(1-.095*exp(-((r-5.2)/.49)**2))
            k = m.vert((x,y,height[j,i]),tint)
            if i and j:
                indices = [k-n-2,k-n-1,k,k-1]
                texels = [(u[index % (n+1)],v[index // (n+1)]) for index in indices]
                m.face(indices,None,texels,True)

    return m

