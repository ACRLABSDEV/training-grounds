from pathlib import Path
import os
import numpy as np
import bpy
from math import tau

DIR = Path(__file__).resolve().parent
WORK = Path(os.environ.get('TRAINER_ENVIRONMENT_WORK', DIR.parents[2]/'gauntlet'/'rounds'/'r5'/'environment'))
CACHE = WORK/'.bakes'
CACHE.mkdir(parents=True,exist_ok=True)


def sat(x):
    return np.clip(x, 0, 1)


def ease(x):
    t = sat(x)
    return t*t*(3-2*t)


def mix(a, b, k):
    t = sat(k)[..., None]
    a, b = np.asarray(a, 'f'), np.asarray(b, 'f')
    return a + (b-a)*t


def save(name, data, quality=0):
    h,w = data.shape[:2]
    rgba = np.ones((h,w,4), 'f')
    rgba[:,:,:data.shape[-1]] = np.clip(data/255,0,1)
    im = bpy.data.images.new(name,w,h,alpha=data.shape[-1]==4)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(rgba.ravel())
    im.update()
    im.file_format = 'JPEG' if quality else 'PNG'
    im.filepath_raw = str(CACHE/(name+('.jpg' if quality else '.png')))
    im.save(quality=quality)
    bpy.data.images.remove(im)


def field(x,y,fx,fy=None,seed=0,linear=False):
    fy = fx if fy is None else fy
    g = np.random.default_rng(seed).standard_normal((fy,fx),dtype='f')
    s,t = x*fx,y*fy
    i,j = np.floor(s).astype('i'),np.floor(t).astype('i')
    s -= i
    t -= j
    if not linear:
        s = s*s*(3-2*s)
        t = t*t*(3-2*t)
    i %= fx
    j %= fy
    a = (i+1)%fx
    b = (j+1)%fy
    return (1-t)*((1-s)*g[j,i]+s*g[j,a])+t*((1-s)*g[b,i]+s*g[b,a])


def cells(x,y,count,seed):
    rng = np.random.default_rng(seed)
    a,b = rng.uniform(.09,.91,(2,count,count)).astype('f')
    s,t = x*count,y*count
    i,j = np.floor(s).astype('i'),np.floor(t).astype('i')
    s -= i
    t -= j
    near = np.full_like(s,100)
    second = near.copy()
    for dx in [-1,0,1]:
        for dy in [-1,0,1]:
            u,v = (i+dx)%count,(j+dy)%count
            d = (s-a[v,u]-dx)**2+(t-b[v,u]-dy)**2
            second = np.minimum(second,np.maximum(near,d))
            near = np.minimum(near,d)
    return np.sqrt(second)-np.sqrt(near)


def maps(color,h,rough,metal,ao):
    dy,dx = np.gradient(h)
    normal = np.stack([-dx,-dy,np.ones_like(h)],axis=2)
    normal *= (127.5/np.sqrt((normal*normal).sum(axis=2)))[...,None]
    cavity = np.maximum(0,(np.roll(h,2,0)+np.roll(h,-2,0)+np.roll(h,2,1)+np.roll(h,-2,1))*.25-h)
    occlusion = np.maximum(.22,ao-.32*cavity)
    orm = np.stack([occlusion,rough,np.broadcast_to(metal,h.shape)],axis=2)
    return color*(.65+.35*occlusion[...,None]),127.5+normal,255*orm


def bake(name,images):
    for role,data,q in zip(['color','normal','orm'],images,[94,96,90]):
        save(name+'_'+role,data,0 if data.shape[2]==4 else q)


def coord(t):
    rim = np.maximum(0,(np.abs(t)-.81)/.19)
    return 36*t+84*np.sign(t)*rim**3


def approach(x,y):
    return x+.42*np.sin(.57*y+.46)+.19*np.sin(.88*y)


def verge(x,y):
    waves = .29*np.sin(1.31*x+.53*y)+.21*np.cos(.62*x-.98*y)+.11*np.sin(2.51*x+1.71*y)
    south = abs(approach(x,y))-1.83+.32*np.sin(.34*y)+np.maximum(0,y+3)
    bell = .82*abs(x+.71*y+.55*np.cos(.48*y))-1.25+np.maximum(0,2-y)
    shed = .79*abs(x-.77*y+.64*np.sin(y*.51))-1.37+np.maximum(0,3-y)
    west = .86*abs(y-.54*x+.44*np.cos(x*.47))-1.18+np.maximum(0,x+2)
    east = abs(y+.21*x+.66*np.cos(x*.57))-.96+np.maximum(0,2-x)
    paths = np.minimum(np.minimum(south,bell),np.minimum(shed,np.minimum(west,east)))
    clearing = np.hypot(x,y)-6.19+.38*np.cos(.68*x-.42*y)+.55*waves
    return np.minimum(paths+waves,clearing)


def brush_marks(n):
    rng = np.random.default_rng(995)
    pressure = np.zeros((n,n),'f')
    scrape = np.zeros_like(pressure)
    axis = coord(np.arange(n,dtype='f')*2/n-1)
    def mark(x,y,angle,width,length,kind,power):
        y += 1.1
        a,b = np.searchsorted(axis,[x-length*1.6,x+length*1.6])
        c,d = np.searchsorted(axis,[y-length*1.6,y+length*1.6])
        dx,dy = axis[None,a:b]-x,axis[c:d,None]-y
        u = (dx*np.cos(angle)-dy*np.sin(angle))/width
        v = (dx*np.sin(angle)+dy*np.cos(angle))/length
        if kind:
            heel = ((abs(u)*1.12)**4 + ((v+.61)*3.1)**4)
            sole = ((abs(u)*(1+.27*(v-.5)**2))**2.8+((v-.43)*1.7)**4)
            edge = sat(1.65-np.minimum(heel,sole)*1.45)
            weight = edge*(1-.49*(np.sin(27*v-3*abs(u))>.5)*(abs(u)<.7))
        else:
            u += .33*v*v
            weight = sat(1-u*u-v*v)*(.72+.25*np.sin(16*u+v))
        pressure[c:d,a:b] += power*weight
        scrape[c:d,a:b] += power*sat(1-abs(u+.85)*4-abs(v)**3)
    for px,py in [(0,0),(.1,-2),(0,1.2),(-1.4,-1.3),(1.6,-.45)]:
        for i in range(41):
            t = rng.uniform(0,tau)
            r = rng.uniform(.18,1.66)
            mark(px+r*np.sin(t),py+r*np.cos(t),t+1.36,rng.uniform(.02,.092),rng.uniform(.1,.51),False,rng.uniform(.18,.9))
    for angle,dist in [(-1.06,10),(1.15,8),(3.32,10),(-2.36,5),(2.4,5)]:
        for i in range(int(dist/.51)):
            r = 1+i*.51
            t = angle+.1*np.sin(r)
            offset = (.12*(-1)**i)+rng.normal(0,.062)
            mark(r*np.sin(t)+offset*np.cos(t),r*np.cos(t)-offset*np.sin(t),t+rng.normal(0,.19),.076,.171,True,rng.uniform(.35,1.13))
    for i in range(29):
        y = -2.79-i*.54
        x = -approach(0,y)+.13*(-1)**i+rng.uniform(-.07,.07)
        mark(x,y,-.19*np.cos(.57*y)+rng.uniform(-.2,.2),.083,.192,True,rng.uniform(.32,.88))
    return pressure,scrape


def contact_shade(axis,contacts):
    shade = np.zeros((len(axis),len(axis)),'f')
    for x,y,r,weight in contacts:
        y += 1.1
        a,b = np.searchsorted(axis,[x-r*1.56,x+r*1.56])
        c,d = np.searchsorted(axis,[y-r*1.56,y+r*1.56])
        u,v = (axis[None,a:b]-x)/r,(axis[c:d,None]-y)/r
        falloff = ease(1.16-.48*(u*u+v*v))
        shade[c:d,a:b] = np.maximum(shade[c:d,a:b],weight*falloff)
    return shade


def earth(contacts):
    n = 3072
    marks,scrapes = brush_marks(n)
    out = np.zeros((3,n,n,3),'B')
    axis = coord(np.arange(n,dtype='f')*2/n-1)
    roots = contact_shade(axis,contacts)
    for lo in range(0,n,192):
        start,end = max(0,lo-5),min(n,lo+197)
        x,y = np.broadcast_arrays(axis[None,:],axis[start:end,None]-1.1)
        u,v = x/16,y/16
        def f(k,s=0):
            return field(u,v,k,seed=60*k+s)
        radius = np.hypot(x,y)
        dust = f(627)
        grit = f(381)
        grain = f(211)+.36*grit
        broken = f(99)+.45*grain
        ripple = f(41)+.44*broken
        wash = f(12)+.47*f(23)+.26*ripple
        seam = f(5)+.46*wash
        silt = field(u+.071*v,v*2.6,9,seed=128)+.41*ripple
        a = u+.0017*ripple+.0007*broken
        b = v+.0018*f(36)+.00065*grain
        split = cells(a,b,42,144)
        hair = cells(a,b,84,113)
        apron = ease((radius-2.65)/3.23)
        quiet = .32+.34*apron
        distance = ease((np.maximum(abs(x),abs(y))-28)/9)
        bank = verge(x,y)
        edge = bank+.14*wash+.091*ripple+.047*broken+.029*grain
        grass = ease(.5+4.1*edge+.29*grit)
        fringe = ease(.61+1.13*edge)
        shoulder = ease((edge+1.22)*.71)
        high = ease((edge-.14+.41*seam)*.94)
        step = ease((radius-1.5)/2.1)
        route = approach(x,y)+.056*wash+.022*broken
        road = ease((-y-2.64)/2.63)
        rut = abs(abs(route)-.862-.135*np.sin(.76*y))
        track = road*ease(1.1-rut*3.84)*sat(.72+.25*silt-.11*broken)
        lane = road*ease(1.05-.54*abs(route))
        sweep = radius+.033*ripple+.056*seam+.013*grain
        circle = ease(1-abs(sweep-4.18)*1.52)
        turn = ease(1-abs(sweep-4.4)*7.7)*sat(.47+.39*wash+.26*silt)
        pressure = sat(marks[start:end]*(.85+.24*grain+.24*grit))
        scrape = sat(scrapes[start:end]*(.81+.21*broken))
        trampled = sat(.27+.41*lane+.24*circle+.49*track+.32*turn+.38*pressure-.18*wash)
        cuts = sat(1.24-19*split)*sat(.73-.41*wash+.18*ripple)
        cracks = (cuts+.51*sat(1-13*hair)*sat(.51-.36*ripple))*(1-.65*trampled)
        shale = ease((broken+.42*wash-1.01)*1.47)*(.17+.83*shoulder)
        chip = ease((grain+.58*grit-1.13)*1.55)*sat(.49+.17*ripple+.39*shoulder)
        pebbles = ease((grit+.43*dust-1.24)*1.4)
        clay = mix([117,79,63],[170,112,79],sat(.53+.21*seam+.091*wash+.068*ripple))
        clay = mix(clay,[180,146,105],trampled*.64)
        clay = mix(clay,[133,110,96],sat(.34+.42*silt-.25*seam)*(.27+.54*apron))
        clay = mix(clay,[102,78,66],shoulder*.76)
        clay = mix(clay,[163,146,131],.72*shale)
        clay += (5*broken+5*grain+6*grit+4*dust+34*chip+22*pebbles-35*cracks)[...,None]*quiet[...,None]
        clay += (7*scrape-26*pressure-14*track-15*turn+9*circle)[...,None]
        turf = mix([50,78,44],[111,137,65],sat(.45+.25*seam-.18*silt+.078*ripple))
        turf = mix(turf,[158,136,67],sat(.17-.23*wash+.18*seam+.076*broken))
        straw = field(u+.46*v+.0038*f(14),v,394,88,seed=209)
        straw += .69*field(u-.53*v+.0021*f(22),v,323,81,seed=219)
        hay = ease(1.45*(straw-1.47))*sat(.62+.28*ripple+.29*seam)
        turf += (7*broken+5*grain+7*straw+4*grit+3*dust+8*high)[...,None]
        turf = mix(turf,[201,171,83],.56*hay)
        edgeShade = ease(1-abs(edge+.029)*6.5)
        dry = mix(clay,[139,112,66],.57*fringe)
        color = mix(dry,turf,grass)
        color *= (1-.24*edgeShade-.14*track-.09*shoulder+.075*high)[...,None]
        folds = field(u*.33,v*.33,24,seed=553)+.46*f(14)+.22*f(23)
        upland = mix([63,87,55],[131,148,76],.48+.19*f(3)+.27*folds)
        slate = mix([78,73,71],[164,146,123],.52+.27*folds+.17*f(11))
        outcrop = ease((radius-25.1)/4.2)*ease(.53-.45*folds+.36*f(4))
        upland = mix(upland,slate,outcrop)
        distanceTint = mix([130,99,77],upland,grass)
        color = mix(color,distanceTint,.89*distance)
        shade = roots[start:end]
        color *= (1-.58*shade)[...,None]
        dirt = .61*ripple+.46*broken+.35*grain+.28*grit+.18*dust+.91*chip+.5*pebbles-1.39*cracks
        sod = .94*ripple+.61*broken+.23*grain+.24*straw+.09*grit+.06*dust+.23*hay
        h = dirt*quiet*(1-grass)+sod*grass+1.43*shale+1.93*grass+4.12*fringe+4.73*high
        drift = 24+8*np.cos(.68*x-.46*y)+6*np.sin(.61*x+.73*y)
        h += drift*ease(.13+.46*bank)*(1-distance)
        h += 1.4*seam*step+1.2*silt*apron-1.73*track-.83*turn+.46*scrape-1.24*pressure
        h = h*(.53-.47*distance)+.44*folds*distance
        rough = .87+(.033*ripple+.036*grit-.1*trampled+.051*grass)*(1-distance)
        ao = 1-(.21*cracks+.13*pressure+.18*edgeShade)*(1-distance)
        data = maps(color,h,rough,0,ao*(1-shade))
        for j,img in enumerate(data):
            out[j,lo:lo+192] = np.clip(img[lo-start:lo-start+192],0,255)
    bake('Footwork',out)


def needles():
    rng = np.random.default_rng(707)
    light = np.zeros((512,512),'f')
    density = np.zeros_like(light)
    def stroke(p,q,r,tint):
        x,y = p
        dx,dy = q-p
        a,b = max(0,int(min(x,q[0])-r-1)),min(512,int(max(x,q[0])+r+2))
        c,d = max(0,int(min(y,q[1])-r-1)),min(512,int(max(y,q[1])+r+2))
        if a>=b or c>=d:
            return
        j,i = np.ogrid[c:d,a:b]
        u,v = i-x,j-y
        along = sat((u*dx+v*dy)/max(1,dx*dx+dy*dy))
        edge = np.hypot(u-dx*along,v-dy*along)
        ink = sat(.62+r*(1-.81*along)-edge)
        tone = tint*(.67+.51*along)
        light[c:d,a:b] = np.maximum(light[c:d,a:b],ink*tone)
        density[c:d,a:b] = np.maximum(density[c:d,a:b],ink)
    stem = np.array([256.,28.])
    stroke(stem,np.array([255.,476.]),12,.52)
    for j in range(8):
        t = j/8
        base = stem+np.array([6*np.sin(12*t),395*t])
        for side in (-1,1):
            arm = np.array([side*(173-114*t)*rng.uniform(.78,1.09),rng.uniform(74,126)-57*t])
            stroke(base,base+arm,12,.58)
            for k in range(7):
                v = k/7
                p = base+v*arm
                tip = np.array([side*(1-v*.48)*rng.uniform(23,57),rng.uniform(24,59)])*(1-.4*t)
                tip[1] *= -.52 if k%2 else 1
                q = p+tip
                luminance = rng.uniform(.48,1.23)*(.61+.61*v)
                stroke(p,q,9,luminance)
                for i in range(11):
                    offset = p+(q-p)*rng.uniform(.02,.96)
                    tangent = np.array([side*rng.uniform(1,26),rng.uniform(-15,21)])*(1-.38*t)
                    stroke(offset,offset+tangent,rng.uniform(3,5.5),luminance*rng.uniform(.58,1.32))
    y,x = np.indices(light.shape,dtype='f')/512
    vein = field(x,y,155,211,seed=922)
    needle = .66*light+.12*vein
    tone = (116+113*light+17*vein+28*y)[...,None]*np.array([1,.99,.8],'f')
    return maps(tone,needle,.83+.04*vein,0,.82+.19*light),density


def blades():
    rng = np.random.default_rng(114)
    y,x = np.indices((256,512),dtype='f')
    light = np.zeros_like(x)
    mask = np.zeros_like(x)
    for root,count in ((165,5),(242,7),(325,5)):
        for i in range(count):
            t = np.maximum(y-23,0)/rng.uniform(99,217)
            splay = i/(count-1)-.5
            spine = root+splay*(41+175*t)+(root-232)*.51*t+rng.uniform(-54,54)*t*t
            half = (1-t**1.7)*rng.uniform(10,18)
            d = x-spine
            ink = sat(half-abs(d)+.6)
            tint = rng.uniform(.78,1.05)*(.53+.52*t+.086*np.tanh(d))
            light = light*(1-ink)+tint*ink
            mask = np.maximum(mask,ink)
    color = (115+137*light)[...,None]*np.array([.94,1,.94],'f')
    return maps(color,.36*light,.89-.06*light,0,.93),mask


def leaf_cluster():
    rng = np.random.default_rng(345)
    y,x = np.indices((256,256),dtype='f')-128
    light = np.zeros_like(x)
    mask = np.zeros_like(x)
    for j in range(109):
        a = j*2.4
        radius = 86*np.sqrt((j+.5)/109)
        dx,dy = x-radius*np.cos(a),y-radius*np.sin(a)
        angle = a+rng.uniform(-1.25,1.25)
        u = (dx*np.cos(angle)+dy*np.sin(angle))/rng.uniform(12,23)
        v = (dy*np.cos(angle)-dx*np.sin(angle))/rng.uniform(7,14)
        edge = abs(u)**1.39+abs(v)**1.4
        lobes = .19*np.cos(9*u)*abs(v)
        ink = sat(8*(1-edge+lobes))
        brightness = rng.uniform(.42,1.17)+.17*u+.14*np.sign(v)
        light = light*(1-ink)+brightness*ink
        mask = np.maximum(mask,ink)
    tone = (98+141*light)[...,None]*np.array([1,.97,.88],'f')
    return maps(tone,light,.87-.12*light,0,.91),mask


def workshop():
    n = 1024
    y,x = np.indices((n,n),dtype='f')/n
    tiles = []
    for i in range(4):
        def f(k,l=None,s=0):
            return field(x,y,k,l,seed=i*883+k+s)
        fine = f(1003)
        mid = f(43)
        broad = f(6)+.41*f(14)+.21*f(27)
        metal = 0
        rough = .78+.021*mid+.03*fine
        tint = np.ones((n,n,3),'f')
        ao = 1
        if i == 0:
            a = x+.017*f(8,3)+.008*f(22,5)+.0019*f(71,18)
            for k,l,size in [(.32,.69,.057),(.84,.11,.029),(.64,.38,.026),(.17,.18,.035)]:
                d = ((x-k)**2+((y-l)*1.38)**2)/size**2
                a += .84*(x-k)*np.exp(-.52*d)
            line = field(a,y,197,7)+.53*field(a,y,316,17)
            veins = np.sin(a*422+f(36,4)+.32*f(86,12))
            splits = sat(1.7*(field(a,y,157,6,22)-1.34))
            tone = 192+17*broad+25*line+18*veins+17*fine-90*splits
            h = .43*line+.56*veins-1.4*splits+.15*fine
            tint[:,:,2] += .07*broad
            ao = 1-.31*splits
        elif i == 1:
            grain = np.hypot(x-.53,y-.456)+.007*broad+.0018*mid
            radial = np.sin(581*grain+.34*f(82))
            split = sat(1.5-np.abs(np.sin(7*np.arctan2(x-.53,y-.456)+grain*1.3+.03*mid))*32)*sat(6*grain-.56)
            tone = 207+23*radial+13*broad+11*mid+17*fine-138*split
            h = .37*radial+.18*fine-1.45*split
        elif i == 2:
            chip = f(132)+.53*f(317)+.59*mid
            seam = sat(1-10*abs(f(9)+.19*mid+.061*chip))
            planes = np.abs(f(18)+.5*f(34))
            tone = 191+16*broad+16*chip+10*fine-48*seam+10*planes
            h = .46*chip+1.26*planes+.15*fine-1.1*seam
            tint[:,:,0] += .05*broad
            tint[:,:,2] -= .04*broad
            ao = 1-.25*seam
        else:
            peen = f(41)+.53*f(72)+.83*broad
            rust = sat(.68*peen+.29*f(175)-1.3)
            tint[:,:,1] -= .39*rust
            tint[:,:,2] -= .68*rust
            scratch = sat(f(8,476)-1.51)
            tone = 208+16*peen+14*fine+24*scratch
            h = .69*peen+.088*fine-.27*scratch+.23*rust
            rough = .397+.051*mid+.27*rust+.059*fine
            metal = .74-.54*rust
        tiles.append(maps(tint*tone[...,None],h,rough,metal,ao))
    for tile,dye in zip(tiles[1],weave()):
        tile[:,512:] = .5*(dye[:,::2]+dye[:,1::2])
    fir,mask = needles()
    grass,tips = blades()
    leaves,edges = leaf_cluster()
    for tile,spray,tuft,cluster in zip(tiles[1],fir,grass,leaves):
        tile[:256,:256] = tile[:,:512].reshape(256,4,256,2,3).mean((1,3))
        tile[:256,256:512] = cluster
        tile[256:512,:512] = tuft
        tile[512:,:512] = spray
    sheets = [np.vstack([np.hstack([t[k] for t in tiles[j:j+2]]) for j in (0,2)]) for k in range(3)]
    coverage = np.ones((2048,2048),'f')
    coverage[:256,1280:1536] = edges
    coverage[256:512,1024:1536] = tips
    coverage[512:1024,1024:1536] = mask
    sheets[0] = np.dstack((sheets[0],255*coverage))
    bake('Joinery',sheets)


def weave():
    n = 1024
    y,x = np.indices((n,n),dtype='f')/n
    line = np.sin(x*947)*np.sin(y*1341)
    rng = np.random.default_rng(818)
    fleck = rng.standard_normal((n,n),dtype='f')
    dye = field(x,y,19,8)+.46*field(x,y,69,20)+.25*field(x,y,150,24)
    s = np.abs(2*x-1)
    diamond = np.abs(y-.41)+s*.224
    border = (s>.868)|(y<.079)|(y>.887)
    band = (abs(s-.81)<.014)|(abs(y-.853)<.008)
    arch = (abs(diamond-.175)<.013)|(abs(diamond-.21)<.005)
    sun = ((s*.32)**2+(y-.41)**2<.068**2)
    fork = (abs(s*.21-y+.472)<.021)&(s<.63)
    dart = (s<.068)&(y>.39)&(y<.78-s*1.8)
    colors = mix([148,27,43],[74,23,39],border.astype('f'))
    colors = mix(colors,[246,192,99],(arch|band|sun|fork|dart)*sat(.96+.17*dye+.09*fleck))
    return maps(colors*(.9+.054*dye+.053*fleck+.11*line)[...,None],.27*line+.076*fleck,.83+.03*dye,0,1)

