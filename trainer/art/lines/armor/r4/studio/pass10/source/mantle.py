from forge import *
from hood import hood

pelt=("cloth","184545")
underfur=("cloth","142c30")
topcoat=("cloth","213d3b")
hackle=("cloth","38514c")
binding=("leather","352d26")
welt=("leather","564739")

def smooth(t):
    s=clamp(t)
    return s*s*(3-2*s)

def grow(g,origin,size,sway,lean,mat,patch,scale):
    rows=[]
    u0,v0=patch
    w,h=size
    for j,t in enumerate((0,.28,.54,.81,1)):
        row=[]
        spread=(.64,1,.84,.45,.032)[j]
        centre=origin.slide(V((sway*(.6*t+.4*t*t),-t*h,0)))+lean*t
        for i,u in enumerate((-1,0,1)):
            offset=V((u*w*spread,.065*h*abs(u)*spread,0))
            q=centre.slide(offset)+(w*(.23+.38*(1-abs(u)))*spread)
            row.append(g.add(q,(u0+(.5+.5*u)*.072,v0+.131*t),(.66+.42*t)*(.83+.17*(i==1))))
        rows.append(row)
    g.grid(rows,mat)
    back=[]
    for j,t in enumerate((0,.28,.54,.81,1)):
        w0=(.64,1,.84,.45,.032)[j]*w
        q=origin.slide(V((sway*(.6*t+.4*t*t),-t*h,0)))+(lean*t-.21*w0)
        back.append(g.add(q,(u0+.036,v0+.131*t),.55))
    for j in range(4):
        for i in (0,2):
            g.face([rows[j][i],back[j],back[j+1],rows[j+1][i]],mat)
    for j in (0,4):g.face([*rows[j],back[j]],mat)

def cloak(g,spec,torso):
    bones={b["name"]:b for b in spec["bones"]}
    def joint(name,field="head"):return V(bones[name][field])
    hip=joint("hips").y
    waist=joint("spine_01").y
    shoulder=joint("upper_arm_l")
    top=joint("spine_04","tail").y
    knee=joint("shin_l").y
    mid=(knee+joint("foot_l").y)*.5
    scale=(top-mid)/1.55
    half=shoulder.x
    hemline=mid+.056*scale
    depth=abs(spec["sockets"]["back"]["position"][2])
    shell,height=hood(spec)
    lower=[
        (hemline-.16*scale,depth*3.1,1.20),
        (mid+.256*scale,depth*2.78,1.15),
        (knee+.353*scale,depth*2.16,1.06),
        (hip,depth*1.82,1.07)]
    def fold(u,v):
        return u*4.10+.12*sin(6*u+4*v)-.29*v+.067*cos(10*u+4.5*v)
    def panel(u,v):
        a=2*u-1
        b=abs(a)
        root=height-.01*b**2*scale
        bottom=hemline+scale*(.075*b**2+.034*cos(5*pi*u+.08)+.019*sin(9*pi*u)+.01*cos(21*pi*u))
        y=lerp(root,bottom,v)+.039*scale*v*(1-v)*sin(a*pi)
        spread=smooth((waist+.035*scale-y)/(.75*scale))
        slope=fold(u,v)
        wave=cos(tau*slope)+.27*sin(tau*slope*2+.34)+.38*cos(3*tau*u+.5*v)
        folds=(.004+.033*spread)*wave
        if y>=hip:
            q=shell(a,y)
            swell=smooth((top+.14*scale-y)/(.16*scale))
            q.p.z-=scale*(folds+.013*swell+.005*sin(5*a+10*v))
            return q
        z,r=profile(lower,y)
        loose=smooth((hip-y)/(.26*scale))
        edge=.014*sin(4*pi*v+1.7*a)+.009*cos(8*pi*v)
        x=half*r*a+scale*(edge*b**6+.022*sin(v*4.8+.51)*v-.033*v*v)*loose
        curl=(.077+.029*loose)*b**2.4+.012*b**8*sin(5.7*v+2*a)*loose
        z=-(z+scale*(folds-curl+.013*sin(9*u+3*v)*spread+.012*(1-loose)))
        n=V((a*.32+.55*sin(tau*slope)*(.32+spread),.1-.4*v,-1))
        return P((x,y,z),n,"hips")
    start=len(g.xyz)
    g.patch(panel,pelt,42,49,.011*scale)
    for i in range(start,len(g.xyz)):
        uv,old=g.uv[i]
        u,v=uv
        arc=fold(u,v)
        ridge=cos(tau*arc)*.56+sin(tau*arc*2+.34)*.23+.21*cos(3*tau*u+.5*v)
        g.uv[i]=(uv,old*(1+.77*ridge*smooth((v-.16)/.47))*(.7+.48*smooth((v-.2)/.51)))
    for u in [0,1]:
        g.pipe([panel(u,v) for v in series(42)],.007*scale,binding,6)
        g.pipe([panel(.012+.976*u,v)+.003*scale for v in series(34,.27,.988)],.003*scale,welt,5)
    hem(g,panel,1,.009*scale,binding,N=48)
    def roll(u,v):
        a=2*u-1
        q=panel(u,.139+.095*abs(a)**2+(.138-.058*a*a)*v)
        return q+scale*(.009+.032*sin(pi*v)+.008*sin(9*pi*u+.72*v))
    g.patch(roll,topcoat,33,6,.009)
    rng=g.rng
    for j,count in enumerate([12,15,19]):
        for i in range(count):
            u=clamp((i+.5+rng.uniform(-.32,.32))/count)
            a=2*u-1
            q=roll(u,.112+.283*j)+.004
            w=rng.uniform(.021,.038)
            h=rng.uniform(.113,.202)*(1+.11*abs(a))
            sway=-a*rng.uniform(.032,.094)+rng.uniform(-.017,.017)
            grow(g,q,(w*scale,h*scale),sway*scale,scale*(.055-.009*j),rng.choice([topcoat,pelt,hackle,topcoat]),(u*.9,j*.137+.008),scale)
    for i in range(32):
        u=(i+.5+rng.uniform(-.23,.23))/32
        q=panel(u,.954+rng.uniform(-.023,.018))
        h=rng.uniform(.081,.149)
        grow(g,q,(rng.uniform(.016,.026)*scale,h*scale),rng.uniform(-.035,.035)*scale,.037*scale,rng.choice([pelt,underfur,topcoat]),(u*.91,.84),scale)
    for side in [0,1]:
        sign=side*2-1
        for i in range(11):
            v=.441+.046*i+rng.uniform(-.018,.018)
            q=panel(.023+side*.954,v)
            grow(g,q,(.019*scale,rng.uniform(.075,.14)*scale),sign*.036*scale,.029*scale,rng.choice([underfur,pelt,topcoat]),(.14+rng.random()*.52,.43),scale)
        q=panel(.05+.90*side,.258)+.012
        g.disk(q,[(-.014,.024),(.008,.024),(.012,.02)],iron,10)
        g.stud(q+.012,.01,rivet)
    for i,p in enumerate(g.xyz):
        if p.z>=hip:continue
        span=hip-mid
        h=clamp((hip-p.z)/span)
        t=h+.55*h*(1-h)
        u=p.x/(half*1.22)
        p.y-=span*((.117-.10*min(1,u*u)+.019*u)*smooth(h)-.097*h*(1-h))
        g.weights[i]={"hips":1-.71*t,"shin_twist_r":.422*t,"shin_l":.226*t,"tabard_02":.062*t}

def profile(rows,y):
    for a,b in zip(rows,rows[1:]):
        if y<=b[0]:
            t=clamp((y-a[0])/(b[0]-a[0]))
            return tuple(lerp(start,end,t) for start,end in zip(a[1:],b[1:]))
    return rows[-1][1:]


