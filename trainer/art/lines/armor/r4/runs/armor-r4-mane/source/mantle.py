from forge import *

pelt=("cloth","0b504b")
underfur=("cloth","142d31")
topcoat=("cloth","193f40")
hackle=("cloth","28524a")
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
        (hip,depth*1.82,1.07),
        (waist,depth*1.64,1.06),
        (waist+.14*scale,depth*1.35,1.078)]
    for j in range(15):
        y=lerp(waist+.171*scale,top+.036*scale,j/14)
        zbase=body_depth(min(y,top-.05*scale),depth*.9)
        drape_profile.append((y,zbase+(.023+.106*smooth((shoulder.y+.036*scale-y)/(.34*scale)))*scale,1.032+.057*sin(pi*j/14)))
    def panel(u,v):
        a=2*u-1
        b=abs(a)
        root=top+scale*(.007+.017*cos(2*pi*u)-.053*b**3)
        bottom=hemline+scale*(.075*b**2+.034*cos(5*pi*u+.08)+.019*sin(9*pi*u)+.01*cos(21*pi*u))
        y=lerp(root,bottom,v)+.045*scale*v*(1-v)*sin(a*pi)
        z,r=profile(drape_profile,y)
        edge=.014*sin(4*pi*v+1.7*a)+.009*cos(8*pi*v)
        x=half*r*a+scale*(edge*b**6+.022*sin(v*4.8+.51)*v-.033*v*v)
        spread=smooth((v-.13)/.64)
        fold=u*4.10+.12*sin(6*u+4*v)-.29*v+.067*cos(10*u+4.5*v)
        wave=cos(tau*fold)+.27*sin(tau*fold*2+.34)+.38*cos(3*tau*u+.5*v)
        folds=(.008+.034*spread)*wave
        curl=(.061*smooth((y-shoulder.y+.096*scale)/(.175*scale))+.09*spread)*b**2+.012*b**8*sin(5.7*v+2*a)*spread
        z=-(z+scale*(folds-curl+.013*sin(9*u+3*v)*spread))
        n=V((a*.32+.55*sin(tau*fold)*(.32+spread),.1-.4*v,-1))
        w=ramp(y,levels)
        w=blend(w,"clavicle_l" if a>0 else "clavicle_r",.67*b*b*smooth((y-shoulder.y+.225*scale)/(.24*scale)))
        if y<waist:
            swing=ramp(y,[(joint("tabard_03").y,"tabard_03"),(joint("tabard_02").y,"tabard_02"),(joint("tabard_01").y,"tabard_01")])
            w=blend(w,swing,.26*smooth((waist-y)/(.65*scale)))
        w=blend(w,"spine_04",smooth((y-hip)/(.19*scale))*smooth((a-.23)/.51)*smooth((top-y)/(.158*scale)))
        return P((x,y,z),n,w)
    start=len(g.xyz)
    g.patch(panel,pelt,48,35,.012*scale)
    for i in range(start,len(g.xyz)):
        uv,old=g.uv[i]
        u,v=uv
        arc=u*4.10+.12*sin(6*u+4*v)-.29*v+.067*cos(10*u+4.5*v)
        ridge=cos(tau*arc)*.56+sin(tau*arc*2+.34)*.23+.21*cos(3*tau*u+.5*v)
        g.uv[i]=(uv,old*(1+.77*ridge*smooth((v-.11)/.43))*(.65+.54*smooth((v-.12)/.49)))
    for u in [0,1]:
        g.pipe([panel(u,v) for v in series(34)],.007*scale,binding,6)
        g.pipe([panel(.012+.976*u,v)+.003*scale for v in series(34,.24,.988)],.003*scale,welt,5)
    hem(g,panel,1,.009*scale,binding,N=48)
    def roll(u,v):
        a=2*u-1
        q=panel(u,.001+(.105+.04*abs(a)**2+.013*cos(a*7.4))*v)
        crest=(.009+.045*sin(pi*v)+.008*sin(9*pi*u+.72*v))*(.28+.72*abs(a))
        return q+scale*(.009+crest)
    g.patch(roll,topcoat,40,7,.014)
    def collar(u,v):
        a=u*2-1
        q=panel(u,0)
        extent=V((a*.006,-.011,-.016))*scale
        radius=(.57+.75*a*a)*scale
        n=V((.21*a,sin(v*pi),-cos(v*pi)))
        return P(q.p+extent+n*(radius*.031)+Z*.011,n,q.w)
    g.patch(collar,topcoat,36,7,.017)
    for j in range(2):
        f=window(panel,.05,.95,.076+j*.026,.105+j*.029,.003)
        g.patch(f,underfur,25,3,.012)
    rng=g.rng
    for j,count in enumerate([15,17,19]):
        for i in range(count):
            u=clamp((i+.5+rng.uniform(-.32,.32))/count)
            a=2*u-1
            if abs(a)<.22 and j<2:continue
            q=roll(u,.13+.31*j)+.003
            w=rng.uniform(.025,.048)
            h=rng.uniform(.13,.206)*(1+.14*abs(a))
            sway=-a*rng.uniform(.042,.118)+rng.uniform(-.027,.027)
            grow(g,q,(w*scale,h*scale),sway*scale,scale*(.062-.006*j),rng.choice([topcoat,pelt,hackle,topcoat]),(u*.9,j*.137+.008),scale)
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
        q=roll(.05+.90*side,.33)+.014*scale
        g.disk(q,[(-.014,.034),(.007,.034),(.012,.028)],iron,10)
        g.stud(q+.012*scale,.012*scale,rivet)
        target=joint("pauldron_l" if side else "pauldron_r","tail")
        anchor=P((.91*target.x,target.y+.087*scale,target.z-.184*scale),-Z,"clavicle_l" if side else "clavicle_r")
        g.pipe([q,q.mix(anchor,.53)+.012,anchor],[.017,.021,.018],dark,8)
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
