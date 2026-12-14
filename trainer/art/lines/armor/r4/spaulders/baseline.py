from forge import *

sides=[(1,"_l"),(-1,"_r")]

def spaulders(g,sample,specbones):
    for s,k in sides:
        pauldron=blend("pauldron"+k,"spine_04",.75)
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
        def dome(u,v):
            a=u*tau
            h=.12+v*(1.345+.49*sin(a)-.317*max(0,cos(a))**4)
            x=.481+.223*sin(a)*sin(h)+.146*min(0,sin(a))**2*sin(h)+.095*max(0,cos(a))*min(0,sin(a))**2*sin(h)+.074*max(0,cos(a))**2*(1-sin(a))**1.7*sin(h)
            z=.012+.212*cos(a)*sin(h)-.147*max(0,cos(a))*min(0,sin(a))**2*sin(h)
            y=1.985+.174*cos(h)+.022*sin(a)**2-.025*v**6*abs(cos(3*a))
            n=V((s*sin(a)*sin(h),cos(h),cos(a)*sin(h)))
            w=blend(pauldron,arm,(.13+.515*max(0,sin(a))**2+.233*max(0,cos(a))**2)*v**2)
            return P((s*x,y,z),n,w)
        g.patch(dome,navy,36,11,.019,True)
        if s==1:
            for j in [0,1]:
                q=dome(.41,.60 if j else .84)+(.048 if j else .057)
                r=P((.645,2.064,-.214) if j else (.638,1.930,-.216),-Z,"spine_04")
                c=q.mix(r,.5)
                g.pipe([q,c,r],.008,dark,8)
                g.stud(r,.012,rimsteel)
                g.stud(q,.011,bronze)
        for i in [-1,1]:
            u=i*.17
            p=sling(u,.44)
            q=dome(.25-u,.94)
            g.pipe([p,p.mix(q,.46)+.041,q],[.019,.025,.027],dark,7)
            g.pipe([p+.019,p.mix(q,.46)+.066,q+.026],.003,edgehide,5)
            g.stud(p+.016,.01)
        for j in range(2):
            def wing(u,v):
                a=(u-.5)*3.64
                return dome(.25+a/tau,.78+.087*j+.196*v+.044*cos(a*4)*(1-v))+(.026-j*.015)
            g.patch(wing,navy if j else iron,24,4,.012)
            hem(g,wing,1,.007,rimsteel,N=24)
            for u in series(4,.06,.94):g.stud(wing(u,.72),.008,rivet)
        def rim(u,v):return dome(u,.754+.18*v)+.034
        g.patch(rim,("brass","e0aa7c"),36,3,.016,True)
        hem(g,rim,1,.007,gold,True,36)
        for u in series(14)[:-1]:g.stud(rim(u,.48),.009,bronze)
        for j in range(5):
            def fluke(u,v):
                a=.25+(j-2)*.127+(u-.5)*.135*(.42+.58*sin(v*pi*.71))
                return dome(a,.042+v*(.753-.081*abs(u-.5)*2))+(.012+.017*(1-abs(u-.5)*2)*sin(v*pi))
            g.patch(fluke,iron,6,7,.011)
            g.pipe([fluke(.5,v) for v in series(7,.02,.89)],.005,rimsteel,5)
        p=dome(.075,.625)+.037
        g.plaque(p,outline(.071,.073),.014,rimsteel,edge=pearl)
        g.plaque(p+.014,outline(.055,.06),.008,navy,edge=iron)
        g.jewel(p+.021,.032,rare,1.15,cut=4)
        g.disk(P((s*.481,2.156,.012),Y,pauldron),[(-.023,.072),(.014,.07),(.028,.039)],iron,12)
        for j in range(2 if s==1 else 1):
            a=.254+.119*j
            q=dome(a,.468)+.024
            delta=V((s*(.179-j*.044),.098-j*.041,-.083-j*.038))
            fin=[q,q.slide(delta*.33+Y*.003),q.slide(delta*.76-Y*.01),q.slide(delta)]
            for pt in fin:pt.n=Z
            g.pipe(fin,[.051,.044,.024,.001],iron,5,False,False)

