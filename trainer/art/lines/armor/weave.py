import math
import numpy as np
from wear import grain, jpeg, normals, pixels, smooth


def saddle(base,orm,planes,n):
    row=13*n//16
    count=5*n//32
    strip=slice(row,row+count)
    u=np.arange(n,dtype="f")[None,:]/n
    v=np.arange(count,dtype="f")[:,None]/count
    edge=np.minimum(v,1-v)
    offset=edge-.194+.006*np.sin(138*u+16*v)
    angle=(34*u+.37*np.sign(v-.5)+offset*1.15)%1-.5
    bed=np.exp(-(offset/.073)**2)
    thread=smooth((1.34-np.hypot(offset/.041,angle/.341))*2.2)
    pierce=np.exp(-((np.abs(angle)-.386)/.095)**2-(offset/.068)**2)
    crease=np.exp(-((edge-.095)/.018)**2)
    wax=np.exp(-((edge-.065)/.027)**2)
    dark=49*bed+56*crease+72*pierce
    burnish=np.asarray([103,143,158],dtype="f")
    base[strip]=np.clip(base[strip]+(26*wax-dark)[:,:,None]+thread[:,:,None]*burnish,13,255)
    orm[strip,:,0]=np.clip(orm[strip,:,0]-dark+thread*56,27,255)
    normal=pixels(planes["normal"],n)
    form=normals((thread*2.9-pierce*2.3-bed-crease+wax*.66)*(n/2048))
    normal[strip]=np.clip(normal[strip]+form.astype("f")-(128,128,255),0,255)
    planes["normal"]=jpeg(normal)


def mantle(planes,n):
    rng=np.random.default_rng(19408)
    edge=3*n//4
    u=(np.arange(edge,dtype="f")[None,:]/n-32/4096)*(4096/3008)
    v=(np.arange(n,dtype="f")[:,None]/n-32/4096)*(4096/4032)
    def wool(x,y):
        return grain(rng,n,x,y)[:,:edge]
    tufts=wool(97,89)*.58+wool(221,183)*.42
    scuff=wool(16,22)*.71+wool(36,52)*.34
    woolen=wool(485,661)
    ticks=rng.standard_normal((n,edge),dtype="f")
    warp=u*154+.135*tufts+.085*scuff+.037*woolen
    weft=v*282+.138*woolen+.15*tufts+.29*scuff
    stripe=np.abs((warp/18)%2-1)*18
    linen=np.cos(2*math.pi*warp)*.32+np.cos(2*math.pi*weft)*.23+np.sin(math.pi*(stripe+weft))*.48
    trim=np.minimum(np.minimum(u,1-u),1.91*(1-v))+.00053*tufts+.00031*woolen
    band=1-smooth((trim-.041)/.005)
    path=np.where(np.minimum(u,1-u)<(1-v)*1.91,v*72,u*38)
    stitch=smooth((.0038-np.abs(trim-.022))/.002)*smooth((.36-np.abs(path%1-.5))/.107)
    lip=smooth((.005-np.abs(trim-.066))/.004)
    seam=smooth((.0038-np.abs(trim-.05))/.0027)
    diamond=np.abs(np.abs(path*.5%1-.5)*.057+np.abs(trim-.102)-.0225)
    stitch+=smooth((.004-diamond)/.003)
    end=smooth((v-.658+.061*scuff+.028*tufts+.031*linen)/.337)
    dark=smooth((.243+.042*tufts+.02*scuff-trim)/.138)
    nap=linen*34+tufts*12+woolen*7+ticks*4+scuff*7
    fur=smooth((.122-v)*46)*smooth((.415-np.abs(u-.5))*36)
    pile=wool(289,12)*17+wool(569,39)*12+woolen*5+tufts*8
    base=pixels(planes["base"],n)
    for i,(top,foot,border) in enumerate(((223,109,54),(222,74,42),(216,62,48))):
        tone=top-(top-foot)*np.maximum(end,.84*dark)
        tone=tone+(border-tone)*band
        tone+=nap*(1-.58*band)+lip*55-seam*56+stitch*(113 if i!=2 else 90)
        tone+=fur*(224+pile-tone)
        base[:,:edge,i]=np.clip(tone,14,255)
    planes["base"]=jpeg(base)
    orm=pixels(planes["orm"],n)
    orm[:,:,1]=np.clip(237+.061*orm[:,:,1],237,255)
    orm[:,:,2]=0
    orm[:,:edge,0]=np.clip(244-58*seam-12*dark+linen*12+tufts*5,0,255)
    planes["orm"]=jpeg(orm)
    height=linen*.24+tufts*.45+scuff*1.9+woolen*.12-.84*seam+1.71*stitch+.68*lip
    height+=fur*(pile*.024-height)
    normal=pixels(planes["normal"],n)
    normal[:,:edge,:]=normals(height)
    planes["normal"]=jpeg(normal)
