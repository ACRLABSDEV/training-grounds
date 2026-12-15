import math
import subprocess
import numpy as np

def pixels(data,n):
    raw=subprocess.check_output(["magick","jpeg:-","-depth","8","rgb:-"],input=data)
    return np.frombuffer(raw,"u1").reshape(n,n,3)[::-1].copy()

def jpeg(rgb):
    n=len(rgb)
    return subprocess.check_output(["magick","-size",f"{n}x{n}","-depth","8","rgb:-","-sampling-factor","4:4:4","-quality","93","-strip","jpeg:-"],input=rgb[::-1].tobytes())

def grain(rng,n,w,h):
    a=rng.standard_normal((h+1,w+1),dtype="f")
    for count in (w,h):
        u=np.arange(n,dtype="f")*(count/n)
        i=u.astype("i")
        t=u-i.astype("f")
        t=t*t*(3-2*t)
        a=(a[:,i]*(1-t)+a[:,i+1]*t).T
    return a

def cuts(rng,n,brass):
    gouge=np.zeros((n,n),"f")
    lip=np.zeros_like(gouge)
    def score(x,y,end_x,end_y,width,power):
        dx=end_x-x
        dy=end_y-y
        length=math.hypot(dx,dy)
        pad=width*4.4
        x0=max(0,int((min(x,end_x)-pad)*n))
        x1=min(n,int((max(x,end_x)+pad)*n)+1)
        y0=max(0,int((min(y,end_y)-pad)*n))
        y1=min(n,int((max(y,end_y)+pad)*n)+1)
        u=(np.arange(x0,x1,dtype="f")[None,:]/n-x)/length
        v=(np.arange(y0,y1,dtype="f")[:,None]/n-y)/length
        t=np.clip((u*dx+v*dy)/length,0,1)
        depth=np.sin(math.pi*t).clip(0,1)**.64
        d=(v*dx-u*dy)/width+.22*np.sin(t*8)*depth
        d+=rng.uniform(-.82,.82)*depth+rng.standard_normal(d.shape,dtype="f")*.084
        strength=depth*power
        patch=np.s_[y0:y1,x0:x1]
        gouge[patch]=np.maximum(gouge[patch],np.exp(-2.36*d*d)*strength)
        lip[patch]=np.maximum(lip[patch],np.exp(-3.41*(d-.96)**2)*strength)
    flaws=[
        (.142,.071,.058,-.048,.0037),(.081,.167,.079,-.034,.0024),(.285,.235,.061,.027,.002),
        (.376,.419,-.071,.074,.0039),(.126,.546,.035,-.042,.0021),(.22,.591,.08,-.029,.0018),
        (.064,.322,-.031,.029,.0041),(.443,.537,.016,.029,.0032),(.405,.809,.056,.024,.0041),
        (.603,.27,-.023,.039,.0036),(.733,.387,.054,-.026,.0039),(.883,.188,.046,-.009,.003)
    ] if brass else [
        (.238,.141,.037,-.062,.0026),(.324,.069,.052,.033,.0019),(.089,.241,-.026,.027,.0036),
        (.246,.474,.063,.027,.0029),(.177,.416,-.035,.068,.0023),(.376,.507,.031,-.021,.0017),
        (.299,.842,-.037,.066,.0029),(.196,.937,-.078,-.024,.0028),(.129,.855,.042,.029,.0021),
        (.652,.23,.054,.074,.0035),(.795,.13,.032,.047,.0028),(.813,.242,.044,.028,.0024),
        (.562,.581,.081,.038,.0027),(.639,.61,-.033,.073,.0023),(.862,.878,.054,-.056,.0025)]
    for x,y,dx,dy,radius in flaws:
        score(x,y,x+dx,y+dy,radius,.96 if brass else .82)
        if rng.random()<.73:
            shift=rng.uniform(2.8,5.2)*radius
            score(x+dx*.25,y+shift+dy*.25,x+dx*.91,y+dy*.81+shift,radius*.49,.61)
    for _ in range(265):
        x,y=rng.uniform(.017,.983,2)
        length=rng.uniform(.007,.056)
        a=rng.uniform(-1.48,1.08)
        score(x,y,x+length*math.cos(a),y+length*math.sin(a),rng.uniform(.00044,.00158),rng.uniform(.26,.82))
    return gouge,lip

def smooth(x):
    f=np.clip(x,0,1)
    return f*f*(3-2*f)

def nearest(p,values):
    d=np.abs(p-values[0])
    for value in values[1:]:
        d=np.minimum(d,np.abs(p-value))
    return d

def normals(height):
    dy,dx=np.gradient(height)
    k=127/np.sqrt(1+dx*dx+dy*dy)
    return np.stack((128-dx*k,128-dy*k,128+k),axis=-1).astype("u1")

def patina(planes,family,n,skinned=True):
    if family=="cloth":
        from weave import mantle
        mantle(planes,n)
        return
    if family=="leather":
        orm=pixels(planes["orm"],n)
        orm[:,:,1]=np.clip(156+.479*orm[:,:,1],192,250)
        orm[:,:,2]=0
        base=np.clip(1.12*pixels(planes["base"],n)-49,0,255).astype("u1")
        if skinned:
            from weave import saddle
            saddle(base,orm,planes,n)
        planes["orm"]=jpeg(orm)
        planes["base"]=jpeg(base)
        return
    brass=family=="brass"
    rng=np.random.default_rng(14372 if brass else 14791)
    hammer=grain(rng,n,48,47)*.64+grain(rng,n,87,95)*.36
    stain=grain(rng,n,13,15)*.61+grain(rng,n,6,8)*.42
    grit=grain(rng,n,468,486)*.79+grain(rng,n,183,188)*.42
    x=np.arange(n,dtype="f")[None,:]/n
    y=x.T
    u=(x-.032)/.436
    v=(y-.023)*39/.954
    roll=nearest(v,[1.16,3,8.33,11.8,15.76,21.13,23.3,32.12,34,36.92])*.024
    band=nearest(u,[.02,.109,.885,.977])*.436
    arc=np.hypot((x-.75)*.95,(y-.238)*1.29)
    ring=nearest(arc,[.072,.123,.16])
    dist=np.where(x<.495,np.minimum(roll,band),np.where(y<.453,ring,.34))
    margin=np.exp(-(dist/.012)**2)
    flecks=grit*.81+hammer*.61+stain*.21
    chip=np.clip((flecks-1.21)*2,0,1)*margin
    pit=np.clip((-flecks-1.24)*2,0,1)*(.09+.91*margin)
    tarnish=np.clip(-.71*stain-.31*hammer+.11*grit-.14,0,1)*(.23+.77*margin)
    gouge,lip=cuts(rng,n,brass)
    wear=np.maximum(chip,lip)
    t=np.abs(2*u-1)
    panel=np.minimum(v,24-v)
    crown=6.94-.95*np.maximum(0,1-8.7*t)-.58*np.maximum(0,(t-.49)*5)
    lower=3.53+.52*np.maximum(0,(t-.49)*5)
    notch=np.maximum(0,.54-np.abs(t*6.6-1.44))
    s=np.minimum(np.abs(np.abs(panel-crown)-notch),np.abs(panel-lower))
    edge=np.minimum(s,.04+np.abs(t-.68)*6.3+np.maximum(0,np.abs(panel-4.9)-.81))
    cut=smooth((.116-edge)*14)*smooth((.715-t)*39)
    bevel=smooth((.091-np.abs(edge-.149))*13)*smooth((.705-t)*36)
    base=np.empty((n,n,3),"u1")
    value=(182 if brass else 191)+stain*3+hammer*3+grit*1.5-22*tarnish-120*gouge+90*wear-102*pit
    value+=margin*(13+grit*6+hammer*6)+bevel*36-85*cut
    for k,dark in enumerate((0,12,29) if brass else (25,12,1)):
        base[:,:,k]=np.clip(value-dark*tarnish+7*wear,22,255)
    planes["base"]=jpeg(base)
    rough=(34 if brass else 39)+hammer*5+stain*4+grit*3
    rough+=tarnish*71+pit*62+gouge*68-wear*28-margin*11+cut*57-bevel*12
    orm=np.empty_like(base)
    orm[:,:,0]=np.clip(254-71*pit-111*gouge-21*tarnish-125*cut,0,255)
    orm[:,:,1]=np.clip(rough,31,217)
    orm[:,:,2]=np.clip(253-tarnish*57-gouge*68-pit*76+wear*19-cut*66,45,255)
    planes["orm"]=jpeg(orm)
    height=(.371*hammer+.014*grit-1.37*gouge+.48*lip-.87*pit-.56*chip-1.78*cut+.38*bevel)*(n/2048)
    planes["normal"]=jpeg(normals(height))
