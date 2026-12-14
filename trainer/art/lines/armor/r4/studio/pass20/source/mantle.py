from forge import *

pelt=("cloth","0c3232")
underfur=("cloth","0c2726")
topcoat=("cloth","123435")
hackle=("cloth","253f3b")
binding=("leather","202925")
welt=("leather","273834")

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
    if torso:
        from mathutils.bvhtree import BVHTree
        from mathutils.geometry import barycentric_transform
        mesh=torso.data
        mesh.calc_loop_triangles()
        vs=[V((v.co.x,v.co.z,-v.co.y)) for v in mesh.vertices]
        fs=[tuple(f.vertices) for f in mesh.loop_triangles]
        wt=[{torso.vertex_groups[c.group].name:c.weight for c in v.groups} for v in mesh.vertices]
        tree=BVHTree.FromPolygons(vs,fs,all_triangles=True)
        def sample(x,y):
            p,n,index,dist=tree.ray_cast(V((x,y,-1)),Z,2)
            if p is None or p.z>-.017:return None
            ids=fs[index]
            q=barycentric_transform(p,*(vs[i] for i in ids),X,Y,Z)
            w={}
            for i,f in zip(ids,q):
                for k,t in wt[i].items():w[k]=w.get(k,0)+t*max(0,f)
            return P(p,-Z,w)
    
    else:
        def sample(x,y):return None
    drape_profile=[
        (hemline-.16*scale,depth*3.1,1.20),
        (mid+.256*scale,depth*2.78,1.15),
        (knee+.353*scale,depth*2.16,1.06),
        (hip,depth*1.716,1.071),
        (waist,depth*1.486,1.044),
        (waist+.103*scale,depth*1.36,1.048),
        (waist+.178*scale,depth*1.244,1.01),
        (shoulder.y,depth*.958,.834),
        (top,depth*.637,.642)]
    def panel(u,v):
        a=2*u-1
        b=abs(a)
        root=top+scale*(-.013+.012*cos(2*pi*u)-.029*b**3-.006*a)
        bottom=hemline+scale*(.075*b**2+.034*cos(5*pi*u+.08)+.019*sin(9*pi*u)+.01*cos(21*pi*u))
        y=lerp(root,bottom,v)+.032*scale*v*(1-v)*sin(a*pi)
        z,r=profile(drape_profile,y)
        edge=.014*sin(4*pi*v+1.7*a)+.009*cos(8*pi*v)
        loose=smooth((top-y-.33*scale)/(.27*scale))
        x=half*r*a-scale*.097*max(0,-a)**1.17*smooth((waist+.256*scale-y)/(.357*scale))+scale*(edge*b**6+.022*sin(v*4.8+.51)*v-.033*v*v)*loose
        spread=smooth((v-.16)/.61)
        fold=u*4.10+.12*sin(6*u+4*v)-.29*v+.067*cos(10*u+4.5*v)
        wave=cos(tau*fold)+.27*sin(tau*fold*2+.34)+.38*cos(3*tau*u+.5*v)
        folds=(.007+.034*spread)*wave
        curl=(.019+.069*spread)*b**2+.012*b**8*sin(5.7*v+2*a)*spread
        z=-(z+scale*(folds-curl+.013*sin(9*u+3*v)*spread))
        n=V((a*.32+.55*sin(tau*fold)*(.32+spread),.1-.4*v,-1))
        w=ramp(y,levels)
        w=blend(w,"spine_04",smooth((y-hip)/(.19*scale))*smooth((a-.23)/.51)*smooth((top-y)/(.158*scale)))
        free=P((x,y,z),n,w)
        match=smooth((y-waist-(.001+.053*(1-abs(a))+.041*smooth((a+.05)/.867))*scale)/((.082+.087*max(0,a)+.015*(1-abs(a)))*scale))
        if match<=0:return free
        notch=smooth((y-waist-.087*scale)/(.113*scale))*smooth((top-y+.042*scale)/(.089*scale))
        left=half*(-.066+.165*notch)
        right=half*(.739-.148*sin(pi*v)**2)
        x=lerp(left,right,u)
        p=sample(x,y)
        if not p:
            for j in range(1,9):
                p=sample(x*(1-.08*j),y)
                if p:break
        if not p:p=P((x,y,-.153*scale),-Z,"spine_04")
        if a>0:p.w=blend(p.w,"spine_04",.52*smooth((a-.378)/.556))
        p=p+scale*(.016+.002*wave+.01*smooth((x-.133*scale)/(.09*scale)))
        q=free.mix(p,match)
        swell=smooth((u-.56)/.44)*smooth((y-waist-.053*scale)/(.184*scale))*smooth((top-y-.035*scale)/(.17*scale))
        q.p+=V((swell*half*.207,.011*scale*swell,.012*scale*swell))
        q.w=blend(q.w,"spine_04",.41*swell)
        return q
    start=len(g.xyz)
    g.patch(panel,pelt,46,41,.006*scale)
    for i in range(start,len(g.xyz)):
        uv,old=g.uv[i]
        u,v=uv
        arc=u*4.10+.12*sin(6*u+4*v)-.29*v+.067*cos(10*u+4.5*v)
        ridge=cos(tau*arc)*.56+sin(tau*arc*2+.34)*.23+.21*cos(3*tau*u+.5*v)
        g.uv[i]=(uv,old*(1+.77*ridge*smooth((v-.08)/.43))*(.71+.48*smooth((v-.12)/.49)))
    for u in [0,1]:
        g.pipe([panel(u,v) for v in series(34)],.007*scale,binding,6)
        g.pipe([panel(.012+.976*u,v)+.003*scale for v in series(34,.24,.988)],.003*scale,welt,5)
    hem(g,panel,1,.009*scale,binding,N=48)
    def roll(u,v):
        q=panel(u,.003+(.028+.067*u**2)*v)
        return q+scale*(.002+(.007+.021*u)*sin(pi*v)+.003*sin(7*pi*u+.11*v))
    g.patch(roll,topcoat,35,4,.006)
    hem(g,roll,0,.008,topcoat,N=37)
    rng=g.rng
    for j,count in enumerate([12,13,14,12,11]):
        for i in range(count):
            u=.06+.902*(i+.52+rng.uniform(-.31,.31))/count
            base=.006+.044*j+rng.uniform(-.009,.012)
            w=rng.uniform(.045,.091)
            h=rng.uniform(.047,.117)*(1+.16*sin(u*pi))
            shift=rng.uniform(-.14,.058)-.047*sin(pi*u)
            r=rng.uniform(.007,.021)
            mat=rng.choice([pelt,topcoat,hackle,topcoat,underfur])
            def lock(s,t):
                side=2*s-1
                spread=w*(.47+.53*sin(t*pi))*(1-.963*t*t)
                x=u+spread*side+shift*(.35*t+.65*t*t)
                y=base+t*h+.012*side*side*(1-t)
                q=panel(clamp(x),max(.003,y))
                crown=(.003+r*(sin(2.31*t)**1.19)*(.55+.62*(1-abs(side)))+.01*t)*scale
                if j==0:crown+=.015*(1-t)
                return q+crown
            g.patch(lock,mat,2,4,.003,uvscale=(.108,.131))
    for i in range(32):
        u=(i+.5+rng.uniform(-.23,.23))/32
        q=panel(u,.954+rng.uniform(-.023,.018))
        h=rng.uniform(.081,.149)
        grow(g,q,(rng.uniform(.016,.026)*scale,h*scale),rng.uniform(-.035,.035)*scale,.037*scale,rng.choice([pelt,underfur,topcoat]),(u*.91,.84),scale)
    for side in [0,1]:
        sign=side*2-1
        for i in range(11):
            v=.472+.041*i+rng.uniform(-.018,.018)
            q=panel(.023+side*.954,v)
            grow(g,q,(.019*scale,rng.uniform(.075,.14)*scale),sign*.036*scale,.029*scale,rng.choice([underfur,pelt,topcoat]),(.14+rng.random()*.52,.43),scale)
        if not side:continue
        q=roll(.896,.39)+.006*scale
        g.disk(q,[(-.011,.028),(.007,.028),(.012,.021)],iron,10)
        g.stud(q+.012*scale,.01*scale,rivet)
        target=joint("pauldron_l" if side else "pauldron_r","tail")
        anchor=P((.345*target.x,target.y+.082*scale,target.z-.128*scale),-Z,"clavicle_l" if side else "clavicle_r")
        g.pipe([q,q.mix(anchor,.47)+.008,anchor],[.016,.019,.014],dark,8)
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

