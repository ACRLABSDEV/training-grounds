import math
import random
import numpy as np
from mesh import V, STONE, PINE, GRASS, Z, choice, rnd, rot, rgb, sin, cos, tau, hypot, exp
from paint import verge
from land import smooth, broadleaf, fir, rowan, ground, crag, rubble, rocktones, moss, weathered

METRES = 2.32/4.5
RADIUS = 50*METRES
LANE = 12*METRES
END = 110*METRES
PIERS = [(-34,-22),(-8,-43),(27,-32),(42,8),(21,36),(-38,20)]
BRAZIERS = (0,2)
BELL = (-18.15,25.85,31.5)
SHED = (18.4,24.1,-37.36)
WHEEL = (34.6,-6.4,1.37)
ROWANS = [(-23.4,21.4,6.3),(23.8,19.6,6.8),(-25.4,-22.8,5.3),(16.3,-24.9,5.1),(-11.1,-48.2,6.4),
          (-11.86,27.7,4.8),(12.45,27.96,5.6)]


def space(x,y):
    return min(hypot(x,y)-RADIUS,max(abs(x)-LANE,y,-y-END))


def pad(x,y):
    return min(hypot(x-a,y-b) for a,b,_ in [BELL,SHED,(-27.5,-16,0)])-5


def height(x,y):
    gap = space(x,y)
    level = 3.33 if y < -20 else 2.29
    if gap < level:
        return 0
    r = hypot(x,y)
    first = sin(.216*x+.067*y)+.66*sin(.189*y-.123*x)+.48*cos(.412*x-.097*y)
    flank = .74*cos(.413*y+.37*x)+.48*cos(.781*y-.67*x)+.27*sin(1.66*x+.55*y)
    shelf = 1.3+1.63*first+.58*flank
    ridge = 2.56+2.72*first+1.81*sin(.163*x+.093*y)+1.29*flank
    val = shelf+(ridge-shelf)*smooth((gap-13)/24)
    val *= 1-.68*smooth((y-19)/14)*(1-smooth((abs(x)-12)/26))
    val *= 1-smooth((r-68)/37)
    val -= 6.3*smooth((r-84)/19)
    bay = smooth((x-19)/17)*smooth((22-abs(y+5))/11)*(1-smooth((x-67)/26))
    at_mill = smooth((x-28)/5)*smooth((11-abs(y+6.4))/3)
    water = max(bay,at_mill)
    val = val*(1-water)-6.9*water
    lane = hypot(max(abs(x)-LANE,0),max(-y-END,0))
    if y< -15:
        val = min(val,.16*lane)
    bank = (.85+.37*first+.18*flank)*exp(-((gap-7.1)/4.41)**2)
    return (val+bank*(1-water))*smooth((gap-level)/4.45)*smooth(pad(x,y)/3.75)


def pasture(x,y):
    return smooth((verge(x,y)+.12)/1.14)*smooth((pad(x,y)+2.72)/2.39)


def clay(x,y):
    r = hypot(x,y)
    rough = .5*sin(.49*x+.32*y)+.31*sin(.96*y-.75*x)+.19*sin(3.6*x+.39*y)
    overgrown = smooth((space(x,y)+.52)/2.8)
    tint = V((.91,.883,.851)).lerp(V((.48,.61,.77)),.61*overgrown)
    tint *= 1-.19*smooth((r-3.91)/4.15)
    tint *= 1-.18*smooth((r-8.8)/10.6)
    tint *= 1-.11*smooth((r-21.3)/13.1)
    tint *= 1-.19*exp(-((r-5.24)/.45)**2)
    tint *= 1-.14*overgrown+.15*rough*smooth((r-3.74)/5.17)
    tint = tint.lerp(V((.93,.99,.72))*(.78+.22*rough),overgrown)
    for a,b in PIERS:
        dist = hypot(x-a*METRES,y+b*METRES)
        if dist<2.5:
            tint *= .36+.64*smooth((dist-.45)/1.5)
    return tint


def terrace(meshes):
    t = np.linspace(-1,1,107)
    return ground(meshes,22*t+32*t**3+50*t**9,height,clay)


def shade_stone():
    return choice(rocktones)*rnd(.37,.83)


def tor(m,p,w,h):
    tint = choice([rgb('847776'),rgb('716e74'),rgb('727d8b'),rgb('7b8487')])*rnd(.72,1.11)
    bedding = sin(.53*p[0]+.29*p[1])
    ledge = .42+.15*bedding
    n = 10
    perimeter = [(tau*(i+rnd(-.17,.17))/n,rnd(.77,1.17)) for i in range(n)]
    lean = rnd(-.29,.37)
    tilt = rnd(-.29,.41)
    with m.at(p,rot(z=rnd(-35,35))):
        rows = []
        for k,s in [(-.73,.92),(.18,.99),(ledge,.93),(ledge+.081,.81),(.77,.72),(.93,.53),(1,.24)]:
            ring = []
            for a,radius in perimeter:
                joint = cos(3*a+2.1*bedding)
                radius *= s*rnd(.94,1.06)*(1+.105*joint*k)
                x,y = cos(a)*radius,sin(a)*radius
                cut = .067*joint+.039*sin(2*a-bedding)
                lift = k+.72*tilt*x+(cut+rnd(-.028,.028))*(.23 if k==1 else 1)
                ring.append((w*(x+.58*lean*k),w*(y-.35*lean*k)*.86,h*lift))
            rows.append(ring)
        grasses = tint.lerp(rgb('a2a168') if bedding > 0 else rgb('63886d'),rnd(.32,.76))
        seam = tint.lerp(rgb('c7ae89'),.23+.11*bedding)
        if hypot(p[0],p[1])<49 and w>5.03:
            rows = weathered(rows)
        m.loft(rows,[tint*.23,tint*.69,tint*.61,seam*1.09,tint*.93,tint*1.18,grasses*1.28],STONE,True,buried=True)


def boulders(m):
    scree = []
    for a in (-1.71,-1.36,-.59,-.07,.28,1.05,2.22,2.52,3.66,4.37):
        center = rnd(39,49)
        for k in range(7):
            t = a+rnd(-.21,.21)
            r = center+rnd(-3.1,6)
            x,y = r*sin(t),r*cos(t)
            z = height(x,y)
            w = rnd(3.33,6.72)
            if space(x,y)<1.64*w+.59 or pad(x,y)<w or z<-2.8:
                continue
            lift = rnd(4.49,9.58)
            lift *= 1-.69*smooth((y-19)/13)*(1-smooth((abs(x)-14)/25))
            if y < -15:
                lift = min(lift,.31*(abs(x)-w-LANE)-z+1.12)
                if lift<2:
                    continue
            tor(m,(x,y,z-1.27),w,lift)
    for a in (1.33,1.58,1.87):
        for _ in range(8):
            t = a+rnd(-.17,.17)
            r = rnd(71,96)
            tor(m,(r*sin(t),r*cos(t),-3.4),rnd(3.1,7.9),rnd(2.63,7.89))
    for j in range(72):
        a = j*tau/72+rnd(-.053,.053)
        r = rnd(28.8,35)
        x,y = r*sin(a),r*cos(a)
        if y < -21 and abs(x)<12 or x>26 and -15<y<4 or pad(x,y)<1.92:
            continue
        for k in range(5):
            xx,yy = x+rnd(-2.7,2.7),y+rnd(-1.93,1.93)
            w = rnd(.52,2.08)/(1+.33*k)
            if space(xx,yy)<1.62*w+.26 or pad(xx,yy)<1.47*w:
                continue
            high = rnd(1.06,1.99)*w
            grade = height(xx,yy)
            crag(m,(xx,yy,grade-.39*w),w,high,shade_stone(),6,height)
            if w>.88 and grade>.64 and yy>5 and xx<-8:
                scree.append((xx,yy,w))
    for side in (-1,1):
        for j in range(43):
            x,y = side*rnd(8,14),rnd(-59,-27)
            w = rnd(.37,1.58)
            if space(x,y)<1.7*w:
                continue
            crag(m,(x,y,height(x,y)-.27*w),w,w*rnd(.86,1.87),shade_stone(),6,height)
    state = random.getstate()
    random.seed(1379)
    for x,y,w in scree:
        for j in range(6):
            a = rnd(-1.55,.56)
            u,v = x+w*cos(a)*rnd(.74,1.24),y+w*sin(a)*rnd(.84,1.36)
            r = w*rnd(.137,.47)
            if space(u,v)>2*r+.6:
                crag(m,(u,v,height(u,v)-r*.31),r,1.36*r,shade_stone(),5,height)
    random.setstate(state)


def paving(m):
    chips = random.Random(478)
    contacts = []
    for ring,n in [(5.19,52),(18.3,124)]:
        for i in range(n):
            a = i*tau/n
            if rnd(0,1)<(.34 if n==52 else .79):
                continue
            r = ring+rnd(-.086,.086)
            w = rnd(.185,.29)
            d = rnd(.11,.31)
            h = rnd(.018,.038)
            if n==124:
                w *= 1.33
                d *= 1.38
            contacts.append((r*sin(a),r*cos(a),min(w,d)*1.36,.47))
            with m.at((r*sin(a),r*cos(a),0),rot(z=-math.degrees(a)+rnd(-12,12))):
                edges = []
                for j in range(10):
                    t = tau*(j+chips.uniform(-.24,.24))/10
                    rim = chips.uniform(.84,1.15)/max(abs(cos(t)),abs(sin(t)))**.64
                    edges.append((w*rim*cos(t),d*rim*sin(t),h*chips.uniform(.6,1.23)))
                tone = shade_stone().lerp(rgb('987d62'),.32)
                m.loft([[(x*k,y*k,z*t) for x,y,z in edges] for t,k in [(-1,1),(.45,.96),(1,.79)]],
                       [tone*.26,tone*.83,tone*1.34],STONE,buried=True)
    for side in (-1,1):
        for i in range(56):
            y = -17.1-.699*i
            x = side*(3.47+.24*sin(y*.51)+rnd(-.09,.074))
            if rnd(0,1)<.28:
                continue
            with m.at((x,y,0),rot(z=rnd(-13,13))):
                w = rnd(.24,.44)
                contacts.append((x,y,.27,.47))
                edge = [(-.21,-w*.9),(.13,-w),(.18,-w*.67),(.19,w*.71),(-.17,w),(-.18,w*.46)]
                stone = shade_stone()*.51
                m.loft([[(u*k,v*k,z) for u,v in edge] for z,k in [(-.038,1),(.021,.86)]],[stone*.3,stone],STONE,buried=True)
    for j in range(116):
        angle = rnd(0,tau)
        r = rnd(9.2,29)
        for i in range(5):
            x,y = r*sin(angle)+rnd(-.58,.51),r*cos(angle)+rnd(-.61,.61)
            size = rnd(.032,.155)/(1+.34*i)
            rubble(m,x,y,height(x,y)-.023*size,size,shade_stone()*.78)
            contacts.append((x,y,1.21*size,.47))

    return contacts+verge_details(m)


def sedge(m,x,y,z,h):
    tint = choice([rgb('a8b751'),rgb('87a247'),rgb('8bb078'),rgb('d4ac56'),rgb('95ab52')])
    for j in range(8):
        a = 2.4*j+rnd(-.51,.48)
        reach = h*rnd(.57,1.19)
        blade = V((cos(a),sin(a),0))*reach
        w = V((-sin(a),cos(a),0))*rnd(.06,.17)*h
        foot = V((x+rnd(-.104,.104),y+rnd(-.12,.12),z-.022))
        mid = foot+blade*.35+Z*reach*.63
        tip = mid+blade*rnd(.27,.94)+Z*reach*rnd(-.17,.57)
        u = m.vert(foot-w,tint*.11)
        v = m.vert(foot+w,tint*.21)
        l = m.vert(mid-w*.58,tint*.84)
        r = m.vert(mid+w*.58,tint*1.15)
        t = m.vert(tip,tint.lerp(rgb('ffe990'),rnd(.09,.63))*1.24)
        m.face([u,v,r,l],STONE,[(.31,.1),(.34,.1),(.34,.2),(.31,.2)],True)
        m.face([l,r,t],STONE,[(.31,.2),(.34,.2),(.325,.3)],True)


def flagstone(m,x,y,w):
    n = 7
    tilt = rnd(-.16,.21)
    angle = rnd(0,tau)
    shape = []
    for j in range(n):
        a = angle+tau*(j+rnd(-.22,.22))/n
        u,v = cos(a)*rnd(.75,1.19),sin(a)*rnd(.59,.87)
        shape.append((u*w,v*w,w*(rnd(.21,.34)+tilt*u)))
    tint = choice([rgb('757376'),rgb('6a727e'),rgb('88796c'),rgb('8c8373')])
    with m.at((x,y,0),rot(z=rnd(0,360))):
        m.loft([[(u*s,v*s,t*h) for u,v,h in shape] for s,t in [(1,-.41),(.94,.48),(.74,1)]],
               [tint*.21,tint*.72,tint*1.3],STONE,True,buried=True)


def verge_details(m):
    state = random.getstate()
    random.seed(7171)
    stones = []
    roots = []
    gravel = []
    def plant(kind,x,y,h):
        start = len(m.points)
        kind(m,x,y,0,h)
        roots.append((x,y,h,start,len(m.points)))
    def slab(x,y,w):
        flagstone(m,x,y,w)
        stones.append((x,y,w))
    for i in range(306):
        a = rnd(0,tau)
        r = rnd(5.42,11.64)
        x,y = r*cos(a),r*sin(a)
        if i%3==0:
            x,y = choice([-1,1])*rnd(1.32,4.88),rnd(-12.9,-6.67)
        edge = verge(x,y)
        if edge<-.26 or edge>rnd(.66,2.51):
            continue
        size = 0
        if i%4==0:
            size = rnd(.21,.54)
            slab(x,y,size)
            slab(x+size*.84,y+size*.48,size*rnd(.33,.72))
            for j in range(6):
                px,py = x+size*rnd(-1.59,1.41),y+size*rnd(-1.57,1.67)
                chip = rnd(.042,.126)
                rubble(m,px,py,0,chip,shade_stone())
                gravel.append((px,py,1.24*chip,.61))
        plant(sedge,x-.18-.92*size,y+.11+.37*size,rnd(.135,.296))
        if i%3:
            plant(sedge,x+.16+.47*size,y-.055-1.04*size,rnd(.094,.23))
        if i%5==0:
            plant(broadleaf,x+.19,y+.19+1.1*size,rnd(.24,.38))
    for i in range(229):
        a = rnd(0,tau)
        r = rnd(6.4,15.8)
        x,y = r*cos(a),r*sin(a)
        if verge(x,y)<.09:
            continue
        size = rnd(.12,.25)
        for j in range(4):
            u,v = x+rnd(-.47,.42),y+rnd(-.39,.36)
            plant(grass,u,v,size*rnd(.58,1.27))
        if i%13==0:
            flowers(m,x,y,0)
    for i in range(77):
        a = rnd(0,tau)
        radius = rnd(5.26,6.72)
        x,y = radius*cos(a),radius*sin(a)
        for j in range(3):
            px,py = x+rnd(-.33,.33),y+rnd(-.31,.31)
            chip = rnd(.028,.096)
            rubble(m,px,py,0,chip,shade_stone())
            gravel.append((px,py,1.24*chip,.61))
        for j in range(3):
            p = x+rnd(-.31,.31),y+rnd(-.38,.41)
            w = rnd(.031,.071)
            with m.at((*p,.008),rot(z=rnd(0,360))):
                m.patch([(-w,0,0),(0,-w*.52,.009),(w,0,.003),(.14*w,.36*w,0)],
                        choice([rgb('dfa846'),rgb('bd742e'),rgb('af5122')]),STONE)
    random.setstate(state)
    contacts = gravel+[(x,y,1.07*w+.06,.68) for x,y,w in stones]
    for x,y,h,start,end in roots:
        a,b = x,y
        for u,v,w in stones:
            d = hypot(a-u,b-v)
            margin = w+.115+.27*h
            if 0<d<margin:
                a,b = u+(a-u)*margin/d,v+(b-v)*margin/d
        if a!=x or b!=y:
            shift = V((a-x,b-y,0))
            for j in range(start,end):
                m.points[j] += shift
        contacts.append((a,b,.091+.48*h,.32))
    return contacts


def flowers(m,x,y,z):
    tone = choice([rgb('d8b9ff'),rgb('b7a9ff'),rgb('f9bc40'),rgb('f3d484')])
    for j in range(4):
        p = V((x+rnd(-.33,.33),y+rnd(-.24,.24),z-.046))
        q = p+V((rnd(-.13,.14),rnd(-.15,.15),rnd(.32,.51)))
        w = V((.014,.004,0))
        m.patch([p-w,p+w,q+w*.38,q-w*.38],moss)
        for k in range(5):
            a = tau*k/5
            d = V((cos(a),sin(a),.62))*.068
            w = V((-sin(a),cos(a),0))*.03
            m.patch([q,q+d*.62-w,q+d,q+d*.63+w],tone*rnd(.86,1.34))


def copse(m,x,y,h):
    z = height(x,y)-1.14
    if z< -4.6:
        return
    tone = choice([rgb('365b4b'),rgb('3d715e'),rgb('506c48'),rgb('3c5d55')])*rnd(.86,1.18)
    lean = rnd(-.094,.091)
    phase = .31*x-.23*y
    crown = .5+.5*sin(phase*2.67)
    breadth = 1+.27*sin(phase*3.18)
    h *= .89+.1*cos(phase)
    for j in range(5):
        level = j*.162+.117+.025*cos(phase+j*3.8)
        wide = (.266-j*.041)*h*breadth
        top = level+.388-.024*j-.046*crown
        sway = .018*sin(phase+j*1.71)
        needle = tone.lerp(rgb('a3a25c'),.16*crown*j*.25)
        base = V((x+(lean*top+sway)*h,y+sway*h,z+top*h))
        spin = 2.39*j+phase+rnd(-.33,.33)
        for i in range(4):
            angle = tau*i/4+spin+rnd(-.18,.18)
            ray = V((cos(angle),sin(angle),0))
            width = V((-sin(angle),cos(angle),0))*wide*rnd(.7,1.04)
            tip = base+ray*wide*rnd(.79,1.26)-Z*h*(top-level+rnd(-.051,.063))
            roll = Z*wide*rnd(-.46,.46)
            twist = ray*wide*rnd(-.39,.39)
            glint = max(0,.65*sin(angle)-.76*cos(angle))
            hue = needle*rnd(.79,1.18)*(.96+.39*glint+.09*j)
            fan = width*rnd(.79,1.06)
            points = [(base-width,.44),(tip-fan+roll-twist,1),(tip+fan-roll+twist,1.19),(base+width,.72)]
            m.face([m.vert(p,hue*k) for p,k in points],PINE,[(0,0),(0,1),(1,1),(1,0)],True)


def forest(m):
    for j in range(61):
        angle = rnd(0,tau)
        r = rnd(43.8,84)
        for _ in range(5+j%5):
            a,b = r+rnd(-5,6),angle+rnd(-.17,.17)
            x,y = a*sin(b),a*cos(b)
            if space(x,y)>10 and not (y<-17 and abs(x)<24):
                copse(m,x,y,rnd(3.71,7.58))


def grass(m,x,y,z,size):
    tone = choice([rgb('84aa48'),rgb('94a249'),rgb('a09746'),rgb('78903d'),rgb('698f5e')])
    for j in range(5):
        a = 2.4*j+rnd(-.58,.58)
        p = V((x+rnd(-.11,.11),y+rnd(-.11,.11),z-.034))
        v = V((cos(a),sin(a),0))
        w = V((-sin(a),cos(a),0))*size*rnd(.071,.124)
        tip = p+size*(v*rnd(.48,1.22)+Z*rnd(.32,1.21))
        mid = p.lerp(tip,.61)+Z*(.17*size)
        left = m.vert(p-w,tone*.21)
        right = m.vert(p+w,tone*.18)
        knee = m.vert(mid+w*.66,tone)
        point = m.vert(tip,tone*rnd(1.29,2.07))
        m.face([left,right,knee,point],STONE,[(.09,.18),(.16,.21),(.23,.63),(.19,.84)],True)


def tussocks(m):
    rng = random.Random(1630)
    between = rng.uniform
    tones = [rgb(c) for c in ('9da953','adb064','8f9f59','839e65','aba255')]
    for i in range(3720):
        a = between(0,tau)
        r = between(6,14) if i<1480 else between(14,26)
        bank = i>=2710
        if bank:
            r = between(28.5,35)
        x,y = r*cos(a),r*sin(a)
        if verge(x,y)<between(.12,1.14) or pad(x,y)<.65 or bank and height(x,y)<.08:
            continue
        regrowth = .5+.28*sin(2.71*x+1.37*y)+.22*cos(3.03*y-1.48*x)
        h = (.14+.121*regrowth)*between(.73,1.31)*(1+.67*smooth((r-9)/10)) if not bank else between(.41,.68)
        tone = rng.choice(tones)*between(.84,1.16)
        phase = between(0,tau)
        for j in range(2+int(regrowth>.62)):
            u,v = x+between(-.32,.32),y+between(-.31,.31)
            p = V((u,v,height(u,v)-(.21 if bank else .013)))
            angle = phase+2.28*j
            w = V((cos(angle),sin(angle),0))*h*between(1.02,1.46)
            top = p+V((-w.y,w.x,0))*between(-.38,.46)+Z*h*between(.87,1.21)
            foot = w*(.63 if bank else .91)
            if bank:
                foot.z = .5*(height(u+foot.x,v+foot.y)-height(u-foot.x,v-foot.y))
            ids = [m.vert(p-foot,tone*.06),m.vert(p+foot,tone*.085),m.vert(top+w,tone*1.47),m.vert(top-w,tone*1.37)]
            flip = (i+j)%2
            m.face(ids,GRASS,[(flip,0),(1-flip,0),(1-flip,1),(flip,1)])


def meadow(m):
    for j in range(374):
        a,r = rnd(0,tau),rnd(10.3,30.2)
        x,y = (r*sin(a),r*cos(a)) if j%6 else (choice([-1,1])*rnd(3.4,9.27),rnd(-57,-26))
        if pasture(x,y)<rnd(.24,.85) or pad(x,y)<.16:
            continue
        wear = .65+.35*smooth((hypot(x,y)-19.75)/3.71)
        size = rnd(.27,.45)*wear
        for k in range(4):
            u,v = x+rnd(-.59,.66),y+rnd(-.58,.61)
            z = height(u,v)
            if k==1 and j%5==1:
                broadleaf(m,u,v,z,size*1.27)
            else:
                grass(m,u,v,z,size)
        if j%5==2:
            flowers(m,x,y,height(x,y))
    for x,y,h in ROWANS:
        rowan(m,x,y,h,height,6 if h>5.5 else 5)
    for i in range(48):
        a = tau*i/48+rnd(-.051,.051)
        r = rnd(31.7,42.1)
        x,y = r*sin(a),r*cos(a)
        if space(x,y)<4 or pad(x,y)<1.36 or x>25 and -17<y<4 or y<-17 and abs(x)<18:
            continue
        size = rnd(4.31,7.45) if r<36 else rnd(6.63,10.19)
        fir(m,x,y,size,i%6!=1,height)
    for x,y in [(-35,5),(-32,1),(-25,32),(-22,36),(9,37),(6,40),(28,31),(39,14),(32,-23),(-36,-24),(-29,-28),(-31,-21)]:
        fir(m,x,y,rnd(7.9,10.63)*(.68 if y>30 and abs(x)<15 else 1),True,height)
    for x,y in [(-14.4,-36),(16.5,-48),(-16.9,-51),(17.6,-56),(15.6,-57.2),(-13.71,-57.6)]:
        fir(m,x,y,rnd(3.61,5.29),True,height)
