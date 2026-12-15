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


def weathered(rows):
    return [[V(p).lerp(V(row[(i+1)%len(row)]),t) for i,p in enumerate(row) for t in (.21,.79)] for row in rows]


def crag(m,p,w,h,tint,n=8,bank=None):
    slope,lean = rnd(-.27,.31),rnd(-.34,.3)
    angle = rnd(0,tau)
    around = [(angle+tau*(i+rnd(-.16,.16))/n,rnd(.85,1.19)) for i in range(n)]
    if bank:
        grade = bank(p[0],p[1])
        h *= .81+.116*sin(.64*p[0]+.41*p[1])
    start = len(m.points)
    with m.at(p):
        rows = []
        for z,r in [(-.58,1.31 if bank else .96),(.22,1.08),(.79,.86),(1,.5)]:
            row = []
            for a,k in around:
                x,y = r*k*cos(a),r*k*sin(a)
                u,v = w*(x+lean*z),w*y*.86
                rise = (z+slope*x+rnd(-.11,.09)*(.21 if z==1 else 1))*h
                if bank:
                    offset = bank(p[0]+u,p[1]+v)-grade
                    rise += min(.24*h,offset)*min(1,1.04-z)
                row.append((u,v,rise))
            rows.append(row)
        m.loft(weathered(rows) if w>1.17 else rows,[tint*.21,tint*.57,tint*1.13,tint*1.57],STONE,True,buried=True)
    if bank:
        lichen = rgb('86865a')
        for i in range(start,len(m.points)):
            x,y,z = m.points[i]
            rise = (z-bank(x,y))/w
            grain = sin(2.7*x+1.63*y)+.49*cos(3.91*y-1.83*x)
            top = smooth((rise+.16*grain-.29)*1.74)
            c = V(m.colors[i][:3]).lerp(lichen,.52*top)
            m.colors[i] = (*(c*(.47+.83*smooth((rise+.23)*1.84)+.09*grain)),1)


def rubble(m,x,y,z,r,color):
    angle = rnd(0,tau)
    n = choice([4,5,6])
    rim = []
    crown = []
    color = color.lerp(rgb('ae9c87'),.42)
    for i in range(n):
        a = angle+tau*i/n
        rim.append((cos(a)*r*rnd(.76,1.33),sin(a)*r*.81))
    if n==4 and r>.092:
        rim = [(.76*u+.24*rim[k][0],.76*v+.24*rim[k][1])
               for i,(u,v) in enumerate(rim) for k in ((i-1,(i+1)%n) if i%2 else (i,))]
        n = len(rim)
    shift = r*rnd(-.17,.17)
    lift = r*rnd(.19,.39)
    foot = []
    uv = []
    for u,v in rim:
        foot.append(m.vert((x+u,y+v,z-.12*r),color*.41))
        crown.append(m.vert((x+.67*u+shift,y+.62*v,z+lift+.079*u-.061*v),color*1.32))
        uv.append((.41+.156*u/r,.42+.156*v/r))
    m.face(crown,STONE,uv,True)
    for i in range(n):
        m.face((foot[i-1],foot[i],crown[i],crown[i-1]),STONE,[(.19,.46),(.28,.46),(.26,.53),(.21,.53)],True)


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


def spray(m,base,branch,side,dip,shade,twist):
    for sign in (-1,1):
        prev = None
        primary = sign*cos(twist)>0
        length = 1.07 if primary else .78+.16*sin(twist)
        for s in ((0,.55,1) if primary else (0,1)):
            axis = branch*(length*s)+sign*side*s*(.39+.17*sin(3*twist))
            center = base+axis-Z*dip*(s*(1-s)+.27*sign*s*cos(7*twist))
            roll = Z*(dip*(.29*sin(1.32*twist+4*s)+sign*.19))
            spread = side*(.85-.18*s)+roll
            light = shade*(.47+1.07*s)*(.93+.26*sign*sin(3.7*twist))
            row = [m.vert(center-spread,light*.77),m.vert(center+spread,light)]
            if prev:
                m.face((prev[0],row[0],row[1],prev[1]),PINE,[(0,last),(0,s),(1,s),(1,last)],True)
            prev,last = row,s


def fir(m,x,y,h,sapling=False,height=raised):
    p = V((x,y,height(x,y)-.43))
    phase = .43*x-.71*y
    vigor = .5+.5*cos(phase)
    h *= .859+.135*vigor
    lean = V((rnd(-.48,.48),rnd(-.34,.34),h))
    m.rod(p,p+lean,h*.027,bark,WOOD,8,.023,False)
    tone = choice([rgb('3b6349'),rgb('365945'),rgb('466953'),rgb('536f42')])*rnd(.86,1.16)
    sunlit = tone.lerp(rgb('a2b376'),.31+.26*vigor)
    taper = rnd(.204,.282)
    start = rnd(.108,.224)
    limbs = 24 if sapling else 56
    for j in range(limbs):
        t = j/limbs
        whorl = .019*sin(phase+7*tau*t)
        c = p+lean*(start+(1-start)*t+whorl)
        a = j*2.4+rnd(-.26,.32)+phase
        radius = h*taper*(1-t)**(.54+.18*vigor)*rnd(.79,1.19)
        u = V((cos(a),sin(a),0))*radius
        w = V((-sin(a),cos(a),0))*radius
        e = c+u+Z*radius*(rnd(-.42,-.04)+.22*t)
        b = c+Z*(.026*h+.31*radius)
        glow = max(0,-.76*cos(a)+.65*sin(a))*(.27+.73*t)
        shade = tone.lerp(sunlit,glow)*rnd(.79,1.21)*(.93+.58*t)
        for layer in range(1 if sapling else 3):
            turn = rnd(-.18,.18)+layer*2.09
            offset = w*sin(turn)+u*cos(turn)
            width = w*cos(turn)-u*sin(turn)
            fan = width*rnd(.39,.69)
            hang = radius*rnd(.29,.64)
            length = rnd(.87,1.36) if not layer else rnd(.63,.89)
            anchor = b+Z*radius*rnd(-.17,.143)
            light = shade*rnd(.86,1.21)
            spray(m,anchor,length*offset+Z*(e.z-anchor.z),fan,hang,light,a+layer)
            if sapling and (j%3==1 or j>20):
                spray(m,b,-.76*offset+Z*(c.z-b.z)-.21*fan,-fan*.88,hang,light*.89,a+2.42)


def rowan(m,x,y,h,height=raised,clusters=9):
    p = V((x,y,height(x,y)-.43))
    trunk = p+Z*h*.43
    m.rod(p,trunk,h*.047,bark,WOOD,9,h*.027,False)
    for i in range(9):
        a = 2.4*i
        d = V((cos(a),sin(a),0))
        b = p.lerp(trunk,rnd(.62,1))
        elbow = trunk+d*h*rnd(.07,.19)+Z*h*rnd(.049,.19)
        m.rod(b,elbow,h*.023,bark,WOOD,7,h*.013,False)
        for j in range(3):
            tip = elbow+d*h*rnd(.051,.221)+Z*h*rnd(.096,.3)
            if i==8:
                tip.z += h*.165
            tip.x += rnd(-.56,.56)
            m.rod(elbow,tip,h*.014,bark,WOOD,6,.021,False)
            color = choice([rgb('b0761c'),rgb('914622'),rgb('de9d2d'),rgb('967d32')])
            for k in range(clusters):
                center = tip+V((rnd(-1,1),rnd(-1,1),rnd(-.58,.56)))*h*.108
                tint = color*rnd(.6,1.19)*(1+(center.z-tip.z)*1.13)
                a = rnd(0,tau)
                e = V((cos(a),sin(a),rnd(-.81,.85)))
                w = V((-sin(a),cos(a),rnd(-.5,.5)))
                r = h*rnd(.06,.09)
                for t in range(7):
                    bearing = t*tau/7
                    radial = cos(bearing)*e+sin(bearing)*w
                    across = cos(bearing)*w-sin(bearing)*e
                    pos = center+r*(rnd(.36,.89)*radial+rnd(-.31,.39)*Z)
                    v = r*.48*radial
                    dx = r*.44*across
                    if t%2==0:
                        dx += Z*r*rnd(-.28,.28)
                        v += r*(e*rnd(-.19,.19)+w*rnd(-.19,.19)+Z*rnd(-.48,.39))
                    autumn = tint.lerp(rgb('d79c2d') if t%3 else rgb('993517'),.26)*rnd(.67,1.43)
                    spray = [(pos-v-dx,.61),(pos-v+dx,.93),(pos+v+dx,1.57),(pos+v-dx,1.29)]
                    m.face([m.vert(pt,autumn*strength) for pt,strength in spray],ROWAN,[(0,0),(1,0),(1,1),(0,1)],True)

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
    def __init__(self,height=raised):
        super().__init__('Boughs, grass, bell pull and banners')
        self.hanging = None
        self.height = height

    def attach(self,banners):
        self.cloth = len(self.points)
        self.shapes = banners.wind
        self.combine(banners)

    def finish(self):
        obj = super().finish()
        xyz = np.array(self.points,'f')
        x,y,z = xyz.T
        ground = np.array([self.height(float(a),float(b)) for a,b in np.round(xyz[:,:2],1)])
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


def shade_grid(meshes,axis,height_at):
    n = len(axis)-1
    height = np.array([[height_at(x,y) for x in axis] for y in axis])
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


def clay(x,y):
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
    return tint*(1-.095*exp(-((r-5.2)/.49)**2))


def ground(meshes,axis=None,height_at=raised,color=clay):
    m = Mesh('Worn clay and banks','Footwork')
    if axis is None:
        t = np.linspace(-1,1,157)
        axis = 19*t+5.9*t**5+12.1*t**13
    n = len(axis)-1
    axis,height,shade = shade_grid(meshes,axis,height_at)
    sample = np.linspace(0,1,65537)
    meters = coord(2*sample-1)
    u = np.interp(axis,meters,sample)
    v = np.interp(axis+1.1,meters,sample)
    for j,y in enumerate(axis):
        for i,x in enumerate(axis):
            tint = color(x,y)*shade[j,i]
            k = m.vert((x,y,height[j,i]),tint)
            if i and j:
                indices = [k-n-2,k-n-1,k,k-1]
                texels = [(u[index % (n+1)],v[index // (n+1)]) for index in indices]
                m.face(indices,None,texels,True)

    return m

