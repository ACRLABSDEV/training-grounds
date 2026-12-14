from form import *
from random import uniform as rand

sandstone=paint(6,'c89f71')
grass=paint(4,'a3984b')
slate=paint(6,'54545b')


def cobble(m,w,d,h,mat):
    a,b=w*.5,d*.5
    rings=[]
    corners=[rand(.038,.09) for i in range(8)]
    for z,bevel in [(0,0),(h-.044,0),(h,.04)]:
        x,y=a-bevel,b-bevel
        c=corners
        rings.append([(u,v,z+rand(-.012,.012)) for u,v in [(-x+c[0],-y),(x-c[1],-y),(x,-y+c[2]),(x,y-c[3]),(x-c[4],y),(-x+c[5],y),(-x,y-c[6]),(-x,-y+c[7])]])
    m.loft(rings,shade(mat,rand(.61,1.32)),False)


def ground(m):
    count=128
    previous=None
    for r,tint in [(.44,.9),(1.66,1.04),(2.54,.94),(3.84,1.04),(4.877,.9),(4.94,1.22),(5.022,1.24),(5.077,.87),(5.737,.97),(6.252,.55),(6.621,.48),(7.91,.74),(11.6,.64),(15.57,.47)]:
        ids=[]
        for i in range(count):
            t=tau*i/count
            radius=r+.023*sin(t*27)+.028*cos(t*16) if r<11 else r
            color=shade(earth,tint*(.91+.12*sin(t*7+r)+rand(-.092,.12)))
            ids.extend(m.points([(radius*cos(t),radius*sin(t),0)],color))
        def land(indices):
            m.face(indices,earth,[(m.v[i].x/5.72,m.v[i].y/5.72) for i in indices],True)
        if previous is None:
            land(ids)
        else:
            for i in range(count):
                j=(i+1)%count
                land([previous[i],ids[i],ids[j],previous[j]])
        previous=ids
    for i in range(80):
        with m.at(matrix=rot(z=4.5*i)):
            with m.at((0,6.225+rand(-.036,.036),-.049),rot(rand(-3,3),rand(-2,2),rand(-2,2))):
                cobble(m,.469,rand(.51,.64),rand(.113,.157),sandstone if i%5==0 else stone)
            if i%5==0:
                m.plate([(-.045,.01),(0,.05),(.045,.01)],5.9,.016,bronze,0)
    for i in range(284):
        a=rand(0,tau)
        r=rand(5.48,14.6) if i>55 else rand(.8,5.2)
        w=rand(.023,.101) if r>6 else rand(.012,.046)
        x,y=r*cos(a),r*sin(a)
        m.profile((x,y,-.004),[(0,w,w*.63),(w*.51,w*.67,w*.39)],shade(stone,rand(.42,1.22)),5)
    for i in range(145):
        r=rand(11,14.6) if i>53 else rand(6.53,7.43)
        with m.at(matrix=rot(z=rand(0,360))):
            for j in range(11):
                x,y=rand(-.19,.19),r+rand(-.092,.092)
                h=rand(.08,.343)
                m.patch([(x-.017,y,0),(x+.022,y+.013,0),(x+rand(-.11,.11),y+rand(-.14,.14),h)],shade(grass,rand(.34,1.52)))


def wall(m):
    for j in range(3):
        for i in range(70):
            with m.at(matrix=rot(z=(i+.5*(j%2))*360/70)):
                with m.at((0,14.91,j*.326-.028)):
                    cobble(m,1.312,.656 if j<2 else .749,.349 if j<2 else .239,stone if j<2 else sandstone)
    for i in range(18):
        if i%3==0:
            continue
        with m.at(matrix=rot(z=i*20)):
            for j in range(13):
                x=(j-6)*.359
                h=rand(2.296,2.82)+abs(x)*.091
                m.profile((x,14.414-x*x*.034,0),[(.014,.191),(h-.347,.192),(h,.04)],shade(oak,rand(.51,1.29)),8, smooth=False)
            for z in (.542,1.869):
                m.box((0,14.002,z),(4.81,.144,.181),char,.016)
            for x in (-2.274,2.274):
                m.bar((x,14,.01),(x,14,2.96),.187,oak,9,.036)
                m.bar((x,14,2.57),(x,14,2.755),.221,iron,9,.014)


def gate(m):
    for i in range(-8,9):
        m.box((i*.29,14.268,1.779),(.286,.203,3.558),shade(oak,rand(.54,.97)),.016)
    for k in (-1,1):
        for x in (2.42,2.938):
            m.box((x*k,13.81,1.96),(.43,.683,3.92),oak,.041)
            for z in (.412,3.238):
                m.box((x*k,13.81,z),(.48,.726,.224),iron,.021)
                boss(m,(x*k,13.427,z),.063,bronze)
        m.beam((2.393*k,13.671,2.438),(1.3*k,13.671,3.573),.28,.25,ash,.024)
        m.beam((.243*k,14,.634),(2.081*k,14,2.678),.198,.154,char,.024)
        for z in (.479,2.92):
            m.box((k*1.143,14,z),(2.227,.201,.203),char,.019)
        m.box((k*.152,13.94,1.721),(.151,.236,3.435),iron,.017)
        m.box((k*.421,13.856,1.668),(.289,.086,.413),bronze,.028)
        boss(m,(k*.421,13.78,1.66),.107)
    m.box((0,13.7,3.613),(7.47,.737,.446),char,.047)
    m.box((0,13.3,3.621),(7.81,.147,.122),bronze,.019)
    for i in range(-6,7):
        m.box((i*.576,13.834,3.944),(.24,2.53,.226),oak,.016)
    for k in [-1,1]:
        for i in range(6):
            y=13.8+k*(.119+i*.251)
            z=4.952-i*.15
            m.box((0,y,z),(8.076,.412,.13),shade(slate,rand(.69,1.21)),.022,rot(x=-k*22))
    m.beam((-4.269,13.8,5.033),(4.269,13.8,5.033),.162,.24,bronze)
    m.plate([(-.589,3.987),(.589,3.987),(.456,3.253),(0,2.963),(-.456,3.253)],13.094,.176,teal,.033)
    crest(m,(0,12.979,3.536),.894,gold)


def standard(m):
    m.bar((0,0,0),(0,0,4.179),.087,oak,12,.015)
    m.bar((-.903,-.13,3.794),(.903,-.13,3.794),.049,bronze,10)
    m.profile((0,0,0),[(3.958,.115),(4.15,.139),(4.443,.009)],gold,8)
    m.bar((0,0,0),(0,0,.544),.233,stone,9,.041)
    def clothpoint(u,v):
        edge_fold=max(0,abs(u)-.41)*3+max(0,v-.7)*2+max(0,.15-v)*4
        return (u+.154*v*v,-.202-.076*v-.081*sin(8*u+4*v)*edge_fold,3.791-2.16*v+.52*abs(u)*v**5)
    for j in range(10):
        for i in range(12):
            x=(i-6)*.105
            y=j/10
            m.patch([clothpoint(x,y),clothpoint(x,y+.1),clothpoint(x+.105,y+.1),clothpoint(x+.105,y)],teal if 0<i<11 and j<9 else red)
    mark=len(m.v)
    crest(m,(.029,0,2.873),1.029,linen)
    inv=m.transform.inverted()
    for i in range(mark,len(m.v)):
        x,y,z=inv @ m.v[i]
        v=(3.791-z)/2.16
        u=x-.154*v*v
        m.v[i]=m.transform @ V((x,clothpoint(u,v)[1]-.009+.18*y,z))
    for k in (-1,1):
        m.bar((k*.571,-.128,3.561),(k*.571,-.128,3.878),.058,tan,8)


def rack(m):
    for k in (-1,1):
        m.box((1.252*k,0,.793),(.153,.218,1.579),oak,.017)
        m.box((1.252*k,0,.101),(.235,1.033,.19),char,.012)
        m.beam((1.252*k,-.441,.134),(1.252*k,0,.657),.114,.121,ash)
    for z in (.252,1.209):
        m.box((0,0,z),(2.853,.139,.171),oak,.017)
    for j in range(7):
        with m.at(((j-3)*.328,-.342,.073),rot(-9,rand(-3,3),0)):
            m.bar((0,0,-.081),(0,0,1.539),.047,ash,8)
            m.bar((0,0,1.337),(0,0,1.514),.059,hide,8)
            if j%2:
                m.plate([(-.082,1.521),(.112,1.413),(.169,1.68),(-.079,1.623)],0,.082,steel,.008)
            else:
                m.profile((0,0,0),[(1.521,.033),(1.794,.109),(2.147,.006)],steel,6,smooth=False)


def brazier(m):
    m.profile((0,0,0),[(0,.423),(.104,.429),(.231,.286),(.846,.197),(.949,.369)],stone,8,smooth=False)
    m.profile((0,0,0),[(.871,.247),(.956,.378),(1.252,.526),(1.307,.532),(1.307,.481),(1.221,.453)],iron,16)
    for z,r in [(.245,.287),(.798,.247),(1.219,.522)]:
        m.bar((0,0,z),(0,0,z+.061),r,bronze,12,.009)
    for j in range(24):
        r=rand(.04,.371)
        with m.at(matrix=rot(z=137*j)):
            m.profile((0,r,1.242),[(0,.114),(.079,.101),(rand(.103,.197),.05)],char if j%3 else fire,5,smooth=False)


def build():
    random.seed(243)
    m=Model()
    ground(m)
    wall(m)
    gate(m)
    for i in range(6):
        with m.at(matrix=rot(z=i*60)):
            for k in (-1,1):
                with m.at((k*3.566,10.262,0),rot(z=-k*16)):
                    standard(m)
            with m.at((0,7.764,0)):
                brazier(m)
            if i in (1,2,4,5):
                with m.at((0,12.16,0)):
                    rack(m)
    m.finish("Rookery")
