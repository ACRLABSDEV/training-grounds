import math
from mesh import Mesh, WOOD, IRON, STONE, choice, rnd, rot, rgb, sin, cos, tau
from lodge import Hangings, banner, belfry, shed, barrel, oak, ash, tar, bronze, iron, gold, slate
from land import block, basalt, flint, pale, rocktones
from basin import METRES, RADIUS, LANE, END, PIERS, BRAZIERS, BELL, SHED, WHEEL, height, tor


def post(m,x,y):
    high = rnd(1.22,1.45)
    m.rod((x,y,-.31),(x,y,high),.141,oak*rnd(.76,1.06),WOOD,8,.123)
    m.profile((x,y,high-.25),[(0,.137),(.138,.134)],iron,IRON,8,False,False)


def perimeter(m):
    outer = RADIUS+.147
    angle = math.pi-math.asin((LANE+.147)/outer)
    arc = [(outer*sin(t),outer*cos(t)) for t in (angle*(i/32-1) for i in range(65))]
    corner = -arc[0][1]
    path = list(arc)
    path.extend((LANE+.147,-corner-(END+.147-corner)*j/14) for j in range(1,15))
    path.extend(((LANE+.147)*(1-j/3),-END-.147) for j in range(1,7))
    path.extend((-LANE-.147,-END-.147+(END+.147-corner)*j/14) for j in range(1,14))
    for i,(x,y) in enumerate(path):
        post(m,x,y)
        for h in (.5,1.027):
            m.rod((*path[i-1],h),(x,y,h),.104,ash*rnd(.53,.83),WOOD,6,caps=False)
        if i%3==2:
            m.rod((*path[i-1],.42),(x,y,1.06),.078,oak,WOOD,5,caps=False)
    return [(x,y,.42,.69) for x,y in path]


def piers(m):
    radius = 1.5*METRES
    for i,(x,z) in enumerate(PIERS):
        with m.at((x*METRES,-z*METRES,0),rot(z=math.degrees(math.atan2(-x,-z)))):
            patina = rgb('45766e')
            layers = [(-.114,radius),(.174,radius),(.275,.688),(.412,.644),(1.37,.579),(1.53,.695),(1.66,.711),(1.726,.657)]
            stone = choice(rocktones)*.79
            m.profile((0,0,0),layers,[basalt*.31,basalt,stone*.75,stone*.94,stone*.59,stone,stone,pale*.56],STONE,24,False)
            for h,r in [(.31,.698),(1.36,.627),(1.601,.728)]:
                m.profile((0,0,h),[(-.047,r-.025),(-.02,r),(.031,r),(.069,r-.029)],[iron,bronze,bronze,gold],IRON,24,False,False)
            if i in BRAZIERS:
                m.profile((0,0,1.713),[(0,.36),(.041,.38),(.111,.483),(.15,.51)],[iron,bronze,iron,rgb('df5c18')],IRON,16,False)
                m.profile((0,0,1.934),[(0,.568),(.047,.579),(.069,.56),(.069,.514),(.003,.515)],[iron,bronze,gold,iron,iron],IRON,16,False,False)
                for j in range(8):
                    with m.at(rotation=rot(z=45*j)):
                        m.patch([(-.067,-.468,1.796),(.067,-.468,1.796),(.048,-.588,2.003),(-.048,-.588,2.003)],iron*.43,IRON)
            else:
                m.profile((0,0,1.713),[(0,.592),(.071,.586),(.166,.412),(.188,.286)],[bronze,patina,patina,gold],IRON,18)
                m.profile((0,0,1.884),[(0,.23),(.062,.241),(.11,.179),(.119,.067)],[iron,bronze,gold,patina],IRON,12)
            for j in range(4):
                with m.at(rotation=rot(z=90*j)):
                    m.patch([(-.226,-.619,1.29),(.226,-.619,1.29),(.226,-.659,.72),(0,-.673,.49)],patina,WOOD)
                    m.patch([(-.226,-.619,1.29),(0,-.673,.49),(-.226,-.659,.72)],patina,WOOD)
                    for side in [-1,1]:
                        m.rod((0,-.65,1.211),(.144*side,-.658,.969),.032,bronze,IRON,5)
                        m.rod((.144*side,-.658,.969),(0,-.677,.723),.03,gold,IRON,5)
                    if (j+i)%2:
                        m.rod((0,-.63,.969),(0,-.685,.969),.067,gold,IRON,8)


def barrel_stack(m,x,y,angle):
    with m.at((x,y,height(x,y)-.05),rot(z=angle)):
        barrel(m,(-.56,.09,0),1.19,.495)
        barrel(m,(.36,-.16,0),.85,.37)
        for j in range(3):
            m.rod((.93,.2+.21*j,.144),(.92,.21*j-.76,.15),.137,oak*rnd(.67,1.03),WOOD,8)


def spar(m,c,p,azimuth,width,length):
    with m.at(p,rot(z=azimuth)):
        h = length+1.46
        m.profile((0,0,-.21),[(0,.45),(.44,.45),(.69,.29),(.72,.247)],basalt,STONE,8,False)
        m.rod((0,0,.45),(0,0,h+.39),.14,oak,WOOD,9,.089)
        for z in [.62,.88,h-.35,h+.23]:
            m.profile((0,0,z),[(-.053,.153),(.051,.149)],bronze,IRON,9)
        m.profile((0,0,h+.29),[(0,.106),(.14,.189),(.46,.009)],bronze,IRON,8)
        banner(m,c,(0,-.19,h),width,length,azimuth*.38)


def millwheel():
    m = Mesh('Millwheel')
    for side in [-1,1]:
        x = .742*side
        for j in range(24):
            angle = tau*j/24
            next_angle = angle+tau/24
            for r,tone,w in [(3.41,tar,.29),(3.66,ash,.18)]:
                m.rod((x,r*sin(angle),r*cos(angle)),(x,r*sin(next_angle),r*cos(next_angle)),w,tone,WOOD,6)
            if j%2==0:
                m.beam((x,0,0),(x,3.6*sin(angle),3.6*cos(angle)),.236,.211,oak)
                m.rod((x,3.57*sin(angle),3.57*cos(angle)),(1.074*side,3.57*sin(angle),3.57*cos(angle)),.139,bronze,IRON,7)
        m.rod((x,0,0),(1.062*side,0,0),.665,oak,WOOD,12)
        m.rod((x,0,0),(1.106*side,0,0),.439,bronze,IRON,12)
    for j in range(24):
        with m.at(rotation=rot(x=j*15)):
            m.box((0,0,3.898),(1.92,.16,.681),oak*rnd(.82,1.27),WOOD,.031)
            m.rod((-.84,0,3.74),(.84,0,3.74),.122,ash,WOOD,7)
    wheel = m.finish()
    wheel.location = WHEEL
    return wheel


def mill(m,c):
    with m.at(WHEEL):
        m.rod((-2.41,0,0),(3.23,0,0),.241,iron,IRON,12)
        for x in [-1.86,1.88]:
            m.rod((x,0,-7),(x,0,.35),.333,tar,WOOD,8)
            for side in [-1,1]:
                m.beam((x,0,.08),(x,side*3.26,-4.97),.45,.41,oak)
        for y in [-5.87,5.71]:
            for x in [1.9,6.28]:
                m.box((x,y,-1.44),(.694,.71,11.43),oak)
            m.box((4.17,y,4.04),(5.56,.83,.51),tar)
            m.box((4.17,y,4.43),(5.56,.54,.27),ash)
            for x in [1.9,6.28]:
                m.beam((x,y,-1.6),(x,0,3.96),.275,.34,ash)
        for z in (1.1,4.07):
            m.beam((1.96,-6.15,z),(1.96,6.16,z),.53,.35,oak)
            m.beam((6.27,-6.15,z),(6.27,6.16,z),.53,.35,oak)
        for j in range(20):
            y = (j-9.5)*.562
            m.box((2.04,y,2.605),(.22,.558,2.65),oak*rnd(.72,1.27),WOOD)
        for side in [-1,1]:
            for j in range(8):
                u = (j+.5)/8
                with m.at((4.09+side*3.51*u,0,7.59-2.96*u+.36*u*u),rot(y=side*37)):
                    m.box((0,0,0),(.59,12.69,.22),slate*rnd(.71,.99),STONE,.037)
            for y in [-6.22,6.22]:
                m.beam((4.09,y,7.68),(4.09+side*3.56,y,4.93),.21,.29,bronze,IRON)
        m.rod((4.1,-6.52,7.61),(4.1,6.52,7.61),.19,iron,IRON,9)
    for side in [-1,1]:
        spar(m,c,(28.73,WHEEL[1]+side*6.51,height(28.73,WHEEL[1]+side*6.51)),90,1.24,2.58)


def millhouse(m):
    with m.at(WHEEL):
        for side in [-1,1]:
            y = 5.73*side
            block(m,(4.11,y*.88,-7.7),(4.22,1.78,6.43),basalt)
            m.patch([(1.89,y,4.46),(6.54,y,4.46),(6.54,y,5.9),(4.12,y,7.61)],ash,WOOD)
            m.patch([(1.89,y,4.47),(4.12,y,7.62),(1.89,y,5.88)],ash,WOOD)
            m.box((4.09,y,2.66),(4.36,.36,3),oak,WOOD)
            m.box((1.81,side*4.36,2.7),(.34,1.35,1.64),tar,WOOD)
            for j in [-1,1]:
                for k in [-1,1]:
                    m.patch([(1.63,side*4.36+j*a,2.7+k*b) for a,b in [(.07,.07),(.07,.67),(.52,.67),(.52,.07)]],
                            rgb('f8bc60')*rnd(1.16,2.42),IRON)
            m.beam((1.83,side*3.37,3.97),(1.83,side*.42,1.29),.28,.21,ash)
        m.box((1.62,0,4.25),(.44,12.34,.34),ash,WOOD)
        m.box((4.1,0,1.19),(4.21,11.3,.32),tar)
        block(m,(4.92,3.97,5.65),(1.22,1.43,3.07),basalt)
        block(m,(4.92,3.97,8.51),(1.55,1.76,.41),flint)
    for j in range(18):
        x = 28.96+.48*j
        z = (x-28.96)*.13+.07
        y = -.26+rnd(-.08,.06)
        edge = [(x+a,y+b,z) for a,b in [(-.232,-1.28),(.232,-1.28),(.232,1.26),(-.232,1.26)]]
        m.loft([[(u,v,w-.24) for u,v,w in edge],edge],oak*rnd(.73,1.26),WOOD)
    for y in (-1.38,.86):
        m.beam((29.1,y,.84),(37.61,y,1.95),.121,.144,ash)
        m.beam((29.1,y,-.22),(37.61,y,.89),.291,.322,tar)
        for i in range(5):
            x = 29.25+i*2.01
            m.rod((x,y,-6.7),(x,y,1.11+.262*i),.161,oak,WOOD,7,.136)
    barrel(m,(35.4,.41,.92),1.11,.416)


def crossing(m,outcrops):
    with m.at((1,-103,0),rot(z=7)):
        for j in range(-4,4):
            center = 9.22*(j+.5)
            for k in range(8):
                face = []
                for i in (k,k+1):
                    a = math.pi*i/8
                    x = center+3.72*cos(a)
                    face.extend([(x,5.01+4.39*sin(a)),(x,10.6)])
                m.loft([[(u,y,v) for u,v in [face[i] for i in (0,1,3,2)]] for y in (-1.31,1.31)],flint*.72,STONE)
        for j in [-4,2,4]:
            x = j*9.22
            m.profile((x,0,10.31),[(0,1.97),(3.83,2.16),(4.14,2.75),(4.42,2.76)],[basalt,flint,basalt,flint],STONE,8,False)
            m.profile((x,0,14.53),[(0,3.16),(.36,3.17),(2.87,.66),(4.11,.26)],[tar,slate,slate,bronze],STONE,8,False)
    with outcrops.at((1,-103,0),rot(z=7)):
        for side in [-1,1]:
            for j in range(9):
                x = side*(42.28+2.26*j)
                y = rnd(-3.8,6.97)
                h = (16.3-j*.92)*rnd(.78,1.31)
                tor(outcrops,(x,y,-3.1),rnd(5.13,10.21),h)


def aqueduct(m):
    with m.at((1,-103,0),rot(z=7)):
        for j in range(-4,5):
            x = j*9.22
            m.profile((x,0,-6.8),[(0,2.77),(5.13,1.96),(5.84,1.69),(11.05,1.38),(11.68,1.71),(12.09,1.71)],
                      [basalt*.32,basalt,flint*.58,basalt*.96,flint*.81,flint],STONE,8,False)
            m.box((x,0,8.81),(2.37,3.6,7.29),basalt,STONE,.12)
            m.box((x,0,12.35),(2.42,3.85,.44),flint,STONE)
            if j==4:
                continue
            m.box((x+4.61,0,11.25),(9.24,3.28,1.89),basalt*.82,STONE)
            m.box((x+4.61,0,11.98),(9.22,3.52,.51),flint*.81,STONE)
            for k in range(13):
                a,b = math.pi*k/13,math.pi*(k+1)/13
                face = []
                tint = choice(rocktones)*rnd(.43,.89)
                for radius in [3.51,4.84]:
                    r = radius+.42 if k==6 else radius
                    face += [(x+4.61+r*cos(t),5.03+1.24*r*sin(t)) for t in (a,b)]
                m.loft([[(u,y,v) for u,v in [face[i] for i in [0,1,3,2]]] for y in (-1.83,1.83)],tint,STONE)


def scaffold(m,c):
    with m.at((-27.5,-16,0),rot(z=120)):
        for u in (-3.43,3.43):
            block(m,(u,0,-.44),(2.8,2.31,1.29),flint)
            for v in [-.72,.72]:
                m.box((u,v,3.48),(.43,.51,6.38),oak,WOOD,.06)
                m.beam((u,v,4.05),(u*.43,v,6.19),.28,.39,ash)
                m.box((u,v,5.33),(.52,.58,.39),bronze,IRON)
        for v in [-.71,.71]:
            m.box((0,v,6.34),(9.37,.55,.49),tar)
            m.box((0,v,6.83),(9.76,.63,.32),ash)
        for j in range(21):
            m.box(((j-10)*.48,0,7.04+.007*(j-10)**2),(.476,2.68,.24),slate,STONE)
        for i in (-1,1):
            banner(m,c,(3.43*i,-1.06,5.97),1.31,3.99,1.82*i)
        for j in range(9):
            width = 3.36-.172*j
            block(m,(0,1.2+j*.52,-.44+j*.26),(2*width,.71,.77),choice(rocktones)*.72)


def landing(m):
    with m.at((-27.5,-16,0),rot(z=120)):
        m.box((0,7.75,-.34),(5.12,4.48,5.43),basalt,STONE,.13)
        block(m,(0,7.77,2.27),(5.36,4.68,.39),flint)
        for side in [-1,1]:
            for j in range(3):
                x = side*(3.3-.39*j)
                z = .18+.79*j
                m.profile((x,1.47+1.56*j,-1.11),[(0,.43),(1.68+z,.34),(1.77+z,.43),(1.94+z,.41)],
                          [basalt,flint,basalt,pale],STONE,8,False)
                m.profile((x,1.47+1.56*j,.83+z),[(0,.36),(.28,.19),(.43,.05)],bronze,IRON,8,False)
        m.profile((0,7.75,2.55),[(0,1.39),(.41,1.21),(.52,.76),(1.29,.64),(1.46,1)],flint,STONE,8,False)
        with m.at((0,7.75,5.14),rot(x=90)):
            for i in range(16):
                a,b = math.pi*i/8,math.pi*(i+1)/8
                m.rod((cos(a)*1.38,sin(a)*1.38,0),(cos(b)*1.38,sin(b)*1.38,0),.126,bronze,IRON,6)
                if i%2: continue
                p,q = (1.71,.49) if i%4==0 else (1.15,.36)
                m.patch([(0,0,0),(q*sin(a),-q*cos(a),0),(p*cos(a),p*sin(a),0),(-q*sin(a),q*cos(a),0)],gold,IRON)
            m.profile((0,0,-.15),[(0,.46),(.31,.46),(.53,.25)],[bronze,iron,gold],IRON,12)


def buildings(plants):
    m = Mesh('Belfry and practice shelter')
    c = Hangings()
    with m.at((*BELL[:2],0),rot(z=BELL[2])):
        belfry(m,c,plants)
    with m.at((*SHED[:2],0),rot(z=SHED[2])):
        shed(m,c)
    barrel_stack(m,-14.02,26.93,18)
    barrel_stack(m,14.37,24.28,-34)
    barrel_stack(m,-23.5,-19.5,113)
    scaffold(m,c)
    for side in [-1,1]:
        spar(m,c,(side*7.71,-27.34,0),-side*113,1.49,3.14)
    mill(m,c)
    aqueduct(m)
    return m,c
