from forge import *
from harness import envelope

def haft(g,end=.51,start=-.216,wrap=.179):
    g.disk(P((0,0,0)),[(start,.033),(-.137,.026),(.146,.026),(end*.8,.032),(end,.044)],timber,16)
    g.disk(P((0,0,0)),[(-.172,.031),(-.14,.027),(wrap,.027)],dark,14)
    turns=round((wrap+.168)*33)
    g.pipe([P((.026*sin(t*tau*turns),.026*cos(t*tau*turns),-.165+(wrap+.155)*t),(sin(t*tau*turns),cos(t*tau*turns),0)) for t in series(turns*12)],.0026,bark,5)
    g.disk(P((0,0,start)),[(-.044,.014),(-.014,.054),(.012,.056),(.037,.035)],lambda i,j:[brass,navy,brass][j],10,smooth=False)
    for z in (-.17,wrap,end-.04):
        g.disk(P((0,0,z)),[(-.014,.032),(-.007,.041),(.008,.041),(.016,.032)],lambda i,j:[gold,brass,bronze][j],12)
    if end>wrap+.18:
        for j in range(3):
            z=wrap+.073+.021*j
            g.disk(P((0,0,z)),[(-.008,.033),(.009,.034)],brass if j==1 else iron,12)

def cudgel(g,big=False):
    scale=1.29 if big else 1
    end=1.05 if big else .559
    haft(g,end,-.36 if big else -.218,.488 if big else .172)
    origin=Z*end
    g.disk(P(origin),[(a*scale,b*scale) for a,b in [(-.125,.041),(-.085,.057),(-.038,.064),(.013,.103),(.194,.108),(.246,.074),(.266,.051),(.312,.004)]],lambda i,j:[brass,iron,brass,navy,brass,navy,gold][j],12,smooth=False)
    for z,r in [(-.045,.079),(.054,.114),(.148,.115),(.227,.104)]:
        g.disk(P(origin+Z*z*scale),[(a*scale,b*scale) for a,b in [(-.016,r*.86),(-.009,r),(.009,r),(.014,r*.86)]],brass,12)
    for i in range(6):
        a=(i+.5)*tau/6
        h=V((cos(a),sin(a),0))
        n=h.cross(Z)
        def lug(u,v):
            r,t=envelope([(0,.047,-.059),(.25,.144,.024),(.38,.192,.01),(.61,.177,.116),(.8,.201,.204),(1,.086,.236)],v)
            y=(u-.5)*(.082-.038*abs(2*v-1))
            return P(origin+scale*(h*r+n*y+Z*t),h,"root")
        g.patch(lug,iron,4,12,.051*scale,False,False)
        for d in [-1,1]:
            q=P(origin+n*.026*d*scale,n*d)
            g.plaque(q,[(x*d*scale,y*scale) for x,y in [(.05,-.067),(.147,.017),(.196,.01),(.178,.108),(.2,.203),(.101,.246),(.063,.174)]],.014*scale,pearl,up=Z,edge=gold)
        g.pipe([lug(.5,t) for t in (.25,.38,.61,.8,.99)],.014*scale,brass,6,False,False)
        p=P(origin+scale*(h*.184+Z*.109),h)
        g.plaque(p,[(x*scale,y*scale) for x,y in outline(.039,.086)],.012,brass,up=Z,edge=gold)
        g.jewel(p+.011,.022*scale,epic,1.68,Z,4)
    g.line=[[0,0,0],[0,0,round(end+.312*scale,4)]]

def cleaver(g,big=False):
    end=.968 if big else .546
    scale=1.26 if big else 1
    haft(g,end,-.325 if big else -.218,.449 if big else .173)
    g.disk(P(Z*end),[(-.122,.04),(-.072,.069),(.072,.066),(.102,.046),(.174,.004)],lambda i,j:[brass,iron,brass,pearl][j],10)
    n=V((-.41,.912,0)).normalized()
    h=Z.cross(n)
    def blade(u,v):
        angle=(u-.5)*2.06
        edge=.33*cos(angle)+.008*cos(5*angle)
        y=.294*sin(angle)+.014
        heel=.033+.056*cos(2.63*angle)
        return P(Z*end+scale*(h*lerp(heel,edge,v)+Z*lerp(.05*sin(angle)+.027,y,v)+n*(.036-.034*v**3)),n)
    for s in [-1,1]:
        def side(u,v):
            q=blade(u,v)
            if s==-1:q.p-=n*(q.p.dot(n)*2)
            q.n=n*s
            return q
        g.patch(side,lambda i,j: [iron,navy,navy,iron,iron,iron,pearl,rare,silver,silver][j],26,10,.002,False,True)
        for t,m in ((.35,brass),(.72,rare)):
            g.pipe([side(u,t) for u in series(28)],.005,m)
        for i in range(5):
            q=side(.21+i*.142,.505)
            g.plaque(q,outline(.011,.027),.004,rare if i%2==0 else silver,up=h,edge=pearl)
        q=P(Z*end+n*s*.061,n*s)
        g.plaque(q,outline(.094,.093),.016,brass,up=Z,edge=gold)
        g.jewel(q+.017,.047,rare,1.1,Z,6)
    for u in [0,1]:
        def cap(a,b):
            q=blade(u,b)
            return P(q.p-2*q.p.dot(n)*a*n,Z*(u*2-1))
        g.patch(cap,pearl,3,12,.003)
    def back(a,b):
        q=blade(b,0)
        return P(q.p-2*q.p.dot(n)*a*n,-h)
    g.patch(back,iron,3,16,.005)
    g.pipe([P(Z*end+h*t*scale+Z*v*scale,n) for t,v in [(0,.002),(-.083,.01),(-.117,.04),(-.164,.015)]],[.057,.055,.037,.003],pearl,6,False,False)
    g.line=[[0,0,0],list(blade(1,1).p)]

def blade(g,length):
    haft(g,.202,-.181,.159)
    g.disk(P((0,0,.203)),[(-.042,.034),(-.024,.083),(.016,.071),(.04,.061)],brass,10)
    width=.081 if length>.7 else .057
    for d in [-1,1]:
        g.pipe([P((d*u,.0,.192+t),Y) for u,t in [(0,0),(.093,-.026),(.154,-.009),(.195,.041)]],[.045,.033,.019,.003],gold,6,False,False)
        def edge(u,v):
            x=(u*2-1)
            w=envelope([(0,.76),(.102,1.17),(.22,.8),(.72,.78),(.855,.68),(1,.002)],v)[0]
            depth=.026*(1-abs(x)**1.36)*w
            return P((x*w*width,depth*d,lerp(.214,length,v)),Y*d)
        g.patch(edge,lambda i,j:silver if i in [0,1,10,11] else navy if i in [5,6] else pearl,12,14,.001,False,False)
        g.jewel(P((0,d*.064,.197),d*Y),.029,rare,1.22,Z,4)
        for j in range(3):
            g.plaque(edge(.5,.14+j*.071),outline(.009,.021),.003,brass,up=Z)
    g.line=[[0,0,0],[0,0,length]]

def buckler(g):
    g.disk(P((0,0,0)),[(-.176,.028),(.176,.028)],bark,14)
    for d in [-1,1]:g.pipe([P((x,0,.151*d)) for x in [0,.172]],.023,brass)
    c=P((.171,0,0),X)
    g.disk(c,[(-.006,.356),(.013,.377),(.048,.371),(.072,.289),(.108,.138)],lambda i,j:[timber,brass,navy,iron][j],14,smooth=False)
    for j in range(14):
        a=j*tau/14
        g.stud(P((.227,.322*cos(a),.322*sin(a)),X),.014,gold)
    g.plaque(c+.111,[(0,.267),(.079,.077),(.239,0),(.079,-.077),(0,-.267),(-.079,-.077),(-.239,0),(-.079,.077)],.019,brass,edge=gold)
    g.jewel(c+.133,.086,rare,1.1)
    g.line=[[0,0,0],[.213,0,.37]]

def bloodseeker(g):
    g.pivot=V((.062,-.314,.274))
    g.matrix=Matrix.Rotation(radians(48),3,"Z")@Matrix.Rotation(radians(-9),3,"X")
    def board(points,t,m,offset=0,bevel=.12):
        g.plaque(P((0,0,offset)),points,t,m,bevel=bevel,edge=brass if m==iron else None)
    board([(-.065,-.51),(-.076,-.423),(-.032,-.239),(-.045,.235),(-.056,.41),(-.034,.545),(.034,.545),(.056,.41),(.045,.235),(.035,-.235),(.092,-.431),(.106,-.514)],.083,heartwood,-.036)
    board([(-.059,-.509),(-.073,-.432),(.091,-.434),(.107,-.526)],.092,iron,-.038)
    board([(-.026,-.309),(-.031,.51),(.031,.51),(.026,-.309)],.017,timber,.045)
    for s in [-1,1]:
        g.pipe([P((s*.036,y,.051)) for y in [-.25,.089,.36,.491]],.009,brass)
        def limb(u,v):
            x,y,w=envelope([(0,.037,.348,.065),(.19,.175,.403,.052),(.45,.309,.38,.045),(.77,.461,.23,.024),(.89,.499,.206,.021),(1,.531,.24,.003)],u)
            return P((s*x,y+(v*2-1)*w,.015+.029*sin(pi*u)))
        g.patch(limb,lambda i,j:brass if j in [0,6] else pearl if i>17 else iron if j==3 else navy,28,7,.045,False,False)
        g.pipe([limb(t,.5)+.004 for t in series(23)],.007,bronze)
        for t in (.125,.281,.46,.649):
            p=limb(t,.5)
            g.stud(p+.008,.013,gold)
        g.pipe([limb(.88,.5),P((s*.202,.018,.071)),P((0,-.091,.085))],.0045,raw,6)
    for y in [-.31,-.095,.129,.338,.533]:
        g.plaque(P((0,y,.061)),[(-.052,.017),(.052,.017),(.052,-.017),(-.052,-.017)],.018,brass,edge=gold)
    g.plaque(P((0,.361,.072)),outline(.109,.149),.022,iron,edge=gold)
    g.jewel(P((0,.361,.098)),.046,rare,1.4,cut=4)
    for y in [.263,-.185]:
        g.disk(P((0,y,-.021),-Z),[(0,.048),(.067,.047),(.099 if y>0 else .107,.052)],dark,10)
        g.disk(P((0,y,-.077),-Z),[(0,.061),(.021,.061)],brass,10)
    g.line=[list(g.pivot),list(g.pivot+g.matrix@(Y*.548))]

def make():
    models={}
    for name,design in {"mace":cudgel,"axe":cleaver,"ranged":bloodseeker,"dagger":lambda g:blade(g,.603),"mace_2h":lambda g:cudgel(g,True),"shield":buckler,"sword":lambda g:blade(g,1.072),"axe_2h":lambda g:cleaver(g,True),"sword_2h":lambda g:blade(g,1.501)}.items():
        g=Mesh(name)
        design(g)
        models[name]=g
    return models

