from forge import *
from math import radians, exp
import random

PIVOT = .79
HEART = V((0,-.442,1.81))
ANGLE = radians(11)
UP = Z*cos(ANGLE)+Y*sin(ANGLE)
OUT = -Y*cos(ANGLE)+Z*sin(ANGLE)
SIDES = [(-1,'l'),(1,'r')]


def plinth(m):
    m.bone = 'plinth'
    for j in range(4):
        a = pi/4+j*pi/2
        u = X*cos(a)+Y*sin(a)
        m.beam(.08*u+.109*Z,1.034*u+.109*Z,.275,.216,'oak',.026)
        m.beam(.847*u+.11*Z,1.048*u+.11*Z,.294,.22,'steel',.018)
        m.beam(.861*u+.117*Z,.906*u+.117*Z,.302,.234,'brass',.007)
        m.beam(.36*u+.112*Z,.72*u+.112*Z,.29,.224,'iron',.016)
        m.drum(.96*u+.21*Z,.96*u+.252*Z,.063,'iron',8)
        m.stud(.96*u+.25*Z,Z,.035)
        m.drum(u*1.035+.11*Z,u*1.056+.11*Z,.084,'iron',8)
        m.stud(u*1.055+.11*Z,u,.041)
        m.beam(.75*u+.205*Z,.205*u+.626*Z,.162,.174,'oak',.016)
        m.beam(.761*u+.195*Z,.65*u+.282*Z,.18,.192,'steel')
        m.beam(.329*u+.531*Z,.211*u+.62*Z,.18,.192,'steel')
        for k in [-1,1]:
            side = u.cross(Z)*k
            for s in [.28,.702]:
                m.stud(s*u+side*.09+Z*(.78-.77*s),side,.04,'tin')
    m.lathe(V(),Z,[(0,.47),(.02,.507),(.12,.51),(.19,.482),(.24,.446),(.265,.352),(.445,.28),(.505,.28)],'iron',12)
    m.drum(.28*Z,.332*Z,.36,'brass',12)
    m.drum(.345*Z,.6*Z,.275,'oak',16)
    m.lathe(V(),Z,[(.475,.235),(.49,.315),(.53,.326),(.64,.326),(.664,.349),(.717,.35),(.733,.302),
                   (.741,.278),(.736,.248),(.736,.109),(.743,.077),(.743,.029)],'steel',28)
    m.drum(.636*Z,.669*Z,.352,'brass',32)
    for p in circle(.58*Z,.321,12):
        m.stud(p,(p-.58*Z).normalized(),.037)
    m.lathe(PIVOT*Z,Z,[(.259*cos(pi*i/18),.259*sin(pi*i/18)) for i in range(17,0,-1)],'tin',24,bone='rock')
    m.drum(.88*Z,1.43*Z,.175,'oak',16,bone='rock')
    def cuff(p):
        return mix('bearing','rock',(p.z-.692)/.225)
    rows = []
    for j in range(23):
        t = j/22
        r = .307-.011*sin(pi*t)+.018*cos(t*tau*4)
        rows.append(circle(Z*(.716+.249*t),r,32))
    m.skin(rows,'hide',bone=cuff)
    m.drum(.914*Z,1.042*Z,.342,'steel',24,bone='rock')
    m.drum(.932*Z,.975*Z,.349,'brass',24,bone='rock')


def coat(p):
    return mix('rock','yoke',(p.z-1.195)/.94)


def trunk(m):
    random.seed(183)
    m.bone = 'rock'
    profile = arc([(1.005,.29,.28),(1.062,.408,.353),(1.192,.449,.364),(1.237,.441,.346),
                   (1.33,.481,.365),(1.68,.604,.435),(2.016,.711,.46),(2.199,.78,.438),
                   (2.36,.578,.39),(2.475,.333,.273),(2.562,.239,.21)],5)
    rows = []
    for z,w,d in profile:
        row = []
        for i in range(104):
            a = tau*i/104
            wave = cos(12*a+.24*sin(z*6+3*a))
            seam = (.5+.5*wave)**5
            fold = .011*sin(26*a+5*z)+.007*cos(39*a-12*z)+.012*sin(19*a+z*23)
            r = 1-.066*seam+fold+.014*sin(z*28+4*a)*cos(3*a)
            row.append((w*r*sin(a),-d*r*cos(a),z+.007*sin(5*a+z*7)))
        rows.append(row)
    m.skin(rows,'oxblood',bone=coat,detail=1.2)
    for z,w,d,h,mat in [(1.077,.426,.381,.035,'brass'),(1.18,.476,.389,.137,'hide'),(1.243,.477,.388,.024,'brass'),
                         (2.392,.568,.383,.107,'hide')]:
        m.skin([circle(Z*(z+h*t),s,64,X*w,Y*d) for t,s in [(-.5,.935),(-.48,.984),(-.4,1),(.4,1),(.48,.984),(.5,.934)]],
               mat,bone=coat)
    for i in range(8):
        t = tau*i/8
        m.stud((.472*sin(t),-.385*cos(t),1.17),V((sin(t),-cos(t),0)),.026,bone=coat)
    m.bone = 'yoke'
    m.beam((-1.39,.015,2.073),(1.39,.015,2.073),.358,.346,'oak',.028)
    for k,s in SIDES:
        m.beam((k*.29,.215,1.59),(k*1.015,.068,2.046),.113,.133,'oak',bone=coat)
        m.stud((k*.684,.22,1.847),Y,.043,'tin',bone=coat)
        for sign in (-1,1):
            path = []
            for j in range(21):
                t = j/20
                a = sign*(.31+t*1.84)
                z = 1.267+.944*t
                x = k*(.465+.322*t)*sin(abs(a))
                path.append((x,sign*(.38+.105*t)*cos(a),z))
            m.pipe(path,.047,'hide',14,bone=coat)


def mark(m):
    def skin(p):
        d = p-HEART
        r = sqrt(d.x**2+d.dot(UP)**2)
        centre = ease((.438-r)/.118)*ease((d.dot(OUT)-.056)/.093)
        flank = ease((abs(d.x)-.024)/.277)
        return {'yoke':1-centre,'pad':centre*(1-flank),
                'dent_l' if d.x<0 else 'dent_r':centre*flank}
    m.bone = 'yoke'
    m.lathe(HEART,OUT,[(-.19,.396),(-.09,.535),(-.045,.566),(.02,.565),(.046,.546)],'oak',64)
    for t,r,w,mat in [(-.042,.575,.087,'iron'),(-.011,.582,.025,'brass'),(.036,.555,.064,'hide')]:
        m.drum(HEART+(t-w*.5)*OUT,HEART+(t+w*.5)*OUT,r,mat,72)
    rows = []
    for d,r in arc([(.035,.493),(.073,.525),(.131,.514),(.162,.47),(.173,.422),(.183,.353),(.19,.28),(.199,.21),(.202,.145),(.196,.076),(.194,.006)],2):
        row = []
        for i in range(100):
            a = tau*i/100
            f = sin(23*a+r*16)+.7*cos(43*a-r*15)
            v = r*(1+f*.004)
            height = d+.003*f+.004*sin(a*5+r*19)-.007*cos(29*a)*exp(-((r-.465)/.039)**2)
            row.append(HEART+v*(X*cos(a)+UP*sin(a))+OUT*height)
        rows.append(row)
    m.skin(rows,'hide',bone=skin,detail=1.25)
    m.bone = 'yoke'
    rows = []
    for j in range(58):
        r = .453*(1-j/57.08)
        row = []
        for i in range(96):
            a = tau*i/96
            f = sin(5*a+r*24)*.003+.0015*cos(27*a+3*r)
            d = .202+.028*sin(r*6+.46)+(f+.0017*sin(15*r+11*a))*ease(r/.106)
            row.append(HEART+OUT*d+(X*cos(a)+UP*sin(a))*r)
        rows.append(row)
    rows.insert(0,[p-OUT*.127 for p in rows[0]])
    m.skin(rows,'canvas',bone=skin,detail=1.66)
    m.pipe(circle(HEART+OUT*.189,.452,72,X,UP),.019,'hide',7,True,bone=skin)
    for i in range(32):
        a = tau*i/32
        u = X*cos(a)+UP*sin(a)
        v = UP*cos(a)-X*sin(a)
        p = HEART+.483*u+OUT*.162
        if i%8==0:
            continue
        if i%4==0:
            m.stud(p,OUT,.029,'brass',bone=skin)
        else:
            m.pipe([p+v*t+OUT*(.012-.035*(t/.035)**2) for t in [-.035,-.022,0,.022,.035]],.008,'linen',7,bone=skin)

def horns(m,k,s):
    curve = arc([(.268,-.016,2.772,.169),(.45,-.007,2.79,.171),(.652,-.019,2.787,.144),
                 (.844,-.037,2.847,.113),(1.023,-.076,2.997,.075),(1.111,-.147,3.181,.039),
                 (1.151,-.245,3.339,.0025)],9)
    def ring(i,r):
        a,b = curve[max(i-1,0)],curve[min(i+1,len(curve)-1)]
        x,y,z = curve[i][:3]
        u = V((k*(b[0]-a[0]),b[1]-a[1],b[2]-a[2])).normalized()
        v = u.cross(Y).normalized()
        row = circle((k*x,y,z),r,32,v,u.cross(v))
        return [p+v*(.003*cos(tau*j*6/32+i*.11)*r/.14) for j,p in enumerate(row)]
    join = 21 if k<0 else 24
    rows = [ring(i,p.w*(1+.023*cos(i*2.47))) for i,p in enumerate(curve)]
    for j,p in enumerate(rows[join]):
        p.x += k*(.011*cos(5*tau*j/32)+.009*sin(11*tau*j/32))
    m.skin(rows[:join+1],'ivory',detail=1.35)
    m.skin(rows[join:],'ivory',detail=1.35,bone='shard_'+s)
    for a,b,mat,r in [(0,10,'iron',.036),(7,11,'brass',.048)]:
        m.skin([ring(i,curve[i].w+r*f) for i,f in [(a,-.05),(a,.96),(b,1),(b,-.05)]],mat,
               bone='shard_'+s if a>=join else 'mask')


def mask(m):
    m.bone = 'mask'
    m.skin([circle((0,y,z),1,48,X*w,Y*d) for z,w,d,y in arc([
        (2.335,.174,.171,-.129),(2.441,.268,.257,-.119),(2.651,.374,.334,-.085),
        (2.827,.398,.341,-.044),(2.955,.285,.258,-.013),(3.041,.041,.056,.021)],5)],'iron')
    for k,s in SIDES:
        horns(m,k,s)
        def plate(coords,peak,mat,depth=.06):
            def point(p):
                return V((k*p[0],-p[1],p[2]))
            m.facet(list(map(point,coords)),point(peak),mat,depth,detail=1.3)
        plate([(.016,.41,2.665),(.159,.4,2.832),(.384,.208,2.794),(.324,.247,2.508),
               (.17,.409,2.418),(.07,.478,2.525)],(.196,.447,2.651),'coal')
        plate([(.069,.463,2.672),(.191,.455,2.716),(.316,.357,2.75),(.216,.452,2.64),
               (.133,.485,2.621)],(.164,.493,2.668),'fire',.035)
        plate([(.015,.5,2.727),(.137,.427,2.963),(.494,.14,2.999),(.353,.343,2.784),
               (.202,.448,2.722),(.067,.495,2.665)],(.176,.507,2.831),'steel')
        plate([(.035,.516,2.685),(.198,.482,2.758),(.375,.347,2.841),(.512,.163,3.014),
               (.364,.352,2.759),(.197,.454,2.703),(.064,.487,2.64)],(.214,.498,2.742),'brass',.034)
        plate([(.13,.471,2.587),(.25,.41,2.639),(.407,.237,2.755),
               (.364,.298,2.485),(.231,.377,2.382),(.18,.428,2.509)],(.294,.449,2.56),'steel')
        plate([(.217,.426,2.439),(.348,.365,2.584),(.418,.216,2.728),(.378,.311,2.492),
               (.223,.391,2.36)],(.335,.401,2.525),'brass',.026)
        m.stud((k*.296,-.438,2.567),-Y,.025)
    m.drum((0,.02,3.01),(0,.02,3.055),.085,'brass',12)
    m.stud((0,.02,3.048),Z,.053,'iron')
    def center(points,tip,mat):
        half = [V(p) for p in points]
        m.facet(half+[V((-p.x,p.y,p.z)) for p in half[-2:0:-1]],tip,mat,.122,detail=1.4)
    center([(0,-.22,3.15),(.181,-.32,2.939),(.085,-.488,2.732),(.139,-.497,2.523),
            (0,-.554,2.384)],(0,-.585,2.75),'brass')
    center([(0,-.262,3.109),(.137,-.381,2.943),(.045,-.543,2.777),(0,-.563,2.693)],
            (0,-.535,2.947),'steel')
    center([(0,-.456,3.016),(.059,-.525,2.93),(0,-.556,2.829)],(0,-.59,2.925),'brass')
    center([(0,-.592,2.646),(.098,-.549,2.497),(.061,-.568,2.407),(0,-.576,2.405)],
            (0,-.635,2.475),'iron')
    profile = arc([(2.445,.138,.213,.09),(2.481,.248,.31,.038),(2.58,.356,.389,-.018),
                   (2.728,.407,.418,-.033),(2.87,.392,.389,-.019),(2.97,.317,.302,.017),
                   (3.034,.186,.212,.037),(3.066,.051,.127,.045)],3)
    def crest(row,angle):
        z,w,d,y = row
        ridge = .008*cos(6*angle)*sin(pi*(z-2.445)/.621)
        return V((w*sin(angle),y+(d+ridge)*cos(angle),z))
    rows = []
    for row in profile:
        edge = [crest(row,1.33*(j/14-1)) for j in range(29)]
        rows.append(edge+[p-Y*.061 for p in edge[::-1]])
    m.skin(rows,'lacquer',detail=1.32)
    for k,s in SIDES:
        rim = [crest(row,1.27*k) for row in profile]
        m.pipe(rim,.021,'brass',10)
    m.pipe([crest(row,0) for row in profile]+[V((0,.036,3.098)),V((0,-.172,3.056))],.04,'iron',12)
    m.stud((0,.417,2.731),Y,.061,'brass')


def bolster(m,k,s):
    m.bone = 'yoke'
    beam = V((0,.015,2.073))
    axis = k*X
    m.lathe(beam,axis,[(.52,.27),(.617,.34),(.73,.373),(.91,.393),(1.09,.39),
            (1.23,.376),(1.30,.342),(1.32,.307)],'oxblood',48)
    for x,r in [(.694,.386),(1.229,.395)]:
        m.drum(beam+axis*(x-.053),beam+axis*(x+.053),r,'hide',48,edge=.019)
        m.drum(beam+axis*(x-.019),beam+axis*(x+.019),r+.009,'brass',48)
    m.lathe(beam,axis,[(1.294,.295),(1.304,.34),(1.36,.34),(1.397,.321),(1.419,.286),
            (1.422,.251),(1.414,.227)],'iron',56)
    m.lathe(beam,axis,[(1.41,.213),(1.422,.231),(1.436,.228),(1.439,.221),
            (1.438,.142),(1.436,.071)],'endgrain',48)
    m.stud(beam+axis*1.436,axis,.094,'brass')
    def weights(p):
        if p.z>1.485:
            return mix('yoke','strap_'+s,(1.925-p.z)/.348)
        return mix('strap_'+s,'fray_'+s,(1.485-p.z)/.473)
    def cloth(u,t):
        hem = t**4*(.135*abs(u) + .045*sin(5*u+k))
        fold = .037*sin(5*u+t*4+k)+.019*cos(9*u-4*t)
        return V((k*(.956+.206*u+.05*sin(2.8*t)), -.139-.072*sin(3.5*t)+fold,
                  1.87-.866*t+hem))
    rows = []
    for j in range(19):
        row = [cloth(i/8-1,j/18) for i in range(17)]
        rows.append(row+[p+.025*Y for p in row[::-1]])
    m.skin(rows,'banner',bone=weights)


def model(rig):
    m = Shell()
    plinth(m)
    trunk(m)
    mark(m)
    first = len(m.verts)
    mask(m)
    for p in m.verts[first:]:
        p.z += .069
    for k,s in SIDES:
        bolster(m,k,s)
    return m,m.mesh(rig)
