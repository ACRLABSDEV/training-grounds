from forge import *

sides=[(1,"_l"),(-1,"_r")]

def spaulders(g,sample,specbones):
    for s,k in sides:
        pauldron=blend("pauldron"+k,"spine_04",.235 if s==1 else .052)
        arm="upper_arm"+k
        def sling(u,v):
            n=V((s*.87*cos(tau*u),.49*cos(tau*u),sin(tau*u)))
            d=V((s*.458,1.698,.046))
            d+=V((s*.52,-.89,0))*(v-.5)*.041
            skin=sample(d,n) if sample else None
            if skin:return skin+.018
            return P(d+n*.142,n,blend(arm,"upper_arm_twist"+k,.14))
        def cuff(u,v):
            n=V((s*.87*cos(tau*u),.49*cos(tau*u),sin(tau*u)))
            d=V(specbones[arm]["head"]).lerp(V(specbones[arm]["tail"]),.75+.147*v)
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
            d=V((s*.442,1.728,.045))+V((-s*.47,.88,.011))*(.185*v+.025*abs(2*u-1)**2)
            skin=sample(d,n) if sample else None
            b=skin if skin else P(d+.143*n,n,blend(arm,"clavicle"+k,.5*v))
            return b+(.031+.019*sin(pi*u)*(.37+.63*v))
        g.patch(bolster,dark,16,6,.014)
        for v in [.01,.99]:hem(g,bolster,v,.005,edgehide,N=16)
        for u in [.016,.984]:
            g.pipe([bolster(u,v) for v in series(7)],.006,edgehide)
            for v in [.18,.48,.78]:g.stud(bolster(.058+.884*u,v),.007,edgehide)
        origin=V(specbones[arm]["head"])
        height=(origin.y-V(specbones["spine_01"]["head"]).y)/.525
        width=abs(origin.x)/.324
        def shell(u,v):
            def sample_profile(v):
                sections=[
                    (0,.478 if s==1 else .483,.806,-.152 if s==1 else -.173,2.02 if s==1 else 2.106,2.084 if s==1 else 2.113),
                    (.08,.473,.839,-.15 if s==1 else -.163,2.049 if s==1 else 2.124,2.149),
                    (.18,.474,.869,-.136 if s==1 else -.145,2.088 if s==1 else 2.145,2.188),
                    (.31,.495,.876,-.119,2.158,2.201),
                    (.49,.555, .881,-.065,2.176,2.204),
                    (.60,.612,.864,.009,2.177,2.192),
                    (.82,.637,.849,.148,2.186,2.184),
                    (1,.629,.818,.209,2.183,2.169)]
                if s<0:
                    sections=[
                        (0,.482,.815,-.233,2.042,2.166),
                        (.08,.478,.837,-.214,2.084,2.203),
                        (.18,.479,.856,-.194,2.121,2.237),
                        (.31,.495,.798,-.159,2.163,2.233),
                        (.49,.521,.701,-.110,2.188,2.228),
                        (.60,.548,.653,-.079,2.184,2.218),
                        (.82,.566,.632,-.043,2.181,2.201),
                        (1,.557,.609,-.027,2.174,2.184)]
                for a,b in zip(sections,sections[1:]):
                    if v<=b[0]:
                        return [lerp(x,y,(v-a[0])/(b[0]-a[0])) for x,y in zip(a[1:],b[1:])]
            inner,tip,z,yk,yt=sample_profile(v)
            blade=sin(pi*u)
            x=lerp(inner,tip,u)-.021*cos(2*pi*v)*sin(pi*u)
            z-=.013*blade*cos(v*pi)+.018*u**3
            y=lerp(yk,yt,u)+.019*blade-.009*sin(pi*u)**2*cos(pi*v)
            a=lerp(-1.34,.87,min(v/.74,1))
            w=blend(pauldron,arm,.012*(1-u))
            n=V((s*(.44*u-.34*u**6),cos(a),sin(a)))
            return P(origin+V((s*(x-.324)*width,(y-1.922)*height,(z-.052)*height)),n,w)
        g.patch(shell,navy,24,18,.02)
        def harness(u,v):
            r=.078+.843*u
            bottom=bolster(r,.751)
            top=shell(.364+.049*sin(pi*u),.041+.918*u)+(-.018)
            p=bottom.mix(top,v)
            a=(u-.5)*pi
            p.n=V((s*cos(a),.07,sin(a))).normalized()
            return p+.028*sin(pi*v)
        g.patch(harness,("leather","3f3530"),22,10,.028)
        for edge in [0,1]:
            def flange(u,v):
                top=shell(.364*(1-u)+.178*u,.041+.918*edge)+(-.018)
                root=bolster(.088+.818*edge,.763+.184*u)
                p=root.mix(top,v)
                p.n=V((s*.2,.007,-1+2*edge)).normalized()
                return p+.019*sin(pi*v)
            g.patch(flange,dark,9,9,.024)
            g.pipe([flange(1,j) for j in series(7)],.011,edgehide,6)
        for v in [.28,.87]:
            def lip(u,t):return harness(u,v+.106*t)+.013
            g.patch(lip,coal,17,2,.009)
            hem(g,lip,1,.005,edgehide,N=17)
        for t in range(2 if s>0 else 3):
            def lame(u,v):
                a=.081+.846*u
                p=harness(a,.482+.141*t+.11*v-.127*sin(pi*u))
                return p+(.03+.009*sin(pi*v)+.012*t)
            g.patch(lame,("leather","38413e"),14,4,.01)
            hem(g,lame,0,.005,("leather","52483d"),N=14)
        for sign in [1,-1]:
            def trim(u,v):
                pos=.363+.137*v
                return shell(u,.5+sign*pos)+.008
            g.patch(trim,("brass","dcaa79"),24,3,.012)
            hem(g,trim,1,.007,gold,N=22)
            for u in [.092,.44,.896]:
                g.stud(trim(u,.53),.007,bronze)
            def wing(u,v):
                q=shell(u*.92,.5+sign*.472)+(-.005)
                d=V((s*.012,-.019 if sign>0 else -.029,sign*.013))
                return q.slide(d*v*(.81+.27*sin(pi*u)))
            g.patch(wing,iron,18,4,.018)
            hem(g,wing,1,.006,rimsteel,N=18)
            p=bolster(.111 if sign==-1 else .912,.362)+.012
            q=wing(.32,.72)
            path=[p,p.mix(q,.44)+.025,q]
            g.pipe(path,[.016,.022,.024],dark,7)
            g.pipe([p+.011,path[1]+.018,q+.018],.003,edgehide,5)
            g.stud(p+.015,.011)
            g.stud(q+.016,.01)
        def skirt(u,v):
            q=shell(.976,.027+.946*u)+(-.011)
            n=V((s,.11,(u-.48)*1.77))
            p=shell(.756,.027+.946*u)+(-.006)
            fall=(.097+.036*sin(pi*u)+.073*(1-u)**2) if s==1 else (.011+.031*(1-u)**3)
            p=p.slide(V((s*(.043 if s>0 else -.013),-fall,.007*sin(pi*u))))
            return P(q.p.lerp(p.p,v),n,q.w)+(.008*sin(pi*v))
        g.patch(skirt,iron,18,5,.015)
        hem(g,skirt,.91,.007,rimsteel,N=16)
        def skirt_cap(u,v):
            q=skirt(u,.584)
            n=q.n
            bump=.01*sin(pi*v)+.003
            return q.slide(V((-s*.017,-(.055 if s>0 else .019),.0))*v)+bump
        g.patch(skirt_cap,navy,15,4,.015)
        hem(g,skirt_cap,.85,.005,iron,N=15)
        for edge in [0,1]:
            def bridge(u,v):
                top=shell(.095+.755*u,.142+.689*edge)+(-.026)
                root=bolster(.114+.772*edge+(1-2*edge)*.332*u,.436+.152*u)
                p=root.mix(top,v)
                p.n=V((s*(.29+.72*u),.19,-1+2*edge)).normalized()
                return p+(.008+.049*sin(pi*v))
            g.patch(bridge,("leather","303f3f"),12,9,.013)
            for i in [0,1]:
                g.pipe([bridge(i,v)+.005 for v in series(9)],.006,("leather","4a4037"),6)
            for layer in range(3 if edge else 2):
                def cuff_flare(u,v):
                    return bridge(.04+.937*u,.026+.254*layer+(.299-.037*u)*v+.078*sin(pi*u))+(.02+.022*v+.008*layer)
                g.patch(cuff_flare,("leather","394340" if edge else "212e2f"),10,4,.012)
                hem(g,cuff_flare,.92,.006,("leather","4a4843" if edge else "2d3332"),N=10)
                for u in [.096,.879]:g.stud(cuff_flare(u,.58)+.003,.009,("leather","54493e"))
        def haunch(u,v):
            top=shell(.943-.283*u,.096+.806*u)+(-.012)
            bottom=bolster(.185+.635*u,.362)
            p=bottom.mix(top,v)
            a=(u-.5)*2.26
            p.n=V((s*cos(a),-.13,sin(a))).normalized()
            return p+(.023+.055*sin(pi*v))
        g.patch(haunch,("leather","252b2b"),18,10,.02)
        for j in range(3):
            def lower(u,v):
                ripple=.062*sin(pi*u)+.038*abs(2*u-1)**2
                w=.029+.216*j+.277*v+ripple
                q=haunch(u,w)
                return q+(.019+.017*(1-v)+.012*sin(pi*v))
            g.patch(lower,("leather","343c3a" if j==1 else "2d3534"),15,4,.018)
            hem(g,lower,.079,.007,("leather","424640"),N=16)
        for u in [.042,.945]:g.pipe([haunch(u,v)+.012 for v in series(11)],.009,dark,6)
        if s==1:
            for j in [0,1]:
                q=shell(.48,.037)+.008
                if not j:q=wing(.61,.574)+.002
                r=P((.645,2.064,-.214) if j else (.638,1.930,-.216),-Z,"spine_04")
                c=q.mix(r,.5)
                g.pipe([q,c,r],.008,dark,8)
                g.stud(r,.012,rimsteel)
                g.stud(q,.011,bronze)
        for v in (0,.23,.5,.77,1):
            colors=(iron,rimsteel)
            if v in (0,1):continue
            def keel(u,t):
                c=(t-.5)*2
                p=shell(.052+.923*u,v+c*.105*sin(u*pi)**.44)
                q=sin(u*pi)*(.013+.016*(1-abs(c)))+.003
                return p+q
            g.patch(keel,colors[int(v==.5)],12,4,.008)
        p=shell(.51,.994)+.004
        p.n=V((s*.22,.174,.967)).normalized()
        p=p.slide(-Y*.012)
        scale=1. if s>0 else .51
        rims=[(-.096,-.005),(-.093,.037),(-.048,.035),(0,.052),(.048,.035),(.093,.033),(.097,-.01),(.062,-.032),(.014,-.025),(0,-.04),(-.014,-.025),(-.061,-.032)]
        g.plaque(p,[(a*scale,b*scale) for a,b in rims],.021*scale,navy,edge=iron)
        g.plaque(p+(.018*scale),outline(.068*scale,.056*scale),.014*scale,rimsteel,edge=pearl)
        g.plaque(p+(.028*scale),outline(.055*scale,.051*scale),.009*scale,navy,edge=iron)
        g.jewel(p+(.035*scale),.032*scale,rare,1.08,cut=4)
        for j in [-1,1]:g.stud((p+(.026*scale)).slide(X*(j*.07*scale)+Y*.007),.009*scale,bronze)
        g.pipe([shell(0,v) for v in series(18)],.008,rimsteel,6)
        g.pipe([shell(1,v) for v in series(18)],.008,iron,6)






