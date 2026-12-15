from mesh import *
from land import block,flint,pale,basalt,raised,rocktones,bark,site

oak = rgb('925435')
ash = rgb('bc8150')
tar = rgb('493032')
slate = rgb('48576c')
iron = rgb('58606a')
steel = rgb('adb8b7')
bronze = rgb('c78039')
gold = rgb('edba65')
rope = rgb('cca573')
black = rgb('33252a')


def rivet(m,x,y,z,r=.047,metal=steel):
    m.rod((x,y+.019,z),(x,y-.034,z),r,metal,IRON,8,r*.68)


def hooped(m,x,y,z,w,d,t=.166):
    m.box((x,y,z),(w+.046,d+.051,t),iron,IRON,.014)
    for k in [-1,1]:
        rivet(m,x+k*w*.3,y-d*.5-.033,z,min(.048,t*.27),bronze)


def bracket(m,x,y,z,s):
    m.beam((x,y,z-1.48),(x-1.38*s,y,z-.04),.29,.24,oak,bevel=.031)
    m.beam((x,y-.05,z-1.32),(x-.59*s,y-.05,z-.05),.16,.29,ash)
    for t in [.2,.76]:
        rivet(m,x-1.36*s*t,y-.143,z-1.45*(1-t),.068,iron)


def banner(m,cloth,p,width,length,phase):
    m.rod((p[0]-.71*width,p[1],p[2]),(p[0]+.71*width,p[1],p[2]),.064,ash,WOOD,12)
    for k in [-1,1]:
        x = p[0]+k*.705*width
        m.rod((x-k*.1,p[1],p[2]),(x+.079*k,p[1],p[2]),.097,bronze,IRON,10,.058)
    with cloth.at(rotation=m.M),cloth.at(p):
        for j in range(17):
            v = j/16
            row = []
            for i in range(25):
                u = i/24
                fold = sin(17*u+phase-1.9*v)+.44*sin(34*u+v*3)+.17*sin(58*u+phase)
                tip = .11*abs(2*u-1)**2+.095*max(0,1-abs(u-.49)*19)
                fray = tip+.048*(.5+.5*sin(52*u+phase))**8
                point = ((u-.5)*width+.14*v*v*width,-.086-(.033+.066*v)*fold-.132*v*v-.087*sin(5*v),.013-length*(v-v**6*fray)-.038*sin(4*pi*u)**2)
                row.append(cloth.vert(point,V((1,.98,.93))*(.77-.116*fold+.19*v)))
                for idx,sign in enumerate((1,-1)):
                    gust = sin(6*v+3*u+phase+idx*2.1)
                    displacement = V(((sign*.115+.037*gust)*v**2,-(.041+.114*gust)*v**1.67,(.018+.026*gust)*v**3))
                    cloth.wind[idx].append(cloth.M@(V(point)+displacement))
                if i and j:
                    lo,hi = u-1/24,v-1/16
                    cloth.face([prev[i-1],row[i-1],row[i],prev[i]],4,[(lo,1-hi),(lo,1-v),(u,1-v),(u,1-hi)],True)
            prev = row
    for i in range(5):
        x = p[0]+(i-2)*width*.236
        m.box((x,p[1]-.061,p[2]-.048),(.067,.144,.238),rope,WOOD,.011)
        rivet(m,x,p[1]-.156,p[2]-.095,.024,bronze)


def roof(m):
    for y in [-1.88,-.98,.06,.89,1.78]:
        for s in [-1,1]:
            m.beam((s*3.6,y,5.52),(0,y,8.24),.23,.23,tar)
    for s in [-1,1]:
        for i in range(9):
            u = (i+.5)/9
            x = 3.69*u
            z = 8.43-3.05*u+.41*u*u
            slope = s*math.degrees(math.atan((3.05-.82*u)/3.69))
            with m.at((s*x,0,z),rot(y=slope)):
                m.beam((0,-2.07,-.06),(0,2.06,-.06),.59,.129,tar)
                for j in range(12):
                    y = (j-5.5)*.355+(.05 if i%2==0 else -.056)
                    with m.at((s*rnd(-.023,.023),y,.046),rot(y=s*6)):
                        w = rnd(.301,.36)
                        b = .17
                        ring = [(-w,-b),(w-.05,-b),(w,-b+.045),(w,b-.043),(w-.06,b),(-w,b)]
                        tint = slate*rnd(.63,1.34)
                        m.loft([[(a,b,z) for a,b in ring] for z in (-.031,.029)],[tint*.48,tint],STONE)
        for y in [-2.16,2.16]:
            m.beam((0,y,8.47),(s*3.83,y,5.73),.256,.221,oak)
            m.beam((0,y-.03,8.47),(s*3.83,y-.03,5.73),.084,.26,bronze,IRON)
            m.beam((3.28*s,y,6.1),(s*4.12,y,5.98),.19,.24,tar)
            m.beam((s*3.86,y,5.94),(s*4.24,y,6.31),.173,.208,bronze,IRON)
    m.rod((0,-2.36,8.48),(0,2.3,8.48),.184,iron,IRON,10)
    for y in (-2.15,2.15):
        m.profile((0,y,8.39),[(0,.26),(.24,.22),(.34,.153),(.53,.243),(.82,.034)],bronze,IRON,8)


def bell(m,plants):
    patina = rgb('42756b')
    m.beam((-1.82,-.02,5.44),(1.82,-.02,5.44),.38,.42,oak)
    for x in (-1.55,1.55):
        m.beam((x,0,5.48),(x,0,7.08),.227,.32,tar)
        hooped(m,x,0,5.46,.25,.44)
    for x in (-.31,0,.31):
        m.rod((x,0,4.81),(x,0,5.58),.094,iron,IRON,10)
    profile = [(1.92,1.3),(2.06,1.37),(2.17,1.36),(2.32,1.18),(2.61,1.031),(3.05,.92),(4.21,.817),(4.49,.767),(4.69,.586),(4.86,.248),(4.86,.01)]
    m.profile((0,0,0),profile,[iron,bronze,gold,bronze,patina,bronze,bronze,patina,bronze,gold,bronze],IRON,48,True,False)
    m.profile((0,0,0),[(1.92,1.3),(1.96,1.18),(2.39,.99),(2.88,.84)],black,IRON,40)
    for h,r in [(2.28,1.244),(2.58,1.081),(3.11,.96),(4.04,.893),(4.26,.87),(4.45,.831)]:
        m.profile((0,0,h),[(-.06,r-.042),(-.024,r),(.024,r),(.05,r-.041)],gold,IRON,40,True,False)
    for j in range(12):
        with m.at(rotation=rot(z=j*30)):
            for s in [-1,1]:
                m.beam((0,-.914,3.24),(.175*s,-.89,3.53),.041,.082,gold,IRON)
                m.beam((.175*s,-.89,3.53),(0,-.853,3.86),.041,.074,bronze,IRON)
            rivet(m,0,-.908,3.53,.09,gold)
    m.profile((0,0,0),[(1.37,.076),(1.46,.219),(1.71,.25),(1.85,.139),(2.61,.086)],iron,IRON,12)
    plants.hanging = (len(plants.points),1.59)
    with plants.at(rotation=m.M):
        pull(plants)


def pull(m):
    last = V((0,0,1.59))
    for i in range(1,24):
        t = i/23
        point = V((.12*sin(3*t),-.18*t*t,1.59-.776*t))
        m.rod(last,point,.05 if i%2 else .044,rope,WOOD,8)
        last = point
    m.profile(last,[(-.161,.109),(-.053,.046),(.012,.082),(.069,.043)],rope,WOOD,10)


def belfry(m,c,plants):
    for j in range(3):
        for i in range(5):
            block(m,((i-2)*1.19,-2.83+.433*j,-.37+j*.17),(1.19,.56,.63),choice(rocktones))
    for i in range(11):
        m.beam((-3.13,(i-5)*.361,.52),(3.13,(i-5)*.361,.52),.214,.356,oak*rnd(.58,1.03))
    for s in [-1,1]:
        x = 2.48*s
        for y in [-1.39,1.39]:
            block(m,(x,y,-.64),(1.29,1.21,1.49),basalt)
            block(m,(x,y,.83),(1.06,1.05,.35),flint)
            m.box((x,y,3.47),(.656,.66,4.92),oak,WOOD,.057)
            for z in (1.329,1.59,4.82,5.47):
                hooped(m,x,y,z,.656,.66,.196)
            bracket(m,x,y,5.43,s)
        m.beam((x,-1.919,5.51),(x,2.44,5.51),.351,.46,ash)
        m.beam((x,-1.46,1.48),(x,-2.42,.53),.37,.37,tar)
        m.beam((x,1.35,1.23),(x,-1.34,4.84),.25,.25,tar)
        m.beam((x,-1.35,1.42),(x,1.34,4.78),.18,.22,oak)
    for y in [-1.39,1.39]:
        m.beam((-3.49,y,5.61),(3.49,y,5.61),.412,.57,tar)
        m.beam((-3.66,y,5.94),(3.66,y,5.94),.26,.59,oak)
        m.box((0,y,6.84),(.38,.39,2.66),ash)
        for k in [-1,1]:
            m.beam((0,y,6.04),(k*1.53,y,7.01),.22,.24,oak)
            m.box((k*2.48,y,5.64),(.286,.75,.82),iron,IRON)
            rivet(m,k*2.48,y-.39,5.624,.096,gold)
    roof(m)
    for k in range(9):
        x = (k-4)*.399
        m.box((x,-1.702,5.611),(.126,.038,.284),iron,IRON,.008)
        rivet(m,x,-1.734,5.608,.035,bronze)
    for x in (-1.61,1.62):
        m.box((x,-1.59,5.15),(.137,.131,.638),tar)
        rivet(m,x,-1.672,5.071,.04,bronze)
    first = len(m.points)
    bell(m,plants)
    for i in range(first,len(m.points)):
        m.colors[i] = (*(V(m.colors[i][:3])*1.42),1)
    banner(m,c,(-2.52,-1.94,5.32),1.14,3.09,1.2)
    banner(m,c,(2.51,-1.95,5.2),.92,2.49,3.4)


class Hangings(Mesh):
    def __init__(self):
        super().__init__('Votive banners')
        self.wind = [[],[]]


def coil(m,p,r,turns):
    with m.at(p):
        strands = []
        for i in range(25*turns+1):
            a = i*tau/25
            u = V((cos(a),sin(a),0))
            c = (r+.009*sin(3*a))*u+Z*.047*i/25
            strands.append([c+.026*(u*cos(q*tau/7)-Z*sin(q*tau/7)) for q in range(7)])
        m.loft(strands,rope,WOOD,True,False)


def barrel(m,p,h,r):
    with m.at(p,rot(z=rnd(0,360))):
        for i in range(14):
            with m.at(rotation=rot(z=360*i/14)):
                rows = []
                for z,d in [(0,.81),(.12,.88),(.47,1),(.86,.91),(1,.844)]:
                    b = d*r
                    rows.append([(k*b,v*b,z*h) for k,v in [(-.219,-1),(.219,-1),(.169,-.89),(-.17,-.89)]])
                m.loft(rows,oak*rnd(.6,1.35),WOOD)
        for z,d in [(.05,.88),(.27,1),(.74,1),(.93,.932)]:
            m.profile((0,0,h*z),[(-.037,d*r),(.039,d*r)],iron,IRON,14,False,False)
        m.profile((0,0,h*.925),[(0,.834*r),(.031,.83*r)],ash,WOOD,14,False)


def shed(m,c):
    start = len(m.points)
    for i in range(19):
        h = rnd(2.83,3.11)
        m.box(((i-9)*.323,1.53,h*.5),(.321,.21,h+.11),oak*rnd(.28,.52),WOOD,.026)
    for z in [.56,2.34]:
        m.beam((-3.35,1.34,z),(3.35,1.34,z),.23,.145,tar)
    for k in [-1,1]:
        x = 2.84*k
        for y,h in [(-1.21,3.64),(1.39,2.91)]:
            block(m,(x,y,-.47),(.93,.92,1.19),flint)
            m.box((x,y,h*.5),(.371,.371,h),ash)
            hooped(m,x,y,.853,.38,.38)
            hooped(m,x,y,h-.32,.38,.38)
        bracket(m,x,-1.21,3.55,k)
        m.beam((x,-1.21,2.71),(x,.024,3.11),.247,.214,oak)
    m.beam((-3.47,-1.24,3.55),(3.47,-1.24,3.55),.28,.31,tar)
    for i in range(-8,9):
        x = i*.422
        m.beam((x,-1.94,3.94),(x,2.13,2.86),.42,.149,oak*rnd(.55,1.04))
    for y in [-1.79,-.66,.54,1.93]:
        m.beam((-3.74,y,3.55-y*.26),(3.74,y,3.55-y*.26),.182,.216,tar)
    for x in [-1.27,1.27]:
        m.box((x,.51,.49),(.15,.58,1.14),tar)
    m.beam((-1.83,.51,1.05),(1.83,.51,1.05),.14,.82,ash)
    for x in [-1.21,-.11,.99]:
        h = rnd(1.87,2.25)
        r = rnd(.4,.52)
        m.rod((x,1.05,h),(x,1.5,h),.121,tar,WOOD,8)
        with m.at((x,.952,h),rot(x=8)):
            m.rod((0,-.02,0),(0,.09,0),r,ash,WOOD,24)
            m.rod((0,-.05,0),(0,.01,0),r*.93,choice([tar,oak,bark]),WOOD,24)
            m.rod((0,-.068,0),(0,0,0),r*.69,rope,WOOD,24)
            m.rod((0,-.088,0),(0,0,0),r*.49,tar,WOOD,24)
            m.rod((0,-.12,0),(0,0,0),r*.246,bronze,IRON,16)
    for x in (-1.32,-1.02):
        m.rod((x,.41,1.182),(x,.73,1.182),.083,rope,WOOD,10)
    coil(m,(1.27,.48,1.15),.221,4)
    for i in range(3):
        m.box((-.092,.5,1.18+i*.103),(.83-i*.02,.392,.104),choice([bark,tar,oak]),WOOD,.016)
    for x in (-.31,.14):
        m.box((x,.5,1.281),(.059,.411,.329),iron,IRON,.011)
    inv = m.M.inverted()
    for i in range(start,len(m.points)):
        x,y,z = inv@m.points[i]
        occlusion = .94-.33*max(0,min(1,(y+1.13)/2.46))-.29*exp(-abs(3.22-z)*2.75)
        m.colors[i] = (*(V(m.colors[i][:3])*occlusion),1)
    banner(m,c,(2.77,-1.55,3.42),1.08,2.13,.414)
    barrel(m,(-2.09,-1.25,-.01),1.14,.489)
    barrel(m,(-1.12,-.92,-.01),.86,.343)
    coil(m,(-1.12,-.92,.847),.217,3)
    barrel(m,(1.91,-.25,-.01),1.026,.403)


def rail(m,a,b,n):
    prior = None
    for i in range(n+1):
        x,y = V(a).lerp(V(b),i/n)
        z = raised(x,y)
        h = z+rnd(1.24,1.64)
        m.rod((x,y,z-.41),(x,y,h),.181,oak*rnd(.7,1.16),WOOD,9,.143)
        m.profile((x,y,h-.27),[(0,.164),(.141,.161)],iron,IRON,10)
        if prior:
            for s in (.53,1.09):
                m.beam(prior+Z*s,V((x,y,z+s+rnd(-.06,.06))),.145,.133,ash*rnd(.54,1.11))
        prior = V((x,y,z))


def build(plants):
    m = Mesh('Belfry and practice shelter')
    c = Hangings()
    with m.at((-19.02,-3.18,0),rot(z=49)):
        belfry(m,c,plants)
    with m.at((10.72,10.06,0),rot(z=-31)):
        shed(m,c)
    rail(m,site(-20,-2),site(-20.4,8),5)
    rail(m,site(19.87,1.7),site(18.56,10),4)
    rail(m,site(-12,24.2),site(-3,24),4)
    rail(m,site(2,24),site(12,24.5),4)
    for p,h,r in [(site(-14.8,-3.31),1.11,.48),(site(-15.9,-3.62),.92,.39),(site(11.29,-4.61),1.24,.52)]:
        barrel(m,(p[0],p[1],raised(p[0],p[1])-.095),h,r)
    return [m,c]
