from forge import *
from harness import envelope

def haft(g,end=.51,start=-.216,wrap=.179):
    g.disk(P((0,0,0)),[(start,.033),(-.137,.026),(.146,.026),(.146+(end-.146)*.25,.027),(.146+(end-.146)*.5,.029),(end*.8,.032),(end,.044)],timber,16)
    g.disk(P((0,0,0)),[(-.172,.031),(-.14,.027),(wrap,.027)],dark,14)
    turns=round((wrap+.168)*33)
    g.pipe([P((.026*sin(t*tau*turns),.026*cos(t*tau*turns),-.165+(wrap+.155)*t),(sin(t*tau*turns),cos(t*tau*turns),0)) for t in series(turns*12)],.0026,bark,5)
    g.disk(P((0,0,start)),[(-.044,.014),(-.014,.054),(.012,.056),(.037,.035)],lambda i,j:[iron,navy,rivet][j],10,smooth=False)
    for z in (-.17,wrap,end-.04):
        g.disk(P((0,0,z)),[(-.014,.032),(-.007,.041),(.008,.041),(.016,.032)],lambda i,j:[pearl,iron,rimsteel][j],12)
    if end>wrap+.18:
        for j in range(3):
            z=wrap+.073+.021*j
            g.disk(P((0,0,z)),[(-.008,.033),(.009,.034)],rimsteel if j==1 else iron,12)

def sweep(g,start,end,travel,handle):
    def bent(p):
        t=clamp((p.z-start)/(end-start))
        return p+travel*(t*t*(3-2*t))
    g.xyz=[blender(bent(V((p.x,p.z,-p.y)))) if i<handle else p+blender(travel) for i,p in enumerate(g.xyz)]
    g.line[1]=list(bent(V(g.line[1])))

def cudgel(g,big=False):
    scale=1.29 if big else 1
    end=1.05 if big else .559
    haft(g,end,-.36 if big else -.218,.488 if big else .172)
    origin=Z*end
    briar=("steel","623da2")
    amethyst=("steel","d59bff")
    darksilver=("steel","63547e")
    g.disk(P(origin),[(a*scale,b*scale) for a,b in [(-.125,.042),(-.079,.061),(-.04,.066),(.015,.122),(.053,.142),(.195,.139),(.232,.115),(.264,.061),(.312,.017)]],lambda i,j:[iron,darksilver,navy,iron,("steel","d68fff"),briar,darksilver,briar][j],10,smooth=False)
    for z,r in [(-.044,.076),(.038,.149),(.201,.153)]:
        g.disk(P(origin+Z*z*scale),[(a*scale,b*scale) for a,b in [(-.019,r*.86),(-.015,r),(.012,r),(.021,r*.86)]],lambda i,j:[briar,darksilver,briar][j],10,smooth=False)
    for i in range(5):
        a=i*tau/5
        h=V((cos(a),sin(a),0))
        n=h.cross(Z)
        rows=[]
        for j,(t,r,w) in enumerate([(-.058,.075,.018),(.016,.166,.049),(.047,.186,.05),(.155,.183,.055),(.201,.186,.054),(.235,.145,.046),(.264,.071,.022)]):
            rows.append([g.add(P(origin+scale*(h*(r-d)+n*w*x+Z*t),h),((x+1)*.135,j*.07)) for x,d in [(-1,.093),(-1,.018),(-.69,0),(.69,0),(1,.018),(1,.093)]])
        g.grid(rows,lambda i,j:("steel","dfacff") if j==4 else ("steel","b977ff") if i in [1,2,3] and j in [2,3] else briar if i in [1,3] else black,True,False)
        for row in [rows[0],rows[-1]]:g.face(row,iron,False)
        q=P(origin+scale*(h*.185+Z*.111),h)
        g.plaque(q,outline(.037*scale,.079*scale),.008*scale,amethyst,up=Z,edge=briar)
        g.disk(q+.009*scale,[(0,.025*scale),(.016*scale,.016*scale),(.019*scale,.011*scale)],lambda i,j:amethyst if j else epic,4,Z,False,2.28)
    g.line=[[0,0,0],[0,0,round(end+.312*scale,4)]]

def cleaver(g,big=False):
    end=.968 if big else .546
    scale=1.26 if big else 1
    haft(g,end,-.325 if big else -.218,.449 if big else .173)
    handle=len(g.xyz)
    g.disk(P(Z*end),[(-.122,.04),(-.072,.067),(.072,.063),(.092,.053),(.115,.017)],lambda i,j:[iron,navy,rimsteel,pearl][j],10)
    n=V((-.072,-.997,0)).normalized()
    h=Z.cross(n)
    frost=("steel","9cbebf")
    rime=("steel","e5f7ec")
    def blade(u,v):
        angle=(u-.5)*2.08
        edge=.389*cos(angle)-.023*sin(angle*2)+.004*cos(9*angle)
        y=.298*sin(angle)+.011
        heel=.047+.065*cos(2.63*angle)
        return P(Z*end+scale*(h*lerp(heel,edge,v)+Z*lerp(.049*sin(angle)+.023,y,v)+n*(.036-.034*v**3)),n)
    for s in [-1,1]:
        def side(u,v):
            q=blade(u,v)
            if s==-1:q.p-=n*(q.p.dot(n)*2)
            q.n=n*s
            return q
        g.patch(side,lambda i,j:[navy,iron,pearl,frost,frost,frost,frost,silver,rime,rime][j],26,10,.002,False,True)
        g.pipe([side(u,.255) for u in series(28)],.004,rare)
        for i in range(3):
            q=side(.31+i*.158,.391)
            g.plaque(q,outline(.014,.038-.009*abs(i-1)),.004,rime,up=h,edge=silver)
        q=P(Z*end+n*s*.059,n*s)
        g.plaque(q,outline(.081,.087),.012,iron,up=Z,edge=rivet)
        g.disk(q+.013,[(0,.032),(.017,.021),(.023,.013)],rare,6,Z,False,1.35)
    for u in [0,1]:
        def cap(a,b):
            q=blade(u,b)
            return P(q.p-2*q.p.dot(n)*a*n,Z*(u*2-1))
        g.patch(cap,silver,3,12,.003)
    def back(a,b):
        q=blade(b,0)
        return P(q.p-2*q.p.dot(n)*a*n,-h)
    g.patch(back,iron,3,16,.005)
    g.pipe([P(Z*end+h*t*scale+Z*v*scale,n) for t,v in [(0,.002),(-.062,.01),(-.082,.029),(-.112,.009)]],[.057,.055,.037,.003],rimsteel,6,False,False)
    g.line=[[0,0,0],list(blade(1,1).p)]
    sweep(g,.471 if big else .184,end-.078,h*.103*scale,handle)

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

def bloodseeker(g,spec):
    bones={b["name"]:b for b in spec["bones"]}
    scale=V(bones["upper_arm_l"]["head"]).x/.324
    vertical=(V(bones["spine_04"]["tail"]).y-V(bones["hips"]["head"]).y)/.751
    depth=abs(spec["sockets"]["back"]["position"][2])/.235
    a=V((-.457*scale,-.38*vertical,.1123*depth))
    b=V((-.673*scale,.36*vertical,.099*depth))
    up=(b-a).normalized()
    right=up.cross(Z).normalized()
    g.matrix=Matrix((right,up,right.cross(up))).transposed()
    g.pivot=a.lerp(b,.664)
    def board(points,t,m,offset=0,bevel=.12,edge=None):
        g.plaque(P((0,0,offset)),points,t,m,bevel=bevel,edge=edge)
    board([(-.024,-.506),(-.034,-.43),(-.022,-.207),(-.025,.09),(-.043,.13),(-.039,.157),(.036,.17),(.032,.123),(.023,.077),(.023,-.215),(.032,-.452),(.025,-.506)],.047,timber,-.023)
    board([(-.038,.133),(-.039,.157),(.036,.17),(.039,.137)],.055,iron,-.024,edge=pearl)
    board([(-.019,-.487),(-.021,.027),(.021,.027),(.019,-.487)],.009,heartwood,.024)
    for s in [-1,1]:
        g.pipe([P((s*.018,y,.032)) for y in [-.448,-.166,.017]],.004,rimsteel)
        def limb(u,v):
            x,y,w=envelope([(0,.022,-.411,.025),(.149,.094,-.397,.021),(.30,.126,-.339,.018),(.52,.105,-.246,.015),(.80,.066,-.114,.012),(.946,.053,-.066,.008),(1,.064,-.039,.002)],u)
            return P((s*(x+(v*2-1)*w),y+.004*sin(v*pi),.006+.014*sin(pi*u)))
        g.patch(limb,lambda i,j:pearl if i<4 else rimsteel if j==2 else navy,24,4,.019,False,False)
        g.pipe([limb(t,.5)+.002 for t in series(19)],.0035,iron,5)
        for t in (.10,.252,.454,.719):
            g.stud(limb(t,.5)+.005,.007,rivet)
        g.pipe([limb(.949,.5),P((s*.018,.016,.033)),P((0,.037,.035))],.002,edgehide,5)
    for y in [-.219,-.088,.02,.141]:
        g.disk(P((0,y,0),Y),[(-.014,.032),(-.01,.041),(.014,.041),(.018,.029)],dark,8)
    g.plaque(P((0,-.415,.028)),outline(.063,.083),.011,iron,edge=pearl)
    g.jewel(P((0,-.415,.04)),.021,rare,1.46,cut=4)
    for j,y in enumerate([.018,.138]):
        p=P((0,y,-.024),-Z)
        q=p.slide(V((-.00422,.00824,-.06896) if j else (-.03505,-.00237,-.06921)))
        g.pipe([p,p.mix(q,.49),q],[.025,.026,.025],dark,8)
        g.disk(p,[(-.019,.04),(.023,.043)],iron,8)
        g.disk(q,[(-.012,.027),(.012,.029),(.018,.024)],rimsteel,8)
    for i,point in enumerate(g.xyz):
        y=(V((point.x,point.z,-point.y))-g.pivot).dot(up)
        t=clamp((.011-y)/.13)
        point-=blender(right*(.056*scale*t*t*(3-2*t)))
    g.line=[list(g.pivot),list(g.pivot+g.matrix@(-Y*.506)-right*.056*scale)]

def make(spec):
    models={}
    for name,design in {"mace":cudgel,"axe":cleaver,"ranged":lambda g:bloodseeker(g,spec),"dagger":lambda g:blade(g,.603),"mace_2h":lambda g:cudgel(g,True),"shield":buckler,"sword":lambda g:blade(g,1.072),"axe_2h":lambda g:cleaver(g,True),"sword_2h":lambda g:blade(g,1.501)}.items():
        g=Mesh(name)
        design(g)
        models[name]=g
    return models

