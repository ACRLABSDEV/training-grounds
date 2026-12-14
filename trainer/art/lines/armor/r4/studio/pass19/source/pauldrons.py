from forge import *

def spaulders(g,sample,specbones):
    for s,k in [(1,"_l"),(-1,"_r")]:
        pauldron=blend("pauldron"+k,"spine_04",.714 if s==1 else .052)
        arm="upper_arm"+k
        origin=V(specbones[arm]["head"])
        elbow=V(specbones[arm]["tail"])
        height=(origin.y-V(specbones["spine_01"]["head"]).y)/.525
        width=abs(origin.x)/.324
        def local(x,y,z):return origin+V((s*x*width,y*height,z*height))
        def sling(u,v):
            n=V((s*.87*cos(tau*u),.49*cos(tau*u),sin(tau*u)))
            d=local(.134,-.224,-.006)
            d+=V((s*.52,-.89,0))*(v-.5)*.041
            skin=sample(d,n) if sample else None
            if skin:return skin+.018
            return P(d+n*.142,n,blend(arm,"upper_arm_twist"+k,.14))
        def cuff(u,v):
            n=V((s*.87*cos(tau*u),.49*cos(tau*u),sin(tau*u)))
            d=origin.lerp(elbow,.75+.147*v)
            p=sample(d,n) if sample else None
            return (p if p else P(d+n*.137,n,blend(arm,"upper_arm_twist"+k,.6)))+(.016+.007*sin(pi*v))
        g.patch(cuff,dark,24,4,.009,True)
        for v in [.04,.94]:hem(g,cuff,v,.003,edgehide,True,24)
        g.seam([cuff(u,.696)+.001 for u in series(43)],("leather","7f6951"))
        g.patch(sling,dark,18,2,.008,True)
        for v in (0,1):hem(g,sling,v,.0032,edgehide,True,18)
        def bolster(u,v):
            a=(u-.5)*(2.58+.38*sin(pi*v))+.23*(1-u)**2
            n=V((s*.871*cos(a),.49*cos(a),sin(a)))
            d=local(.118,-.194,-.007)+V((-s*.47,.88,.011))*(.185*v+.025*abs(2*u-1)**2)
            skin=sample(d,n) if sample else None
            b=skin if skin else P(d+.143*n,n,blend(arm,"clavicle"+k,.5*v))
            return b+(.031+.019*sin(pi*u)*(.37+.63*v))
        g.patch(bolster,dark,16,6,.014)
        for v in [.01,.99]:hem(g,bolster,v,.005,edgehide,N=16)
        for u in [.016,.984]:
            g.pipe([bolster(u,v) for v in series(7)],.006,edgehide)
            for v in [.18,.48,.78]:g.stud(bolster(.058+.884*u,v),.007,edgehide)
        if s>0:
            sections=[
                (0,.506,.776,-.127,2.045,2.091),
                (.08,.49,.799,-.125,2.074,2.149),
                (.18,.489,.81,-.116,2.112,2.188),
                (.31,.495,.793,-.104,2.158,2.201),
                (.49,.555,.784,-.065,2.176,2.204),
                (.60,.612,.767,-.006,2.177,2.192),
                (.82,.637,.752,.041,2.186,2.184),
                (1,.635,.706,.065,2.183,2.169)]
        else:
            sections=[
                (0,.482,.815,-.233,2.042,2.166),
                (.08,.482,.837,-.217,2.086,2.205),
                (.18,.488,.856,-.202,2.126,2.241),
                (.31,.511,.798,-.172,2.171,2.24),
                (.49,.542,.701,-.131,2.2,2.238),
                (.60,.569,.653,-.104,2.199,2.231),
                (.82,.587,.632,-.078,2.202,2.218),
                (1,.578,.609,-.069,2.199,2.205)]
        def profile(v):
            for a,b in zip(sections,sections[1:]):
                if v<=b[0]:return [lerp(x,y,(v-a[0])/(b[0]-a[0])) for x,y in zip(a[1:],b[1:])]
        def shell(u,v):
            inner,tip,z,yk,yt=profile(v)
            blade=sin(pi*u)
            x=lerp(inner,tip,u)-.009*cos(2*pi*v)*sin(pi*u)
            z-=.013*blade*cos(v*pi)+.018*u**3
            y=lerp(yk,yt,u)+.019*blade-.009*sin(pi*u)**2*cos(pi*v)
            if s>0:
                z-=.047*clamp((z+.13)/.182)
                y-=.012*clamp((z+.102)/.13)
            a=lerp(-1.34,.87,min(v/.74,1))
            w=blend(pauldron,arm,.012*(1-u))
            n=V((s*(.44*u-.34*u**6),cos(a),sin(a)))
            return P(local(x-.324,y-1.922,z-.052),n,w)
        g.patch(shell,navy,18,16,.02)
        for sign in [1,-1]:
            def trim(u,v):
                pos=.363+.137*v
                return shell(u,.5+sign*pos)+.008
            g.patch(trim,("brass","d6a474"),18,3,.012)
            hem(g,trim,1,.007,gold,N=22)
            for u in [.092,.44,.896]:
                g.stud(trim(u,.53),.007,bronze)
            def wing(u,v):
                q=shell(u*.92,.5+sign*.472)+(-.005)
                d=V((s*.012,-.019 if sign>0 else -.029,sign*.013))
                return q.slide(d*v*(.81+.27*sin(pi*u)))
            g.patch(wing,iron,18,4,.018)
            hem(g,wing,1,.006,rimsteel,N=18)
            p=bolster(.193 if sign==-1 else .655,.362)+.012
            q=wing(.32,.72)
            path=[p,p.mix(q,.56)+.022,q]
            g.pipe(path,[.016,.022,.024],dark,7)
            g.pipe([p+.011,path[1]+.018,q+.018],.003,edgehide,5)
            g.stud(p+.015,.011,("leather","453930"))
            g.stud(q+.016,.01)
        def skirt(u,v):
            q=shell(.976,.027+.946*u)+(-.011)
            n=V((s,.11,(u-.48)*1.77))
            p=shell(.756,.027+.946*u)+(-.006)
            fall=(.046+.029*sin(pi*u)+.012*(1-u)**2) if s==1 else (.011+.031*(1-u)**3)
            p=p.slide(V((s*(.02 if s>0 else -.013),-fall,.007*sin(pi*u))))
            return P(q.p.lerp(p.p,v),n,q.w)+(.008*sin(pi*v))
        g.patch(skirt,iron,18,5,.015)
        hem(g,skirt,.91,.007,rimsteel,N=16)
        def skirt_cap(u,v):
            q=skirt(u,.584)
            bump=.01*sin(pi*v)+.003
            return q.slide(V((-s*.017,-(.027 if s>0 else .019),.0))*v)+bump
        g.patch(skirt_cap,navy,15,4,.015)
        hem(g,skirt_cap,.85,.005,iron,N=15)
        for edge in [0,1]:
            def bridge(u,v):
                top=shell(.229+.56*u,.196+.565*edge)+(-.026)
                root=bolster(.181+.572*edge+(1-2*edge)*.216*u,.426+.224*u)
                p=root.mix(top,v)
                p.n=V((s*(.38+.72*u),.13,-.47+.74*edge)).normalized()
                return p+(.009+.021*sin(pi*v))
            g.patch(bridge,("leather","303f3f"),12,9,.013)
            for i in [0,1]:
                g.pipe([bridge(i,v)+.005 for v in series(9)],.006,("leather","4a4037"),6)
            for layer in range(3 if edge else 2):
                def cuff_flare(u,v):
                    return bridge(.04+.937*u,.026+.254*layer+(.299-.037*u)*v+.078*sin(pi*u))+(.012+.01*v+.005*layer)
                g.patch(cuff_flare,("leather","394340" if edge else "212e2f"),10,4,.012)
                hem(g,cuff_flare,.92,.006,("leather","4a4843" if edge else "2d3332"),N=10)
                for u in [.096,.879]:g.stud(cuff_flare(u,.58)+.003,.009,("leather","54493e"))
        def gore(u,v):
            top=shell(.075+.106*sin(pi*u),.086+.829*u)+(-.011)
            root=bolster(.267+.413*u,.838)
            p=root.mix(top,v)
            a=(u-.5)*pi*.846
            p.n=V((-s*cos(a),-.27,sin(a))).normalized()
            return p+(.023*sin(pi*v))
        g.patch(gore,("leather","312b2b"),12,7,.022)
        for u in [.038,.962]:
            g.pipe([gore(u,v) for v in series(7)],.006,("leather","463c32"),6)
        def haunch(u,v):
            top=shell(.948-.117*u,.222+.574*u)+(-.009)
            bottom=bolster(.185+.552*u,.362)
            p=bottom.mix(top,v)
            if s==1:p.p.z+=.04*max(0,1-3*u)*sin(pi*v)
            a=(u-.5)*1.57+.07
            p.n=V((s*cos(a),-.13,sin(a))).normalized()
            return p+(.023+.026*sin(pi*v))
        g.patch(haunch,("leather","252b2b"),15,8,.02)
        for j in range(3):
            def lower(u,v):
                ripple=.062*sin(pi*u)+.038*abs(2*u-1)**2
                w=.029+.216*j+.277*v+ripple
                q=haunch(u,w)
                return q+(.019+.017*(1-v)+.012*sin(pi*v))
            g.patch(lower,("leather","343c3a" if j==1 else "2d3534"),12,4,.018)
            hem(g,lower,.079,.007,("leather","424640"),N=16)
        for u in [.042,.945]:g.pipe([haunch(u,v)+.012 for v in series(11)],.009,dark,6)
        if s==1:
            for j in [0,1]:
                q=shell(.48,.037)+.008
                if not j:q=wing(.61,.574)+.002
                r=P(local(.321,.142,-.266) if j else local(.314,.008,-.268),-Z,"spine_04")
                c=q.mix(r,.5)
                g.pipe([q,c,r],.008,dark,8)
                g.stud(r,.012,rimsteel)
                g.stud(q,.011,bronze)
        for v in (.23,.5,.77):
            def keel(u,t):
                c=(t-.5)*2
                p=shell(.052+.923*u,v+c*.105*sin(u*pi)**.44)
                q=sin(u*pi)*(.013+.016*(1-abs(c)))+.003
                return p+q
            g.patch(keel,rimsteel if v==.5 else iron,12,4,.008)
        p=shell(.498,.993)+.003
        p.n=V((s*.22,.174,.967)).normalized()
        p=p.slide(-Y*.012)
        scale=.67 if s>0 else .45
        rims=[(-.096,-.005),(-.093,.037),(-.048,.035),(0,.052),(.048,.035),(.093,.033),(.097,-.01),(.062,-.032),(.014,-.025),(0,-.04),(-.014,-.025),(-.061,-.032)]
        g.plaque(p,[(a*scale,b*scale) for a,b in rims],.021*scale,navy,edge=iron)
        g.plaque(p+(.018*scale),outline(.068*scale,.056*scale),.014*scale,rimsteel,edge=pearl)
        g.plaque(p+(.028*scale),outline(.055*scale,.051*scale),.009*scale,navy,edge=iron)
        g.jewel(p+(.035*scale),.032*scale,rare,1.08,cut=4)
        for j in [-1,1]:g.stud((p+(.026*scale)).slide(X*(j*.07*scale)+Y*.007),.009*scale,bronze)
        g.pipe([shell(0,v) for v in series(18)],.008,rimsteel,6)
        g.pipe([shell(1,v) for v in series(18)],.008,iron,6)

