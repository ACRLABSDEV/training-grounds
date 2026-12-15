import numpy as np
from math import tau,pi,sin,cos
from mesh import Mesh,V
from paint import field,sat,ease,mix,save

PANEL = 2040
W = PANEL*4
SECTORS = np.linspace(-pi/4,tau-pi/4,5)
A = np.interp(np.arange(W,dtype='f')/PANEL,np.arange(5),SECTORS).astype('f')
SIDE = np.sin(A+.86217)
FRONT = np.cos(A+.86217)
WHITE = V((1,1,1))


def rings(h,k,l,seed=0,sharp=False):
    return field(np.arange(W,dtype='f')[None,:]/W,np.arange(h,dtype='f')[:,None]/(h+1),k,l,seed,sharp)


def elevation(t):
    return -.17+1.05*t+.691*t**4


def sky():
    h = 704
    pitch = elevation(np.arange(h,dtype='f')[:,None]/(h-1))
    ray = np.cos(pitch)*FRONT*.71555+np.sin(pitch)*.69856
    glow = sat(ray)
    warm = sat(FRONT)**4
    air = mix(mix([222,231,236],[255,224,167],warm*.73),[41,100,158],1-np.exp(-4.5*(pitch+.04)))
    air = mix(air,[28,65,120],sat(pitch-.39)*.54)
    air = mix(air,[255,237,199],.51*glow**9)
    cirrus = rings(h,14,11,21)+.54*rings(h,30,50,20)+.31*rings(h,48,140,26)+.22*rings(h,92,261,2)
    air = mix(air,[246,241,229],sat(cirrus-.29)*.31)
    x = A[None,:]/tau
    y = np.arange(h,dtype='f')[:,None]/h
    def octave(k,l,seed):
        return field(x,y,k,l,seed)
    lo = octave(11,5,118)
    warp = octave(42,13,81)+.51*octave(87,24,11)+.28*octave(183,49,69)
    v = y-.012*warp-.003*octave(257,102,37)
    s = x+.0023*octave(33,10,123)+.0018*warp
    rng = np.random.default_rng(239)
    bank = np.zeros_like(A)
    for i in range(29):
        a = tau*i/29+rng.uniform(-.21,.21)
        half = rng.uniform(.094,.284)
        size = rng.uniform(.074,.231)
        for j in range(4):
            distance = 2*np.sin(.5*(A-a+rng.uniform(-.16,.16)))
            bank = np.maximum(bank,size*rng.uniform(.45,1.09)*np.sqrt(sat(1-(distance/half)**2)))
    mass = .33*lo+.64*np.tanh(12*(.27+bank-pitch+.027*warp))
    for i in range(7):
        a = field(s,v,25*2**i,8*2**i,50+i)
        mass += .59**i*(.47-.73*abs(a-.04))
    mass += .14-.91*abs(2.21*pitch-.694)-.19*glow**5
    mass -= 1.1*sat((.12-pitch)*13)+1.32*sat(pitch-.55)
    body = ease(mass*3.4+.07)
    edge = np.zeros_like(body)
    for k,w in [(5,.13),(14,.2),(37,.31),(72,.36)]:
        other = np.roll(mass,-k,axis=0)
        shadow = other[:,(np.arange(W)-np.rint(SIDE*k).astype('i'))%W]
        edge += w*sat(.32+(mass-shadow)*.79)
    light = sat(.04+.94*edge+.24*glow**4+.23*sat(pitch*3)-.2*mass)
    cloud = mix([95,119,153],[255,249,225],light)
    cloud = mix(cloud,[255,244,208],sat(.98-mass*2)*(.23+.64*glow**11))
    vapor = mix(air,cloud,body*.92)
    vapor = mix(vapor,[255,239,199],.46*glow**50+.69*glow**430)
    vapor = mix(vapor,[255,254,238],sat((ray-.99968)*13000))
    return mix(vapor,[50,93,145],ease((pitch-1.14)*2.36))


def relief(canvas,base,level,factor,seed,snow):
    d = 332
    j = np.arange(d,dtype='f')[:,None]
    x = A[None,:]/tau
    ridge = sum(rings(1,k,1,k+seed,True)*amp for k,amp in [(8,48),(21,33),(44,17),(91,7),(191,3)])
    if snow:
        for loc,height,span in [(-.06,147,.24),(.17,95,.128),(-1.26,139,.192),(.65,128,.24),(1.37,133,.189),(1.94,94,.18),(2.31,132,.29),(2.47,98,.21),(2.85,121,.22),(3.28,142,.16),(3.42,106,.21),(3.84,133,.28),(4.14,116,.13),(4.58,151,.32),(4.78,108,.14),(-.64,118,.22)]:
            ridge += height*sat(1-np.abs(np.sin((A-loc)*.5))*2/span)
    warp = rings(d,27,3,seed+8)*.0037+rings(d,136,8,seed+9)*.0008
    u = x+warp+.000047*j*SIDE
    v = j/d
    h = ridge.copy()+j*0
    for i in range(7):
        n = field(u,v,33*2**i,3*2**i,seed+10+i,True)
        h += 41*(.548**i)*(.78-abs(n))
    h = level+factor*(h-j*1.5)
    flank = (np.roll(h,-12,axis=1)-np.roll(h,12,axis=1))/24
    slope = np.gradient(h,axis=1)*.26+.87*flank
    tilt = np.gradient(h,axis=0)/2.86
    lambert = (1+SIDE*slope+FRONT*tilt)/np.sqrt(2*(1+slope*slope+tilt*tilt))
    clefts = np.zeros_like(h)
    for width in (7,22,79):
        neighbors = (np.roll(h,width,1)+np.roll(h,-width,1))*.5
        clefts += sat((neighbors-h)/(.82*width))*.31
    strata = field(u+v*.003,v,114,7,seed+64)+.48*field(u,v,321,12,seed+77)
    overcast = sat(.5+.51*rings(d,19,4,seed+66))
    scree = field(u+.001*strata,v,1944,113,seed+86,True)
    light = .16+lambert*.91-.49*clefts-.21*overcast+.063*scree
    west = mix([49,69,93],[154,143,132],light)
    if snow:
        white = mix([153,181,207],[249,241,228],light)
        ice = ease(-.68+(h-level)*.0117-.22*abs(flank)+.049*tilt+.13*strata-.64*clefts-.061*scree)
        west = mix(west,white,ice)
    else:
        west = mix(west,[43,81,81],sat((157-h)/131+.16*strata)*.74)
    west *= (1+.048*strata-.25*clefts)[...,None]
    depth = sat((153-h)/213)
    fog = (.26 if snow else .065)+.385*depth+.079*sat(FRONT)**4
    fog += .041*rings(d,9,14,seed+19)
    lit = mix(west,mix([148,178,206],[241,212,183],sat(FRONT)**8),fog)
    columns = np.arange(W)
    tops = np.floor(2*(h+base)).astype('i')
    tops[-1] = -1
    raster = np.zeros((canvas.shape[0]*2,W,4),'f')
    for i in range(d-1):
        first,second = tops[i:i+2]
        for q in range(max(1,(first-second).max())):
            y = first-q
            valid = (y>=0)&(y<raster.shape[0])&(y>=second)
            if not np.any(valid):
                continue
            t = q/np.maximum(1,first[valid]-second[valid])
            raster[y[valid],columns[valid],:3] = mix(lit[i,valid],lit[i+1,valid],t)
            raster[y[valid],columns[valid],3] = 1
    blend = .25*(raster[::2]+raster[1::2]+np.roll(raster[::2],1,axis=1)+np.roll(raster[1::2],-1,axis=1))
    canvas[:,:,:3] = blend[:,:,:3]/np.maximum(.25,blend[:,:,3:])
    canvas[:,:,3] = blend[:,:,3]*255
    rows = len(canvas)
    z = np.arange(rows,dtype='f')[:,None]/rows
    bend = .0018*rings(rows,93,7,seed+71)+.00035*rings(rows,531,21,seed+72)
    strike = x+bend+z*SIDE*.012
    shale = field(strike,z,748,29,seed+251,True)
    micro = field(strike,z,2551,167,seed+252,True)
    gully = ease(1.26-2.3*abs(shale+.41*micro))
    snowline = ease((z-.48)*4.7)*.82 if snow else .24
    flank = .65+snowline
    chips = rings(rows,3781,353,seed+267,True)
    light = np.clip(.048*shale+.028*micro+.023*chips-.108*gully,-.28,.16)
    rock = canvas[:,:,:3]
    rock *= (1+flank*light)[...,None]
    rock[:] = mix(rock,[74,90,117],(1-blend[:,:,3])*.64)
    filled = canvas[:,:,3]>0
    for radius in (1,2,4):
        for axis,shift in ((0,radius),(1,radius),(1,-radius)):
            empty = ~filled&np.roll(filled,shift,axis)
            rock[empty] = np.roll(rock,shift,axis)[empty]
            filled |= empty


def timberline():
    h = 384
    layer = np.zeros((h,W,4),'f')
    y = np.arange(h,dtype='f')[:,None]
    rng = np.random.default_rng(124)
    for line in range(3):
        ridge = 175-line*35+sum(rings(1,k,1,30*line+k)[0]*a for k,a in [(7,28),(19,12),(72,4)])
        ridge = np.clip(ridge,32,243).astype('i')
        shade = mix([26,58,65],[135,166,189],np.full(W,.65-line*.27,'f'))
        layer[:,:,:3] = np.where((y<=ridge)[...,None],shade,layer[:,:,:3])
        layer[:,:,3] = np.maximum(layer[:,:,3],255*(y<=ridge))
        for x in rng.integers(0,W,3100-line*940):
            height = rng.integers(19,59+line*19)
            r = int(height*rng.uniform(.135,.247))
            span = np.arange(-r,r+1)
            v = np.arange(height)[:,None]
            size = r*(1-v/height)**.83
            branches = rng.uniform(.62,1.16,(height,1))*(.87+.17*np.cos(v*.83))
            mask = (abs(span)<size*branches*rng.uniform(.65,1.23,(height,2*r+1)))|(span==0)
            a,b = np.nonzero(mask)
            px = (x+span[b])%W
            py = ridge[x]-8+a
            tint = rng.uniform(-.21,.25)+a/height*.47-SIDE[x]*span[b]/r*.66+rng.normal(0,.12,len(a))
            color = mix([11,38,52],[87,131,105],tint)
            color = mix(color,[191,170,85],sat((tint-.68)*1.56))
            layer[py,px,:3] = mix(color,[155,180,191],np.full(len(a),.64-line*.183))
            layer[py,px,3] = 255
    layer[:,:,:3] = mix(layer[:,:,:3],[128,176,186],ease((113-y)/101)*.81)
    return layer


def lake(far):
    h = 352
    y = np.arange(h,dtype='f')[:,None]/h
    ripple = rings(h,309,151,75)+.45*rings(h,787,257,12)+.17*rings(h,2213,337,47)
    current = rings(h,35,11,415)+.31*rings(h,129,37,127)
    tint = mix([42,102,111],[116,160,181],.13+.64*y+.1*current+.065*ripple)
    glints = sat((ripple-.73)*1.7)*sat(FRONT)**6
    bank = far[np.clip((60+172*(1-y)+8*ripple).astype('i'),0,320),np.arange(W),:3]
    surface = mix(tint,bank,.26+.16*y)
    return mix(surface,[255,213,151],glints*.55)


def paint():
    atlas = np.ones((2048,W,4),'f')*255
    atlas[:704,:,:3] = sky()
    relief(atlas[704:1280],144,164,.9,141,True)
    relief(atlas[1280:1696],139,71,.81,31,False)
    atlas[1696:,:,:3] = lake(atlas[1280:1696])
    for i in range(4):
        save('Tarn'+str(i),atlas[:,np.arange(i*PANEL-4,(i+1)*PANEL+4)%W])


def build():
    for k in range(4):
        m = Mesh('Tarn'+str(k),'Tarn'+str(k),True)
        def sweep(rows,shore=False):
            previous = None
            for r,z,v in rows:
                ids = []
                steps = 42
                for i in range(steps+1):
                    angle = SECTORS[k]+(SECTORS[k+1]-SECTORS[k])*i/steps
                    radius = r
                    if shore and z < 0:
                        reach = 8.1*sin(5*angle+.48)+5.6*cos(11*angle)+3.8*sin(29*angle+1.53)
                        radius += reach-17.8
                    ids.append(m.vert((radius*sin(angle),radius*cos(angle),z),WHITE))
                    if previous and i:
                        a,b = [(4+j/steps*PANEL)/2048 for j in (i-1,i)]
                        m.face((previous[i-1],previous[i],ids[i],ids[i-1]),None,[(a,last),(b,last),(b,v/2048),(a,v/2048)],True)
                previous,last = ids,v/2048
        sweep([(211*cos(elevation(j/27)),3+211*sin(elevation(j/27)),3+697*j/27) for j in range(28)])
        sweep([(181,-25,708),(181,47.5,1276)])
        sweep([(134,-17,1284),(134,19.2,1692)],True)
        sweep([(17+120*j/8,-2.49,1708+328*j/8) for j in range(9)])
        m.finish()

