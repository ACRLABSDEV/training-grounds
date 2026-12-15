from pathlib import Path
from math import cos, sin, atan2, pi, sqrt, radians, hypot
from subprocess import check_output
from functools import lru_cache
from base64 import b64encode
import json
import numpy as np

root = Path(__file__).resolve().parents[3]
media = root / '.eyes/results/hud-art'
hud = root / 'app/src/hud'
size = 160
Y, X = ((np.mgrid[0:size,0:size].astype('f')+.5) * (100/size))
buf = np.zeros((size,size,3), dtype='f')
rng = np.random.default_rng(739)
paintings = {}
index = {}
clamp = lambda x: np.clip(x,0,1)
plane = lambda x: np.asarray(x)[...,None]

def rgb(c):
    if isinstance(c, str):
        return np.array(list(bytes.fromhex(c)), dtype='f')
    return np.asarray(c,dtype='f')

def mix(a,b,f):
    return rgb(a)+(rgb(b)-rgb(a))*plane(f)

def palette(t,cols):
    colors = np.array([rgb(c) for c in cols.split()])
    i = clamp(t)*(len(colors)-1.001)
    k = i.astype('i')
    return mix(colors[k], colors[k+1], i-k)

def noise(n):
    a = rng.normal(0,1,(n+1,n+1)).astype('f')
    y, x = Y*n/100, X*n/100
    i,j = y.astype('i'), x.astype('i')
    return ((a[i,j]*(1-x+j)+a[i,j+1]*(x-j))*(1-y+i)
            +(a[i+1,j]*(1-x+j)+a[i+1,j+1]*(x-j))*(y-i))

grit = noise(138)
cloud = noise(4)*.56 + noise(9)*.39 + noise(21)*.24 + noise(48)*.16 + grit*.11
tooth = grit*3 + cloud*5 + noise(70)*2
metal = '10121c 464660 aab1b9 f4f9fc 768094 323b54 171928 878992'
gold = '271205 ba631b ffc952 fff2ae ca812c 9a4815 401c12 dc8c37'
steel = '0d1526 344c6d 729ab2 dbeafb fffffc 495e7b 222c40 7590a1'
bronze = '240e08 7d3617 f78e3d ffebac a14d29 5e2311 44171b b6591e'
leather = '13090a 522722 aa5232 d8925b 8b4024 5e2419 301316 582418'
ivory = '321916 aa6748 d49862 fff1bc fffcdb d0ae8e 805747 49342d'
iron = '060810 17192a 616074 a4a1ad 555364 2a2d49 090d1e 5a5873'
ice = '022345 135197 74d3f8 e1faff 6dd7fa 3280bd 082e57 5084ad'

def blend(mask,c,alpha=1):
    buf[:] += (rgb(c) - buf) * plane(clamp(mask*alpha))

def add(mask,c,power=1):
    buf[:] += rgb(c)*plane(mask*power)

def axes(x,y,turn=0):
    a = radians(turn)
    return (X-x)*cos(a)+(Y-y)*sin(a), (Y-y)*cos(a)-(X-x)*sin(a)

def ellipse(x,y,w,h=None,turn=0):
    h = h or w
    u,v = axes(x,y,turn)
    return (1-np.sqrt((u/w)**2+(v/h)**2))*min(w,h)

def spot(x,y,w,h=None,turn=0):
    u,v=axes(x,y,turn)
    return np.exp(-((u/w)**2+(v/(h or w))**2))

def glow(x,y,w,c,power=1,h=None,turn=0):
    add(spot(x,y,w,h,turn),c,power)

def flare(x,y,r,c='ffcc81',a=1):
    glow(x,y,r,c,.48*a)
    glow(x,y,r*.32,'ffffdb',a)
    glow(x,y,1.5*r,c,.94*a,.07*r,-12)
    glow(x,y,1.05*r,c,.76*a,.065*r,77)

def curve(points):
    path = [points[0]]
    for p in points[1:]:
        if len(p) == 2:
            path.append(p)
            continue
        x,y=path[-1]
        a,b=p[:2]
        for i in range(1,10):
            t=i/9
            k=1-t
            if len(p)==4:
                path.append((k*k*x+2*t*k*a+t*t*p[2],k*k*y+2*t*k*b+t*t*p[3]))
            else:
                path.append((k**3*x+3*t*k*k*a+3*t*t*k*p[2]+t**3*p[4],k**3*y+3*t*k*k*b+3*t*t*k*p[3]+t**3*p[5]))
    return path

def distance(points,closed=True):
    path=curve(points)
    if closed: path.append(path[0])
    inside=np.zeros(X.shape,bool)
    d=np.full_like(X,1e5)
    for (x,y),(u,v) in zip(path, path[1:]):
        dx=u-x
        dy=v-y
        if dx==dy==0: continue
        if closed and dy:
            inside ^= ((Y<y)!=(Y<v)) & (X<(u-x)*(Y-y)/dy+x)
        t=clamp(((X-x)*dx+(Y-y)*dy)/(dx*dx+dy*dy))
        np.minimum(d,(X-x-t*dx)**2+(Y-y-t*dy)**2,out=d)
    d=np.sqrt(d)
    return np.where(inside,d,-d) if closed else d

def ink(points,c,opacity=1):
    blend(distance(points)+.5,c,opacity)

def line(points,c,width=1,opacity=1):
    blend(width*.5+.48-distance(points,False),c,opacity)

def oval(x,y,w,h,c,turn=0,opacity=1):
    blend(ellipse(x,y,w,h,turn)+.45,c,opacity)

def rim(d,c,width=1,opacity=1):
    blend(width*.5+.45-abs(d),c,opacity)

def cast(d,amount=1,r=1.4):
    blend(np.exp(-np.maximum(0,-np.roll(d,(3,2),(0,1)))/r),'04020a',amount)

def bevel(d,color,thick=2,shine=1,dark=1):
    if dark:
        cast(d,.88*dark,2.1)
    dy,dx=np.gradient(d)
    light=np.clip((.85*dy+.6*dx)*size/100,-1,1)
    face=rgb(color)+plane(tooth)
    edge=face*.61+plane(35+light*108*shine+72*(light>.8)*shine)
    blend(d+.52,mix(face,edge,clamp(thick+.5-d)))
    rim(d-.05,'09050b',.95,.82)
    if shine:
        rim(d-thick*.84,'fff3cb',.74,.27*shine)

def plate(points,colors=metal,turn=0,edge=1.7,glint=1,shade=1):
    d=distance(points)
    if isinstance(colors,str) and ' ' in colors:
        t=axes(50,50,turn)[0]
        tt=t[d>0]
        if not len(tt): return
        colors=palette((t-tt.min())/max(1,tt.max()-tt.min())+cloud*.016,colors)
    bevel(d,colors,edge,glint,shade)

def ball(x,y,w,h,base,turn=0,gloss=1,reflection='a4cbff',shadow=.92):
    u,v=axes(x,y,turn)
    u,v=u/w,v/h
    r=np.sqrt(u*u+v*v)
    z=np.sqrt(clamp(1-r*r))
    d=(1-r)*min(w,h)
    if shadow: cast(d,shadow)
    a=radians(turn)
    nx=u*cos(a)-v*sin(a)
    ny=v*cos(a)+u*sin(a)
    light=clamp(-.48*nx-.68*ny+z*.5)
    highlight=clamp(-.39*nx-.56*ny+z*.732)
    bounce=clamp(.76*nx+.39*ny+z*.28)
    c=rgb(base)*plane(.13+.9*light+.21*np.exp(-((ny-.72)/.14)**2))+plane(tooth)
    c+=rgb(reflection)*plane((1-z)**2*.54+bounce**8*.85*gloss)
    c+=rgb('fffadf')*plane((highlight**14*.42+highlight**76*.86)*gloss)
    blend(d+.4,c)
    rim(d,'090612',.92,.74)

def rod(a,b,w,h=None,colors=metal,shade=True):
    h=w if h is None else h
    u,v=axes(*a,np.degrees(atan2(b[1]-a[1],b[0]-a[0])))
    length=hypot(b[1]-a[1],b[0]-a[0])
    r=w+(h-w)*clamp(u/length)
    d=np.minimum(np.minimum(u,length-u),r/2-np.abs(v))
    if shade: cast(d,.73)
    blend(d+.45,palette(v/np.maximum(.1,r)+.5,colors)+plane(tooth))
    rim(d,'070915',1,.75)

def dots(x,y,w,h,count,c='fff7cc',r=1.1):
    for i in range(count):
        dx,dy=rng.normal(0,[w,h])
        s=rng.uniform(.25,r*1.3)
        oval(x+dx,y+dy,s,s,c,opacity=rng.uniform(.45,1))

def sparks(x,y,count,c='ffbb4b',length=35):
    for i in range(count):
        a=rng.uniform(0,pi*2)
        s=rng.uniform(4,length*.94)
        t=s+rng.uniform(3,12)
        u,v=cos(a),sin(a)
        line([(x+u*s,y+v*s),(x+t*u,y+t*v)],c,rng.uniform(.3,1.65),rng.uniform(.45,1))

def ground(c='445182',x=48,y=48,w=58):
    buf[:]=rgb('050308')+plane(clamp(spot(x,y,w)*(.68+cloud*.22+grit*.05)))*rgb(c)
    buf[:]+=plane(grit*2)
    dots(x,y,28,24,10,c,.8)

def rays(x,y,turn,c='ffa026',n=24,w=2.4):
    for i in range(n):
        angle=radians(turn+rng.uniform(-.16,.16)*90)
        v=rng.normal(0,19)
        u=rng.uniform(4,32)
        t=rng.uniform(42,121)
        pt=lambda u,v:(x+cos(angle)*u-sin(angle)*v,y+sin(angle)*u+cos(angle)*v)
        ink([pt(u,v),pt(t,v+rng.uniform(-2,2)),pt(u+6,v+w*rng.uniform(.3,2))],c,rng.uniform(.12,.65))

@lru_cache(None)
def original(name):
    path=media/'sources'/(name+'.png')
    data=check_output(['magick','-limit','thread','1',str(path),'-bordercolor','none','-border','2','-trim','+repage','-gravity','center','-background','none','-resize','312x312','-extent','320x320','-depth','8','rgba:-'])
    return np.frombuffer(data,dtype=np.uint8).reshape(320,320,4).astype('f')

def model(name,x,y,scale,roll=0,gain=1,tint=None,light=.8,flip=False):
    img=original(name)
    a,b=axes(x,y,roll)
    w,h=scale if isinstance(scale,tuple) else (scale,scale)
    a,b=a/w,b/h
    u=np.clip((160+320*a*(-1 if flip else 1)).astype('i'),0,319)
    v=np.clip((160+320*b).astype('i'),0,319)
    rgba=img[v,u]
    mask=rgba[:,:,3]/255*(np.maximum(abs(a),abs(b))<.5)
    c=rgba[:,:,:3]
    if tint:
        c=palette((c@np.array([.32,.57,.11],dtype='f'))/255,tint)
    c=(c-32)*gain+32
    blend(np.roll(mask,(3,3),(0,1)),'080508',light)
    blend(mask,c)
    return mask

def save(name):
    if name in index: raise ValueError(name)
    img=buf.copy()
    img*=plane(.73+.27*clamp((56-np.hypot(X-50,Y-50))/17))
    img+=plane(grit*3.8+cloud*2)
    img=(img-45)*1.045+45
    index[name]=len(paintings)
    paintings[name]=np.clip(img,0,255).astype('uint8')

def arc(points,c,width=9,taper=.12,core='fff5e1'):
    path=curve(points)
    d=np.full_like(X,10000)
    for i,((x,y),(u,v)) in enumerate(zip(path,path[1:])):
        dx,dy=u-x,v-y
        t=clamp(((X-x)*dx+(Y-y)*dy)/(dx*dx+dy*dy+1e-6))
        r=width*(taper+(1-taper)*clamp(np.sin(np.pi*(i+t)/(len(path)-1)))**.83)
        np.minimum(d,np.sqrt((X-x-dx*t)**2+(Y-y-dy*t)**2)/np.maximum(.1,r),out=d)
    add(np.exp(-.32*d**2),c,.48)
    blend((1-d)*6,c,.86)
    add(np.exp(-7*d**2),c,.52)
    blend((.41-d)*4.5,core,.98)

def charge(x,y,r,c,core='ffffc1'):
    glow(x,y,r*2.4,c,.69)
    oval(x,y,r*1.18,r*1.18,'220f10',opacity=.65)
    ball(x,y,r,r,c,gloss=.55,shadow=0)
    glow(x,y,r,c,1.42)
    glow(x-1,y-1,r*.57,core,.9)
    rim(ellipse(x,y,r*.79),core,1.3,.72)

def magick(data,w,h,*ops):
    return check_output(['magick','-limit','thread','1','-size',f'{w}x{h}','-depth','8','rgb:-',*ops],input=data)

def export():
    across=10
    rows=max(2,(len(paintings)+across-1)//across)
    img=np.zeros((size*rows,size*across,3),dtype='uint8')
    for i,piece in enumerate(paintings.values()):
        row,col=divmod(i,across)
        img[row*size:(row+1)*size,col*size:(col+1)*size]=piece
    magick(img.tobytes(),across*size,rows*size,'-resize','75%',str(media/'studio.png'))
    webp=magick(img.tobytes(),across*size,rows*size,'-filter','Lanczos','-resize','50%','-unsharp','0x0.65+0.46+0.03','-quality','94','-define','webp:method=5','webp:-')
    css='.hud .picture {\n'+f'  background-size: {across*100}% {rows*100}%;\n'
    (hud/'painted.css').write_text(css+'  background-repeat: no-repeat;\n  background-image: url("data:image/webp;base64,'+b64encode(webp).decode()+'");\n}\n')
    (hud/'painted.json').write_text(json.dumps(dict(columns=across,rows=rows,tiles=index),indent=2)+'\n')
    print(len(index), 'paintings', len(webp), 'bytes')
