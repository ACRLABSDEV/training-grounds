from form import *
from motion import skeleton,clips
from props import shield


def footing(m):
    for i in range(4):
        with m.at(matrix=rot(z=i*90+45)):
            m.box((0,.41,.106),(.228,1,.212),oak,.024)
            m.beam((0,.69,.182),(0,.066,.84),.144,.148,ash,.018)
            m.box((0,.83,.116),(.24,.079,.23),iron,.01)
            m.bar((0,.657,.202),(0,.657,.248),.05,steel,8,.008)
    m.profile((0,0,0),[(.12,.232),(.23,.24),(.42,.18),(1.24,.163),(1.36,.122)],oak,12)
    for z in (.32,.84,.965,1.16):
        m.bar((0,0,z),(0,0,z+.093),.207,iron,16,.014)
    for z in (1.055,1.11):
        m.bar((0,0,z),(0,0,z+.053),.186,bronze,16,.01)


def barrel(m):
    m.profile((0,0,0),[(1.18,.252),(1.26,.317),(1.72,.404),(2.18,.43),(2.43,.309)],char,24)
    for i in range(18):
        with m.at(matrix=rot(z=i*20)):
            rings=[]
            for z,r in [(1.215,.316),(1.48,.405),(1.92,.461),(2.18,.45),(2.415,.368)]:
                rings.append([(x*r,y*r,z) for x,y in [(-.168,-1),(.168,-1),(.14,-.83),(-.14,-.83)]])
            m.loft(rings,shade(oak,random.uniform(.68,1.4)),False)
    for z,r in [(1.32,.392),(1.69,.46),(2.133,.483),(2.34,.424)]:
        m.profile((0,0,z),[(-.057,r-.014),(-.048,r-.003),(-.023,r),
                           (.023,r),(.048,r-.003),(.057,r-.014)],iron,32)
        for i in range(12):
            with m.at(matrix=rot(z=i*30)):
                boss(m,(0,-r,z),.025,steel)
    for i in range(42):
        with m.at(matrix=rot(z=i*360/42)):
            m.bar((0,-.27,2.36),(random.uniform(-.05,.05),-.32,random.uniform(2.42,2.56)),.024,shade(ash,random.uniform(.7,1.4)),5,end=.004)
    with m.at(matrix=rot(z=20)):
        for i in range(66):
            x=random.uniform(-.071,.071)
            z=random.uniform(1.82,2.072)
            f=max(.04,1-((z-1.944)/.148)**2-(x/.084)**2)
            y=-(.461+min(z-1.92,0)*.127-max(z-1.92,0)*.042)-.001
            m.ball((x,y,z),(.002+.012*f,.002,.006+.05*f),shade(char,1.46-1.28*f),7,4,rot(y=15))
    for a,x,z,w in [(0,-.014,1.973,.094),(0,.011,1.89,.083),(-20,.01,1.552,.083),(20,-.005,1.537,.075)]:
        y=-.463 if z>1.96 else -.46 if z>1.8 else -.416
        with m.at(matrix=rot(z=a)):
            with m.at((x,y,z),rot(-2 if z>1.96 else 7) @ rot(y=-38)):
                m.plate([(-w,0),(-.02,.014),(w,0),(.02,-.012)],0,.009,char,0)
                m.plate([(-w,0),(w,0),(.02,-.007)],-.005,.003,ash,0)


def head(m):
    def sack(p,t,j):
        x,y,z=p
        d=1+.034*sin(5*t+j)+.02*cos(9*t)
        return x*d,y*d,z+.009*cos(4*t)
    m.profile((0,0,0),[(2.37,.117),(2.46,.163),(2.51,.246),(2.59,.29),(2.76,.309),(2.94,.285),(3.054,.09)],linen,28,sack)
    for z in (2.427,2.469,2.507):
        m.bar((0,0,z-.02),(0,0,z+.02),.21+(z-2.45)*.64,tan,22,.009)
    for k in (-1,1):
        with m.at((.119*k,-.274,2.773),rot(z=k*24)):
            m.ball((0,0,0),(.073,.021,.048),char,12,6,rot(y=-21*k))
            for angle in (-39,39):
                with m.at((0,-.018,0),rot(y=angle)):
                    m.bar((0,0,-.05),(0,0,.05),.01,red,7)
    m.tube([(-.168,-.235,2.681),(-.086,-.29,2.645),(0,-.304,2.639),(.096,-.28,2.628),(.171,-.237,2.655)],[.011]*5,coal)
    for i in range(-3,4):
        x=i*.041
        y=-.309+2.37*x*x
        z=2.636+.91*x*x-.075*x
        m.bar((x-.009,y,z-.027),(x+.009,y,z+.026),.0067,hide,6)
    def dent(p,t,j):
        x,y,z=p
        d=1-(.237 if j in (2,3) else .014)*max(0,cos(t+1.01))**56
        return x*d,y*d,z+.009*sin(3*t)
    with m.at((0,0,2.872),rot(-3,6,-5)):
        m.profile((0,0,0),[(0,.349),(.066,.353),(.146,.316),(.24,.226),(.287,.143),(.31,.05)],iron,36,dent)
        m.profile((0,0,0),[(-.052,.39),(-.035,.401),(.013,.38),(.045,.354)],bronze,32)
        for i in range(18):
            with m.at(matrix=rot(z=i*20)):
                boss(m,(0,-.381,-.006),.016,gold)
        m.bar((0,0,.291),(0,0,.325),.098,bronze,16,.009)
        m.tube([(0,-.355,.035),(0,-.318,.155),(0,-.219,.25),(0,-.118,.298),(0,0,.307),(0,.25,.22),(0,.345,.029)],[.027]*7,steel)
    m.plate([(-.185,2.51),(.15,2.49),(.195,2.375),(-.18,2.341)],-.328,.078,red)
    crest(m,(0,-.376,2.43),.159,linen)


def arms(m):
    m.beam((-1.23,0,2.156),(1.23,0,2.156),.186,.214,ash,.021)
    for k in (-1,1):
        for x in (.56,.968,1.157):
            m.bar((k*(x-.04),0,2.156),(k*(x+.04),0,2.156),.149,iron,12,.01)
            boss(m,(k*x,-.15,2.156),.031)
        for i in range(6):
            x=k*(.682+.034*i)
            m.bar((x,0,2.156),(x+k*.031,0,2.156),.142,tan,12,.007)
    with m.at((1.152,-.218,2.135),rot(7,0,15) @ Matrix.Scale(1.37,4)):
        shield(m)
    m.beam((1.138,0,2.15),(1.138,-.261,2.15),.112,.147,iron)
    with m.at((-1.145,-.105,2.146),rot(6,-27,0)):
        m.bar((0,0,-.31),(0,0,.84),.055,oak,12,.009)
        m.profile((0,0,0),[(.141,.04),(.19,.102),(.54,.132),(.88,.128),(.932,.077)],tan,14)
        for z in [.221,.307,.743,.855]:
            m.bar((0,0,z),(0,0,z+.046),.138,hide,16,.01)
        m.bar((0,0,-.328),(0,0,-.247),.077,bronze,12,.01)


def build():
    random.seed(3)
    rig=skeleton('Turnpost',[('foot',(0,0,0),None),('sway',(0,0,1.12),'foot'),('crossbeam',(0,0,2.156),'sway'),('sack',(0,0,2.41),'sway')])
    m=Model()
    m.bone='foot'
    footing(m)
    m.bone='sway'
    barrel(m)
    m.bone='sack'
    head(m)
    m.bone='crossbeam'
    arms(m)
    m.finish('Rook',rig)
    def recoil(scale):
        return [(f,{'sway':(-a*scale,b*scale,0),'sack':(-b*scale,0,a*scale),'crossbeam':(0,0,2*a*scale)}) for f,a,b in [(0,0,0),(3,5,2),(7,-2,-1),(11,.7,.3),(15,0,0)]]
    clips(rig,{'idle':[(0,{}),(24,{'sway':(.6,-1,0),'sack':(0,1,4)}),(54,{'sway':(-.4,1,0),'sack':(0,-1,-3)}),(78,{})],
        'hit_light':recoil(.87),'hit_heavy':[(f*1.6,p) for f,p in recoil(2.18)],
        'spin':[(f,{'crossbeam':(0,0,a)}) for f,a in [(0,0),(5,19),(14,166),(23,325),(30,360)]]})
