from forge import *

def spaulders(g,sample,specbones,spec):
    for s,k in [(1,"_l"),(-1,"_r")]:
        pauldron=blend("pauldron"+k,"spine_04",.79)
        arm="upper_arm"+k
        origin=V(specbones[arm]["head"])
        elbow=V(specbones[arm]["tail"])
        height=(origin.y-V(specbones["spine_01"]["head"]).y)/.525
        width=abs(origin.x)/.324
        def local(x,y,z):return origin+V((s*x*width,y*height,z*height))
        axis=(elbow-origin).normalized()
        outside=V((s*.88,.47,0)).normalized()
        forward=s*axis.cross(outside).normalized()
        def sleeve(u,v):
            a=tau*u
            n=outside*cos(a)+forward*sin(a)
            t=.083+.45*v+.035*cos(a+.62)
            d=origin.lerp(elbow,t)
            skin=sample(d,n) if sample else None
            q=skin or P(d+n*.112,n,blend(arm,"upper_arm_twist"+k,.59*v))
            rise=sin(pi*v)
            peak=cos(2*a+1.5*v)
            fold=cos(6*a+.9*sin(6*v))+.66*cos(3*a-9*v)
            return q+(.012+.013*rise-.006*peak*rise+.005*fold*rise)
        def cuff(u,v):
            q=sleeve(u,.852+.156*v)
            return q+(.01+.006*sin(pi*v))
        rows=[]
        for j,v in enumerate(series(8,0,.849)+[0,.13,.38,.84,1,1]):
            row=[]
            for u in series(28)[:-1]:
                p=sleeve(u,v) if j<=8 else cuff(u,v)
                if j==14:p=p+(-.035)
                fall=.93+.09*sin(8*pi*u+4*v)+.084*cos(8*pi*u)+.06*sin(6*pi*u-9*v)
                row.append(g.add(p,(u,min(1,j/8)),fall*(.45 if j in [0,8,14] else 1)))
            g.sewn.update(row)
            rows.append(row)
        hide_band=[dark,edgehide,("leather","572328"),("leather","47202a"),hide,dark]
        g.grid(rows,lambda i,j:("leather","7b3828") if j<8 else hide_band[j-8],True)
        for u in [.026,.846]:g.stud(cuff(u,.52),.01,brass)
        p=cuff(.936,.52)
        g.plaque(p,outline(.031,.029),.009,brass,up=-axis,edge=gold)
        g.stud(p+.009,.013,navy)
        def shell(u,v):
            a=(v-.5)*2.74
            edge=abs(2*v-1)
            front=max(0,sin(a))
            x=lerp(-.051+.064*edge**2-.028*front**2,.542-.069*edge**2,u)
            x-=.021*sin(pi*u)*edge**2
            dome=max(0,sin(pi*u))
            y=-.086+.221*cos(a)+.046*dome+.031*u
            y+=.019*u**5-.057*(1-u)**3-.035*edge**3*dome+.018*front**2
            pad=(.038*dome**.68+.037*(1-u)**2+.027*dome**.68*(1-u))*front**2
            z=(.201+.052*dome+.011*u+pad)*sin(a)-.018*u
            w=blend(pauldron,"neck",.192*(1-u)**.65)
            n=V((s*(.25*u-.31*(1-u)**3),cos(a),sin(a)))
            return P(local(x,y-.009*(s>0),z),n,w)
        blue=("steel","3869a9")
        deep=("steel","182845")
        amber=("brass","bb782e")
        bright=("brass","ffc55e")
        well=("brass","60311d")
        alloy=blue if s>0 else amber
        crest=rimsteel if s>0 else bright
        shoulder=[]
        sections=[(0,.012),(.022,.023),(.078,.021),(.103,.001),(.125,-.003),
                  *[(u,0) for u in series(12,.151,.833)],
                  (.86,-.004),(.881,.002),(.904,.018),(.977,.023),(1,.012)]
        rail=[.008,.017,.015,-.004,0,0,0,0,-.004,.004,.014,.022,.025]
        rim=brass if s<0 else rimsteel
        raised=[rim,rim,well if s<0 else deep,alloy,alloy,alloy,alloy,alloy,
                bronze if s<0 else deep,alloy,crest,crest]
        rear=[bronze,brass,deep,blue,blue,blue,navy,deep]
        rim_steps=[(i,t) for i in range(39) for t in ([0,.5] if i<=30 or i in (34,35,38) else [0])]
        for j,(u,h) in enumerate(sections):
            pts=[]
            dome=max(0,sin(pi*u))
            for i in range(25):
                t=i/24
                a=min(i,24-i)
                q=shell(u,t)+h
                lift=rail[a]*dome**.74
                if i<4 and s>0:lift*=.85
                if i>20 and s>0:lift*=.75
                if 3<=a<=8:lift+=.003*sin(pi*dome+t*15)
                pts.append(q+lift)
            front=pts[-1]
            back=pts[0]
            tip=local(.046+.343*u,-.147-.064*dome+.084*u**3,-.013)
            for v in [.23,.51,.82,1]:
                n=V((.15*s,-v,1-v))
                p=front.p.lerp(tip,v)+V((0,-.031*sin(pi*v),.014*sin(pi*v)))
                pts.append(P(p,n,front.w)+h*v)
            heel=local(.047+.328*u,-.134-.12*dome+.072*u**3,-.125-.035*dome)
            for v in [.4,.76,1]:
                p=tip.lerp(heel,v)-Y*(.012*sin(pi*v))
                pts.append(P(p,-Y,back.w)+h)
            for v in [.067,.178,.234,.47,.695,.836,.881]:
                n=V((s*(u-.5)*.75,-.74*(1-v),-1))
                p=heel.lerp(back.p,v)
                bulge=.036*dome+.007
                d=.014 if v==.067 else .009 if v==.178 else -.007 if v==.234 else -.004 if v>.8 else .005
                pts.append(P(p,n,back.w)+((d+bulge*sin(pi*v))*dome**.68+h*(1-v)))
            row=[]
            for i,t in rim_steps:
                q=pts[i]
                if t:
                    q=q.mix(pts[(i+1)%len(pts)],t)
                    bend=2*q.p-pts[i-1].p-pts[(i+2)%len(pts)].p
                    q=q.slide(bend*(.027 if i>=23 else .0625))
                light=.73+.21*dome+.077*cos((i+t)*.62+u*4)
                if i in (3,8,16,21,34,37) or j in (4,17):light*=.56
                if i in (1,11,13,23,32) or j in (1,20):light*=1.23
                if i>=32:light*=.77+.45*dome
                plate_u=.032+.436*(u if s<0 else 1-u)
                if j in (0,1,19,20,21):
                    buff=max(0,cos(i*2.78+s)*sin(i*5.62+.53*j))
                    light=tuple(light*(1+t*buff) for t in (.09,.38,1.8))
                row.append(g.add(q,(plate_u,.023+.954*(i+t)/len(pts)),light,plated=True))
            shoulder.append(row)
        def paint(i,j):
            i=rim_steps[i][0]
            if j in (0,21):return bright
            if j in (1,20):return brass
            if j in (2,19):return bronze
            if j in (3,18):return well if s==-1 else navy
            if i>=31:return rear[i-31]
            if i>=24:return navy if i in (24,30) else dark
            if i<2 and s<0:return bright if i==0 else brass
            if i>=22 and s>0:return brass
            return raised[min(i,23-i)]
        g.grid(shoulder,paint,True)
        for side in [0,-1]:
            edge=shoulder[side]
            inner=side==0
            boss=local(-.007 if inner else .489,.047,-.012)
            border=[(.76,-.005,bronze),(.42,.012,dark)] if inner else [
                (.946,.014,bright),(.804,.018,brass),(.766,.007,bronze),(.722,.003,navy),
                (.67,.012,iron),(.588,.019,blue),(.358,.03,blue),(.228,.022,deep)]
            prev=edge
            for m,(r,x,finish) in enumerate(border):
                ring=[]
                for i,idx in enumerate(edge):
                    point=g.xyz[idx]
                    p=boss.lerp(V((point.x,point.z,-point.y)),r)
                    p.x+=x*s
                    n=V((s if not inner else -s,0,0))
                    q=P(p,n,g.weights[idx])
                    uv=(.75+s*(p.z-boss.z)*.856,.23+(p.y-boss.y)*.904)
                    value=[1.19,1,.55,.45,.97,1.25,1,.46][m]
                    step=sum(rim_steps[i])
                    value*=.88+.142*sin(step*.37)+.073*cos(step*2.4+s)
                    if m<2 and not inner:
                        buff=max(0,cos(1.62*step+s*.89)*sin(2.51*step-1.12*m))
                        value=tuple(value*(1+t*buff) for t in (.12,.54,2.6))
                    ring.append(g.add(q,uv,value,plated=True))
                g.grid([prev,ring],finish,True)
                prev=ring
            g.face(ring,dark if inner else deep,False)
            if not inner:
                normal=V((s,-.384,0)).normalized()
                pivot=P(boss+X*s*.027,normal,pauldron)
                g.disk(pivot,[(-.025,.069),(.005,.073),(.015,.06),(.016,.058)],
                       lambda i,j:[navy,brass,bright][j],12,phase=pi/12)
                g.disk(pivot,[(.015,.058),(.021,.054),(.024,.042)],deep,12,phase=pi/12)
                g.jewel(pivot+.023,.029,rare,1.167,cut=4)
                for v in [.293,.706]:
                    a=shell(1,v)
                    place=boss.lerp(a.p,.865)+X*(s*.019)
                    g.stud(P(place,X*s,a.w),.014,bright,8)
        for u in [.208,.785]:
            i=min(range(len(sections)),key=lambda j:abs(sections[j][0]-u))
            idx=shoulder[i][rim_steps.index((36,0))]
            p=g.xyz[idx]
            q=P((p.x,p.z,-p.y),(s*(u-.5)*.9,.12,-1),g.weights[idx])
            g.disk(q,[(-.01,.018),(.005,.021),(.01,.015)],bronze,8)
            g.stud(q+.011,.012,gold,8)
        if s<0:
            base=P(local(.428,.203,-.065),(s*.484,.84,-.17),pauldron)
            g.disk(base,[(-.078,.106),(.009,.101),(.023,.091),(.03,.079)],lambda i,j:[well,brass,gold][j],16,up=Z)
            def spur(u,v):
                a=u*tau
                axis=local(.35+.251*v,.142+.15*v+.112*v*v,-.044-.06*v)
                n=V((-s*cos(a)*(.68+.25*v),cos(a)*(.72-.28*v),sin(a))).normalized()
                radius=.101*(1-v)**.98+.001
                flange=.009*exp(-((v-.515)/.074)**2)
                return P(axis+n*(radius+flange),n,pauldron)
            g.patch(spur,lambda i,j:bronze if j<5 else gold if j in [6,7] or i in [0,1,12,13] else brass,14,13,0,True)
        p=shell(.498,.989)+.011
        p.n=V((s*.22,.174,.967)).normalized()
        p=p.slide(Y*.024)
        g.disk(p,[(-.061,.069),(-.008,.071),(.012,.058)],navy,10,aspect=.68)
        scale=1.05 if s>0 else .96
        rims=[(-.096,-.005),(-.093,.037),(-.048,.035),(0,.052),(.048,.035),(.093,.033),(.097,-.01),(.062,-.032),(.014,-.025),(0,-.04),(-.014,-.025),(-.061,-.032)]
        g.plaque(p,[(a*scale,b*scale) for a,b in rims],.021*scale,navy,edge=iron)
        g.plaque(p+(.018*scale),outline(.068*scale,.056*scale),.014*scale,rimsteel,edge=pearl)
        g.plaque(p+(.028*scale),outline(.055*scale,.051*scale),.009*scale,navy,edge=iron)
        g.jewel(p+(.035*scale),.032*scale,rare,1.08,cut=4)
        for j in [-1,1]:g.stud((p+(.026*scale)).slide(X*(j*.07*scale)+Y*.007),.009*scale,bronze)
        if s>0:
            import stow
            stow.harness(g,spec)
