from forge import *

sides=[(1,"_l"),(-1,"_r")]

def spaulders(g,sample,specbones):
    for s,k in sides:
        pauldron=blend("pauldron"+k,"spine_04",.51)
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
            for v in [.18,.48,.78]:g.stud(bolster(.058+.884*u,v),.007,rivet)
        origin=V(specbones[arm]["head"])
        height=(origin.y-V(specbones["spine_01"]["head"]).y)/.525
        width=abs(origin.x)/.324
        def shell(u,v):
            a=(v-.5)*pi*.906
            edge=abs(2*v-1)
            front=max(sin(a),0)
            start=.105+.046*(s<0)+.058*edge+.027*front
            span=.57-.18*edge**1.3-.024*(s>0)
            depth=.177*sin(a)*(.72+.28*sin(pi*u)**.63-.47*u**4)
            x=lerp(start,span,u)
            z=-.058+depth-.036*u*u
            fold=.033*cos(a)**.7+.014*(1-edge)**4
            y=.112+.042*sin(pi*u)+.124*u**3+fold-.094*edge**1.64*(1-.63*u**2)-.094*front*edge
            w=blend(pauldron,arm,.071*(1-u))
            n=V((s*(.54*u-.38*u**6),cos(a),sin(a)))
            return P(origin+V((s*x*width,y*height,z*height)),n,w)
        g.patch(shell,navy,24,18,.02)
        for sign in [1,-1]:
            def trim(u,v):
                pos=.412+.088*v
                return shell(u,.5+sign*pos)+.008
            g.patch(trim,("brass","dcaa79"),24,3,.012)
            hem(g,trim,1,.007,gold,N=22)
            for u in [.092,.44,.896]:
                g.stud(trim(u,.53),.007,bronze)
            def wing(u,v):
                q=shell(u*.84,.5+sign*.472)+(-.011)
                d=V((-.027*s,-.078,sign*.024))
                return q.slide(d*v*(.81+.27*sin(pi*u)))
            g.patch(wing,iron,18,4,.018)
            hem(g,wing,1,.006,rimsteel,N=18)
            p=bolster(.111 if sign==-1 else .912,.362)+.012
            q=wing(.23,.72)
            path=[p,p.mix(q,.44)+.025,q]
            g.pipe(path,[.016,.022,.024],dark,7)
            g.pipe([p+.011,path[1]+.018,q+.018],.003,edgehide,5)
            g.stud(p+.015,.011)
            g.stud(q+.016,.01)
        if s==1:
            for j in [0,1]:
                q=shell(.42,.037)+.014
                if not j:q=wing(.506,.632)+.002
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
        p=shell(.446,.868)+.018
        g.plaque(p,outline(.061,.062),.016,rimsteel,edge=pearl)
        g.plaque(p+.016,outline(.047,.049),.008,navy,edge=iron)
        g.jewel(p+.024,.028,rare,1.13,cut=4)
        g.pipe([shell(0,v) for v in series(18)],.008,rimsteel,6)
        g.pipe([shell(1,v) for v in series(18)],.008,iron,6)

