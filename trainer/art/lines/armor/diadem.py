from forge import *


def helm(g,frame,item):
    top=frame.ends["head"]
    lionheart=item==12640
    crown_metal=("brass","e2a545") if lionheart else iron
    crown_edge=("brass","ffe8ae") if lionheart else rimsteel
    flute=("brass","ffcb6b") if lionheart else navy
    def point(x,y,z,n):
        return P(top+V((x,y,z)),n,"head")
    def brim(u,v):
        a=(u-.5)*3.19
        width=1-.046*v
        arch=.036*sin(a)**4+.011*cos(4*a)
        return point(.158*sin(a)*width,-.101+.042*v+arch,.184*cos(a)*width+.003,(sin(a),.09+.41*v,cos(a)))
    g.patch(brim,navy,34,6,.011)
    hem(g,brim,.03,.006,brass,N=35)
    hem(g,brim,.914,.006,gold,N=35)
    for i in range(12):
        if i in (5,6):continue
        t=(i+.5)/12
        g.stud(brim(t,.435)+.003,.005,bronze)
    for s in (-1,1):
        def temple(u,v):
            a=.70+(.678-.241*v)*u+.085*v
            return point(s*(.149+.013*v)*sin(a),-.071+.021*u-.127*v+.044*u*v,.008+.17*cos(a)+.018*v,(s*sin(a),.12,cos(a)))
        g.patch(temple,navy,10,10,.012)
        edges(g,temple,.005,rimsteel,10)
        for i in range(3):
            a=temple(.925,.29+i*.218)+.004
            b=temple(.392,.311+i*.212)+.008
            c=temple(.128,.408+i*.205)+.003
            g.pipe([a,b,c],[.004,.007,.001],pearl,5)
        g.stud(temple(.66,.155)+.005,.012,brass)
        def wing(u,v):
            phase=clamp((u*28-1)/24)*3
            ridge=sin(pi*phase)**2
            spread=sin(u*pi)
            arc=sin(v*pi)
            curve=u+spread*(.085*v+.066*arc)
            t=.5+s*(.038+.446*curve)
            edge=brim(t,1)
            crown=point(s*(.044+.097*curve),.033-.064*curve**2-.014*curve,.063-.105*curve,(s*.29,.81,.56))
            q=edge.mix(crown,v)
            q.n=V((s*(.34+.55*curve),.16+.74*v,1-curve)).normalized()
            relief=(.016*ridge+.005*sqrt(ridge))*(.89+.11*cos(pi*u))*arc**.56
            return q+(.014*arc*(.67+.6*spread)+relief)
        def flutes(i,j):
            if i in (0,25,26,27) or j in (0,9):return crown_metal
            arc=(i-1)%8
            if arc in (0,7):return ("brass","9d5d28") if lionheart else navy
            if arc in (3,4):return crown_edge
            return flute if arc in (2,5) else crown_metal
        g.patch(wing,flutes,28,10,.008,uvscale=(.52,.33))
        hem(g,wing,1,.006,crown_edge,N=21)
        g.pipe([wing(.008,v) for v in series(14)],.005,bronze,6)
        if lionheart:
            def cheek(u,v):
                a=1.19+(1.706+.236*v**3)*u
                width=.182-.134*v**2.8
                lower=-.104+.049*sin(pi*u)-.068*u**2+.06*u**8
                upper=.035+.006*sin(pi*u)
                x=s*width*sin(a)
                z=(.224-.154*v**2.65)*cos(a)-.014
                n=(s*sin(a)*(1-.53*v),.23+.8*v,cos(a)*(1-.53*v))
                return point(x,lerp(lower,upper,v),z,n)
            g.patch(cheek,crown_metal,20,10,.015)
            for v in (.02,.95):hem(g,cheek,v,.008,crown_edge,N=20)
            def brow(u,v):
                return cheek(u,.038+.531*v)+(.008+.006*sin(pi*v))
            g.patch(brow,("steel","246491"),20,5,.014,uvscale=(.354,.115))
            hem(g,brow,.96,.006,brass,N=20)
            for u in [.18,.674]:g.stud(brow(u,.418)+.003,.009,gold)
            for angle in (.064,.41,.74):
                def rib(u,v):
                    w=.076+.03*sin(pi*v)
                    return cheek(angle+.089+.067*v+.061*sin(pi*v)+w*(2*u-1),.561+.389*v)+(.001+.013*sin(u*pi)*sin(v*pi)**.66)
                g.patch(rib,flute,7,7,.004)
            g.pipe([cheek(.99,v) for v in series(9)],.007,crown_edge)
    p=point(0,-.069,.192,(0,.2,1))
    crest=[(0,.076),(.035,.038),(.074,.046),(.048,.007),(.061,-.015),(.025,-.021),(0,-.054),(-.025,-.021),(-.061,-.015),(-.048,.007),(-.074,.046),(-.035,.038)]
    g.plaque(p,crest,.014,brass,edge=gold)
    g.plaque(p+.013,outline(.043,.052),.008,navy,edge=bronze)
    for s in (-1,1):
        g.plaque(p+.023,[(s*x,y) for x,y in [(.001,-.003),(.049,.018),(.033,-.005),(.011,-.019),(.031,-.029),(.009,-.026)]],.007,gold,edge=brass)
    g.jewel((p+.019).slide(.021*Y),.017,rare if item==16731 else epic,1.27,cut=4)
    g.plaque((p+.022).slide(-Y*.031),outline(.012,.014),.012,brass,edge=gold)
