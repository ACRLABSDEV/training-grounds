from pathlib import Path
import numpy as np
import bpy
from math import tau

DIR = Path(__file__).resolve().parent
CACHE = DIR / '.bakes'
CACHE.mkdir(exist_ok=True)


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
        save(name+'_'+role,data,q)


def coord(t):
    return 3.72*t+9.48*t**5+26.8*t**11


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
    return pressure,scrape


def earth():
    n = 3072
    marks,scrapes = brush_marks(n)
    out = np.zeros((3,n,n,3),'B')
    axis = coord(np.arange(n,dtype='f')*2/n-1)
    for lo in range(0,n,256):
        start,end = max(0,lo-5),min(n,lo+261)
        x,y = np.broadcast_arrays(axis[None,:],axis[start:end,None]-1.1)
        u,v = x/16,y/16
        def f(k,s=0):
            return field(u,v,k,seed=60*k+s)
        dust = f(2218)+.47*f(4467)
        grit = f(701)
        clods = f(297)+.47*grit
        ripple = f(66)+.55*f(134)+.31*clods
        stain = f(9)+.44*f(17)+.23*f(30)+.099*ripple
        a = u+.0017*f(33)+.00068*f(99)+.00025*clods
        b = v+.0021*f(31)+.00083*f(114)+.00028*grit
        split = cells(a,b,41,144)
        hair = cells(a,b,87,113)
        radius = np.hypot(x,y)
        wear = ease((4.62-radius+.19*stain)/1.9)
        r = radius+.019*ripple+.035*f(16)+.006*grit
        foot = sat(marks[start:end]*(.8+.3*clods+.29*grit))
        chalk = sat(1.25-abs(r-4.18)/.061)+sat(1-abs(r-4.37)/.033)
        chalk *= sat(.55+.47*f(22)-.23*ripple+.31*grit+.11*dust)
        scuff = sat(scrapes[start:end])
        wash = sat(.71+.41*f(13)-.31*stain+.2*clods)
        fissure = sat(1.3-24*split)*wash+sat(1-12*hair)*sat(.47-.38*ripple)*.68
        seams = sat(1-3*split)*wash
        cracks = (fissure+.24*seams)*(1-.4*wear)
        aggregate = sat((clods-1.03)*2)*sat(.85-.39*ripple)
        speck = sat((grit+.5*dust-1.2)*1.7)
        fine = .83+.17*f(15)-.31*wear
        h = (1.3*ripple+.38*clods+.34*grit+.208*dust+.75*aggregate+.3*speck-1.5*cracks)*fine
        h += .45*scuff-.99*foot
        color = mix([107,61,44],[184,116,69],.48+(.29-.129*wear)*stain+.169*ripple+.144*wear)
        color = mix(color,[194,148,101],sat(.14+.295*wear+.143*f(12)+.09*ripple))
        color = mix(color,[110,96,84],sat(.139+.27*f(10)+.15*clods)*(1-wear*.75))
        color = mix(color,[244,202,131],chalk*.86)
        shade = (6*dust+11*grit+7*clods+5*ripple+29*aggregate+29*speck)*fine
        shade += 22*scuff-39*foot-44*cracks+15*sat(.75+5*(radius-4.44))*sat(1-3*abs(r-4.58))
        rough = .82+.05*ripple+.04*grit-.136*wear+.1*foot
        apron = ease((.404*x-.915*(y+2.32)+3.3)/4.6)
        court = ease((radius-3.2)/2.4)
        quiet = .26+.39*apron+.104*court
        ruts = np.sin(8.3*(r+.18*stain)+1.44*ripple)
        silt = f(4)+.5*f(8)+.31*stain
        dry = mix([105,72,59],[180,128,81],.61+.19*silt+.078*stain+.051*ripple)
        dry = mix(dry,[139,128,103],sat(.24-.26*f(5)+.26*ripple))
        rim = sat(.69+.28*f(21)+.3*wash-.29*stain+.26*grit)
        spokes = np.cos(np.arctan2(y,x)*32+.56*ripple)
        ticks = sat((spokes-.85)*11)*sat(1-abs(r-4.23)*4.9)
        gauge = sat(1-abs(r-7.66)*7.4)+.51*sat(1-abs(r-7.41)*8)
        gouge = sat(1-abs(r-4.49)*5.1)+.57*sat(1-abs(r-4.65)*7.1)
        chalk = chalk+.61*ticks+.42*gauge
        dry += (4*ruts*wash+rim*(25*chalk-12*gouge)+6*scuff-14*foot-14*cracks+4*clods)[...,None]
        dry = mix(dry,[85,83,60],.38*ease((radius-7.2)/6.9)*ease(.87+.44*f(6)+.12*stain+.19*ripple))
        h = h+.21*chalk-.35*gouge
        color = mix(color+shade[...,None],dry,quiet)
        relief = (1-.64*apron*ease((radius-1.82)/2.3))*.82
        data = maps(color,h*relief,.88+.29*(rough-.8),0,1-.13*cracks-.05*foot)
        for j,img in enumerate(data):
            out[j,lo:lo+256] = np.clip(img[lo-start:lo-start+256],0,255)
    bake('Footwork',out)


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
    bake('Joinery',[np.vstack([np.hstack([t[k] for t in tiles[j:j+2]]) for j in (0,2)]) for k in range(3)])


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

