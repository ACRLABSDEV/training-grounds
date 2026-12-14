from forge import *

pelt=("cloth","164640")
underfur=("cloth","152b2c")
topcoat=("cloth","26413a")
hackle=("cloth","314f43")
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
    levels=[(hip,"hips"),(waist,"spine_01")]+[(joint("spine_0"+str(j)).y,"spine_0"+str(j)) for j in [2,3,4]]
    levels.append((top,"spine_04"))
    rear=[]
    if torso:
        for v in torso.data.vertices:
            if v.co.y>0:rear.append((v.co.z,v.co.y))
    def body_depth(y,fall):
        return max([z for h,z in rear if abs(y-h)<.023*scale] or [fall])
    drape_profile=[
        (hemline-.16*scale,depth*3.1,1.20),
        (mid+.256*scale,depth*2.78,1.15),
        (knee+.353*scale,depth*2.16,1.06),
        (hip,depth*1.94,1.09),
        (waist,depth*2.01,1.097),
        (waist+.15*scale,depth*2.36,1.157),
        (shoulder.y-.184*scale,depth*2.54,1.241),
        (shoulder.y-.068*scale,depth*2.42,1.343),
        (shoulder.y+.032*scale,depth*2.19,1.407),
        (top+.081*scale,depth*1.93,1.465),
        (top+.157*scale,depth*1.69,1.485)]
    def panel(u,v):
        a=2*u-1
        b=abs(a)
        root=top+scale*(.056-.011*cos(2*pi*u)+.061*b**2)
        bottom=hemline+scale*(.075*b**2+.034*cos(5*pi*u+.08)+.019*sin(9*pi*u)+.01*cos(21*pi*u))
        y=lerp(root,bottom,v)+.045*scale*v*(1-v)*sin(a*pi)
        z,r=profile(drape_profile,y)
        edge=.014*sin(4*pi*v+1.7*a)+.009*cos(8*pi*v)
        x=half*r*a+scale*(edge*b**6+.022*sin(v*4.8+.51)*v-.033*v*v)
        spread=smooth((v-.29)/.54)
        fold=u*4.15+.23*sin(4*u+4*v)-.23*v+.13*cos(9*u+4.5*v)
        wave=cos(tau*fold)+.27*sin(tau*fold*2+.34)+.38*cos(3*tau*u+.5*v)
        folds=(.008+.028*spread)*wave
        curl=(.029+.076*v)*b**3*spread+(.009+.012*v)*b**8*sin(5.7*v+2*a)*spread
        z=-(z+scale*(folds-curl+.013*sin(9*u+3*v)*spread))
        n=V((a*.32+.55*sin(tau*fold)*(.32+spread),.1-.4*v,-1))
        w=ramp(y,levels)
        w=blend(w,"spine_04",smooth((y-waist-.04*scale)/(.18*scale)))
        if y<waist:
            swing=ramp(y,[(joint("tabard_03").y,"tabard_03"),(joint("tabard_02").y,"tabard_02"),(joint("tabard_01").y,"tabard_01")])
            w=blend(w,swing,.26*smooth((waist-y)/(.65*scale)))
        return P((x,y,z),n,w)
    g.patch(panel,pelt,48,35,.019*scale)
    for u in [0,1]:
        g.pipe([panel(u,v) for v in series(34)],.007*scale,binding,6)
        g.pipe([panel(.012+.976*u,v)+.003*scale for v in series(34,.24,.988)],.003*scale,welt,5)
    hem(g,panel,1,.009*scale,binding,N=48)
    def roll(u,v):
        a=2*u-1
        q=panel(u,.006+(.149+.047*abs(a)**2+.027*cos(a*7.4))*v)
        crest=(.014+.051*sin(pi*v)+.011*sin(9*pi*u+.72*v))*(.57+.37*abs(a))
        return q+scale*(.009+crest)
    g.patch(roll,topcoat,39,8,.022)
    def collar(u,v):
        a=u*2-1
        q=panel(u,0)
        extent=V((a*.013,.017,-.007))*scale
        radius=(.98+.22*a*a)*scale
        n=V((.21*a,sin(v*pi),-cos(v*pi)))
        return P(q.p+extent+n*(radius*.031)+Z*.011,n,q.w)
    g.patch(collar,topcoat,36,7,.017)
    for j in range(2):
        f=window(panel,.061,.936,.105+j*.04,.139+j*.04,.004)
        g.patch(f,underfur,25,3,.012)
    rng=g.rng
    for j,count in enumerate([15,17,19]):
        for i in range(count):
            u=clamp((i+.5+rng.uniform(-.32,.32))/count)
            a=2*u-1
            if abs(a)<.09 and j==0:continue
            q=roll(u,.13+.31*j)+.003
            w=rng.uniform(.024,.039)
            h=rng.uniform(.134,.211)*(1+.25*abs(a))
            sway=-a*rng.uniform(.042,.118)+rng.uniform(-.027,.027)
            grow(g,q,(w*scale,h*scale),sway*scale,scale*(.025-.008*j),rng.choice([topcoat,pelt,hackle,topcoat]),(u*.9,j*.137+.008),scale)
    for i in range(32):
        u=(i+.5+rng.uniform(-.23,.23))/32
        q=panel(u,.954+rng.uniform(-.023,.018))
        h=rng.uniform(.081,.149)
        grow(g,q,(rng.uniform(.016,.026)*scale,h*scale),rng.uniform(-.035,.035)*scale,.037*scale,rng.choice([pelt,underfur,topcoat]),(u*.91,.84),scale)
    for side in [0,1]:
        sign=side*2-1
        for i in range(11):
            v=.25+.061*i+rng.uniform(-.018,.018)
            q=panel(.023+side*.954,v)
            grow(g,q,(.019*scale,rng.uniform(.075,.14)*scale),sign*.036*scale,.029*scale,rng.choice([underfur,pelt,topcoat]),(.14+rng.random()*.52,.43),scale)
        q=roll(.042+.916*side,.187)+.014*scale
        g.disk(q,[(-.014,.034),(.007,.034),(.012,.028)],iron,10)
        g.stud(q+.012*scale,.012*scale,rivet)
        target=joint("pauldron_l" if side else "pauldron_r","tail")
        def loop(u,v):
            x,y,z=profile([(0,1.017,.071,.45),(.21,1.13,.139,.365),(.47,1.17,.183,.248),(.77,1.14,.19,.119),(1,1.108,.127,.025)],v)
            p=V((target.x*x+sign*(u-.5)*.075*scale,top+(y+.006*sin(pi*u))*scale,-z*scale))
            return P(p,(.14*sign,sin(v*pi),-cos(v*pi)),"spine_04")
        g.patch(loop,dark,4,14,.013)
        for u in [0,1]:
            g.pipe([loop(u,v) for v in series(14)],.004,edgehide,6)
            g.seam([loop(.08+.84*u,v)+.001 for v in series(24)],("leather","675541"))
        g.pipe([q,q.mix(loop(.5,0),.5)+.007,loop(.5,0)],.018,dark,7)

def profile(rows,y):
    for a,b in zip(rows,rows[1:]):
        if y<=b[0]:
            t=clamp((y-a[0])/(b[0]-a[0]))
            return tuple(lerp(start,end,t) for start,end in zip(a[1:],b[1:]))
    return rows[-1][1:]
