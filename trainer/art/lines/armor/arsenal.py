from forge import *
from harness import envelope

def signet(g,z):
    p=P(Z*z,-Z)
    rim=[(-.015,.034),(-.009,.048),(-.005,.056),(.003,.056),(.009,.051),(.009,.045),(.005,.041),(.006,.014)]
    colors=[navy,bronze,navy,brass,gold,bronze,black]
    g.disk(p,rim,lambda i,j:colors[j],20)
    g.jewel(p+.006,.024,epic if g.name=="mace" else rare,1,cut=4)
    for a in series(4,pi/4,tau+pi/4)[:-1]:
        q=(p+.006).slide((cos(a)*X+sin(a)*Y)*.033)
        g.stud(q,.005,gold,6)

def haft(g,end=.51,start=-.216,wrap=.179,short_pommel=False):
    g.disk(P((0,0,0)),[(start,.036),(-.137,.026),(.146,.026),(.146+(end-.146)*.25,.036),(.146+(end-.146)*.5,.04),(end*.8,.038),(end,.053)],timber,16)
    g.disk(P((0,0,0)),[(-.172,.031),(-.14,.027),(wrap,.027)],dark,14)
    turns=round((wrap+.168)*33)
    g.pipe([P((.026*sin(t*tau*turns),.026*cos(t*tau*turns),-.165+(wrap+.155)*t),(sin(t*tau*turns),cos(t*tau*turns),0)) for t in series(turns*12)],.0026,bark,5)
    if not short_pommel:
        g.disk(P((0,0,start)),[(-.044,.014),(-.014,.054),(.012,.056),(.037,.035)],lambda i,j:[iron,navy,rivet][j],10,smooth=False)
    for z in (-.17,wrap,end-.04):
        g.disk(P((0,0,z)),[(-.018,.038),(-.011,.049),(.011,.049),(.018,.038)],lambda i,j:[gold,bronze,brass][j],12)
    if end>wrap+.18:
        for j in range(3):
            z=wrap+.073+.021*j
            g.disk(P((0,0,z)),[(-.008,.04),(.009,.041)],gold if j==1 else navy,12)
    if short_pommel:
        for p in g.xyz:
            if p.y>.131:p.y=.131+.331*(p.y-.131)
        signet(g,-.131+.331*(start+.131))

def sweep(g,start,end,travel,handle):
    def bent(p):
        t=clamp((p.z-start)/(end-start))
        return p+travel*(t*t*(3-2*t))
    g.xyz=[blender(bent(V((p.x,p.z,-p.y)))) if i<handle else p+blender(travel) for i,p in enumerate(g.xyz)]
    g.line[1]=list(bent(V(g.line[1])))

def cudgel(g,big=False):
    scale=1.38 if big else 1.19
    end=1.05 if big else .623
    haft(g,end,-.36 if big else -.218,.488 if big else .172,short_pommel=not big)
    handle=len(g.xyz)
    origin=Z*end
    briar=("steel","56387d")
    amethyst=("steel","ce99ff")
    darksilver=("steel","676289")
    g.disk(P(origin),[(a*scale,b*scale) for a,b in [(-.139,.04),(-.085,.062),(-.048,.074),(.007,.133),(.035,.15),(.193,.151),(.236,.116),(.254,.061),(.289,.029)]],lambda i,j:[iron,brass,navy,brass,epic,briar,brass,rimsteel][j],12,smooth=False)
    for z,r in [(-.061,.081),(.021,.154),(.204,.156)]:
        g.disk(P(origin+Z*z*scale),[(a*scale,b*scale) for a,b in [(-.019,r*.86),(-.015,r),(.012,r),(.021,r*.86)]],lambda i,j:[bronze,brass,gold][j],12,smooth=False)
    for i in range(6):
        a=(i+(0 if big else .5))*tau/6
        h=V((cos(a),sin(a),0))
        n=h.cross(Z)
        rows=[]
        for j,(t,r,w) in enumerate([(-.071,.073,.018),(-.011,.166,.042),(.026,.199,.059),(.151,.19,.058),(.207,.202,.062),(.246,.142,.046),(.267,.077,.022)]):
            rows.append([g.add(P(origin+scale*(h*(r-d)+n*w*x+Z*t),h),((x+1)*.135,j*.07)) for x,d in [(-1,.093),(-1,.018),(-.69,0),(.69,0),(1,.018),(1,.093)]])
        g.grid(rows,lambda i,j:pearl if j in [1,4] and i in [1,2,3] else darksilver if i==2 else rimsteel if i in [1,3] else black,True,False)
        for row in [rows[0],rows[-1]]:g.face(row,iron,False)
        q=P(origin+scale*(h*.194+Z*.111),h)
        g.plaque(q,outline(.041*scale,.092*scale),.012*scale,briar,up=Z,edge=gold)
        g.disk(q+.01*scale,[(0,.032*scale),(.016*scale,.024*scale),(.019*scale,.011*scale)],lambda i,j:amethyst if j else epic,4,Z,False,2.14)
    g.line=[[0,0,0],[0,0,round(end+.289*scale,4)]]
    if not big:sweep(g,.176,.541,X*.044-Y*.024,handle)

def cleaver(g,big=False):
    end=.968 if big else .588
    scale=1.37 if big else 1.19
    haft(g,end,-.325 if big else -.218,.449 if big else .173,short_pommel=not big)
    handle=len(g.xyz)
    g.disk(P(Z*end),[(-.122,.04),(-.072,.067),(.072,.063),(.092,.053),(.115,.017)],lambda i,j:[iron,navy,rimsteel,pearl][j],10)
    n=V((-.072,-.997,0)).normalized()
    h=Z.cross(n)
    frost=("steel","8dbed4")
    rime=("steel","dcfcff")
    def blade(u,v):
        angle=(u-.5)*2.23
        edge=.396*cos(angle)+.051*sin(angle*2)
        y=.352*sin(angle)+.012
        heel=.024+.052*cos(2.49*angle)
        sweep=.069*sin(angle)+.018+.042*sin(2*angle)*sin(pi*v)
        neck=.084*abs(2*u-1)**3*sin(pi*v)**2
        return P(Z*end+scale*(h*(lerp(heel,edge,v)+neck)+Z*lerp(sweep,y,v**1.3)+n*(.047-.046*v**2.21)),n)
    for s in [-1,1]:
        def side(u,v):
            q=blade(u,v)
            if s==-1:q.p-=n*(q.p.dot(n)*2)
            q.n=n*s
            return q
        g.patch(side,lambda i,j:[black,navy,iron,navy,iron,iron,frost,rare,rime,silver][j],28,10,.002,uvscale=(.569,.369))
        g.pipe([side(u,.324) for u in series(28)],.007,brass)
        for i in range(3):
            q=side(.308+i*.186,.468)
            g.plaque(q,outline(.019,.05-.02*abs(i-1)),.006,rare,up=h,edge=pearl)
        q=P(Z*end+n*s*.059,n*s)
        g.plaque(q,outline(.096,.105),.016,navy,up=Z,edge=brass)
        g.jewel(q+.018,.038,rare,1.37,Z,4)
    for u in [0,1]:
        def cap(a,b):
            q=blade(u,b)
            return P(q.p-2*q.p.dot(n)*a*n,Z*(u*2-1))
        g.patch(cap,rimsteel,3,12,.003,uvscale=(.088,.233))
    def back(a,b):
        q=blade(b,0)
        return P(q.p-2*q.p.dot(n)*a*n,-h)
    g.patch(back,iron,3,16,.005)
    g.pipe([P(Z*end+h*t*scale+Z*v*scale,n) for t,v in [(0,.002),(-.088,.01),(-.119,.029),(-.177,.004)]],[.068,.058,.037,.003],rimsteel,6,False,False)
    g.line=[[0,0,0],list(blade(1,1).p)]
    sweep(g,.471 if big else .184,end-.078,h*.073*scale,handle)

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
    from stow import hinge, case
    g.matrix,g.pivot,right,up,scale=hinge(spec)
    case(g)
    g.line=[list(g.pivot),list(g.pivot+g.matrix@(-Y*.506)-right*.018*scale)]

def potion(g):
    glass=("steel","ed1648")
    ruby_light=("steel","ff6075")
    shadow=("steel","ac123b")
    g.disk(P((0,0,0)),[(-.185,.029),(-.177,.036),(-.164,.036),(-.155,.025),(-.129,.026),(-.09,.033),(.052,.033),(.091,.085),(.144,.093),(.181,.073),(.202,.029)],lambda i,j:[pearl,gold,brass,rare,iron,dark,shadow,glass,ruby_light,shadow][j],12,smooth=False)
    for z,r in [(-.102,.032),(.077,.065),(.187,.063)]:
        g.disk(P(Z*z),[(-.008,r),(-.003,r+.008),(.005,r+.008),(.01,r)],lambda i,j:gold if j==1 else brass,12)
    for i in range(4):
        a=i*pi*.5
        n=X*cos(a)+Y*sin(a)
        g.pipe([P(n*r+Z*t,n) for r,t in [(.071,.076),(.093,.137),(.069,.188)]],[.007,.003,.006],brass,6)
        q=P(Z*.133+.091*n,n)
        g.plaque(q,outline(.018,.029),.006,ruby_light,up=Z,edge=gold)
    g.line=[[0,0,.202],[0,0,-.185]]

def dynamite(g):
    orange=("steel","ff7622")
    glow=("steel","ffbd44")
    g.disk(P((0,0,0)),[(-.185,.026),(-.159,.063),(-.09,.046),(-.071,.032),(.078,.032),(.097,.061),(.133,.04)],lambda i,j:[rivet,orange,bronze,dark,brass,orange][j],7,smooth=False)
    for i in range(5):
        a=i*tau/5
        n=X*cos(a)+Y*sin(a)
        p=P(.043*n-Z*.13)
        g.disk(p,[(-.064,.005),(-.021,.035),(.02,.035),(.051,.022)],lambda i,j: [orange,("steel","ac1b32"),bronze][j],5,smooth=False)
        g.plaque(P(n*.076-Z*.139,n),outline(.013,.032),.006,orange,up=Z)
    g.disk(P(-Z*.171,-Z),[(0,.018),(.019,.024),(.049,.003)],lambda i,j:glow if j else orange,6,smooth=False)
    for z,r in [(-.093,.065),(.091,.058)]:
        g.disk(P(Z*z),[(-.009,r),(.006,r+.003),(.012,r)],lambda i,j:navy if not j else gold,10,smooth=False)
    g.line=[[0,0,.133],[0,0,-.22]]

def make(spec):
    models={}
    for name,design in {"mace":cudgel,"axe":cleaver,"ranged":lambda g:bloodseeker(g,spec),"dagger":lambda g:blade(g,.603),"mace_2h":lambda g:cudgel(g,True),"shield":buckler,"sword":lambda g:blade(g,1.072),"axe_2h":lambda g:cleaver(g,True),"sword_2h":lambda g:blade(g,1.501),"potion":potion,"dynamite":dynamite}.items():
        g=Mesh(name)
        design(g)
        models[name]=g
    return models

