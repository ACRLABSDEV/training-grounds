import numpy as np
from .polish import unit, smooth


def hill(t, r):
    return np.exp(-(t/r)**2)


def arm(bones, joints, side):
    suffix = "_l" if side > 0 else "_r"
    chain = [name+suffix for name in ("upper_arm", "upper_arm_twist", "forearm", "forearm_twist")]
    shoulder, pivot, wrist = (np.array(bones[k+suffix]["head"]) for k in ("upper_arm", "forearm", "hand"))
    up, low = unit(pivot-shoulder), unit(wrist-pivot)
    n = 40
    heights = np.r_[np.linspace(-.571, -.261, 10)[:-1], np.linspace(-.261, -.085, 16)[:-1],
                    np.linspace(-.085, .09, 26)[:-1], np.linspace(.09, .245, 15)[:-1], np.linspace(.245, .58, 13)]
    u, d = np.meshgrid(np.linspace(0, 1, n+1), heights)
    turn = smooth(-.19, .19, d)[..., None]
    axis = unit((1-turn)*up + turn*low)
    bend = np.array([-.869*side, -.435, .232])
    out = side*unit(np.cross(bend, axis))
    forward = side*np.cross(axis, out)
    t = 2*np.pi*(u-.25)
    x, z = np.sin(t), np.cos(t)
    front, back = smooth(-.18, .67, z), smooth(.04, -.64, z)
    lateral = smooth(-.04, .65, x)
    def mass(c, w, angle, spread):
        return hill(d-c,w)*hill(2*np.sin((t-angle)/2),spread)
    triceps = mass(-.193+.05*x, .133, 2.37-.87*d, .518) + .84*mass(-.156+.025*x, .115, 3.66, .5)
    end = d+.113-.086*np.hypot(x-.1,.104)
    hollow = hill(end,.021)*back*hill(d+.1,.081)
    line = z-.46+1.87*(d+.09)
    flex = mass(-.167-.036*x,.104,.11,.83)
    outside = mass(-.128+.059*z,.093,1.54,.49)
    split = lateral*hill(line,.123)*hill(d+.128,.103)
    ridge = mass(.081,.164,1.13+2.94*d,.398)
    extensor = mass(.103,.128,2.04+2.5*d,.431)
    ulna = mass(.148,.139,2.95+2.12*d,.199)
    flexor = mass(.108+.036*x,.11,-1.1+1.8*d,.678)
    pronator = mass(.108-.061*x,.078,.17,.492)
    divide = lateral*hill(z+.066+2.75*d,.117)*hill(d-.125,.121)
    knob = hill(d+.009+.016*x,.029)*hill(z+.066,.348)
    point = mass(.014+.01*x,.035,2.83,.522)
    tendon = mass(-.055,.06,3.12,.321)
    fold = hill(d-.009-.023*x+.02*x*x,.018)*front
    r = np.interp(d,[-.58,-.52,-.44,-.32,-.25,-.18,-.11,-.064,-.034,0,.042,.093,.151,.19,.234,.29,.38,.489,.58],
                  [.084,.12,.124,.115,.109,.1,.089,.082,.078,.08,.083,.092,.096,.095,.09,.09,.081,.071,.068])
    r += .039*flex + .034*triceps + .027*outside - .008*split - .006*hollow
    r += .032*ridge + .03*extensor + .012*ulna + .024*flexor + .024*pronator - .007*divide
    r += .024*knob + .058*point + .013*tendon - .016*fold
    r -= .008*mass(.023,.042,2.205,.308)
    r += hill(d,.077)*(.009*back-.006*front)
    center = pivot+d[...,None]*np.where(d[...,None]<0,up,low)
    center += .009*hill(d,.125)[...,None]*out
    p = center+r[...,None]*(x[...,None]*out + z[...,None]*forward)
    du = np.roll(p[:,:n],-1,axis=1)-np.roll(p[:,:n],1,axis=1)
    tangent = unit(np.concatenate([du,du[:,:1]],axis=1))
    normal = side*unit(np.cross(tangent,np.gradient(p,axis=0)))
    sign = np.sign(((p-center)*normal).sum(axis=-1).mean())
    normal *= sign
    tangent = np.dstack((tangent,np.full_like(d,sign*side)))
    light = .195 + .135*x - .052*z
    light += .63*flex + .46*outside + .78*triceps - .213*split - .23*hollow
    light += .72*extensor + .51*ridge + .365*flexor + .44*pronator + .33*ulna - .25*divide
    light += .33*point + .26*knob + .152*tendon - .225*fold
    light -= .2*hill(d+.041,.033)*hill(z+.58,.38)
    light -= .135*hill(d-.022,.031)*hill(z+.57,.202)
    light *= .25+.75*smooth(-.294,-.166,d)*(1-smooth(.145,.228,d))
    value = np.clip(.1+light,.11,1)
    color = np.dstack([value,value**1.08,value**.85,np.ones_like(d)])
    width = .077+.132*smooth(-.39,.78,z)
    hinge = smooth(-width,width,d-.012*back)
    twist = .809*smooth(-.53,-.084,d)
    roll = .81*smooth(.037,.51,d)
    weights = np.dstack(((1-hinge)*(1-twist),(1-hinge)*twist,hinge*(1-roll),hinge*roll))
    ids = np.broadcast_to([joints.index(k) for k in chain],weights.shape)
    tex = np.dstack(((u+(side<0))*.5,.5+d*.847))
    arrays = dict(POSITION=p,NORMAL=normal,TANGENT=tangent,TEXCOORD_0=tex,COLOR_0=color,JOINTS_0=ids,WEIGHTS_0=weights)
    def section(j,k):
        data = {name:a[j:k].reshape(-1,a.shape[-1]) for name,a in arrays.items()}
        start = np.arange((k-j-1)*(n+1)).reshape(-1,n+1)[:,:n].ravel()
        tris = (start[:,None]+np.array([0,1,n+1,n+1,1,n+2])).reshape(-1,3)
        if side*sign<0:tris=tris[:,::-1]
        return data,tris
    cut = np.searchsorted(heights,0)
    return section(0,cut+1), section(cut,len(heights))


def arms(spec,joints):
    bones = {b["name"]:b for b in spec["bones"]}
    pairs = zip(arm(bones,joints,1),arm(bones,joints,-1))
    result = {}
    for name,((a,fa),(b,fb)) in zip(("Reef_upperArms","Reef_forearms"),pairs):
        mesh = {k:np.concatenate((a[k],b[k])) for k in a}
        result[name] = {3:(mesh,np.concatenate((fa,fb+len(a["POSITION"]))))}
    return result
