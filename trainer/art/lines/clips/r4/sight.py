import hashlib
import json
import sys
from copy import copy
from pathlib import Path
from math import degrees, acos, sin, cos

base = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(base),str(base.parent)]

import numpy as np
from mathutils.bvhtree import BVHTree
from haste_geometry import Target
from probe import views,actor_for, body, socket, caps, center, scale, project, Targets, view_path
from asset import Glb, out, write, V, Matrix
from contact import get_mesh
from silhouette import Skin

args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
fit_names = [k for k in body if body[k].arc and (k.startswith("attack") or k=="heroic_strike")]
if set(args).intersection(body):
    fit_names = [k for k in args if k in body]
rig = Glb(out/"warrior_rig.glb")
actor = actor_for(rig)
targets = Targets()
gear = Glb(out/"weapons.glb")
rng = np.random.default_rng(404)
paths = [base/("haste-"+key+"-targets.json") for key in ["profile","fast"]]
sets = [json.loads(p.read_text())["contacts"] for p in paths]
events = [dict(id="rest")] + sets[0] + sets[1]
static = Target()
skin = Skin()
rest = {k:v.inverted() for k,v in rig.world().items()}


def depth_map():
    tag = hashlib.sha256(b"".join(p.read_bytes() for p in paths)).hexdigest()
    cache = base/"haste-depth.npz"
    if cache.exists():
        with np.load(cache) as old:
            if old["tag"]==tag:
                return old["maps"]
    order = [(x*.02, y*.02, .4) for x in range(-80,81) for y in range(40,177)]
    maps = np.zeros((len(events),161,137),np.float32)
    for k,event in enumerate(events):
        pts = static.positions if k==0 else static.deform(event["matrices"])
        world = pts*[-1,1,-1]+[0,0,2.32]
        bvh = BVHTree.FromPolygons(world.tolist(),static.faces.tolist(),all_triangles=True)
        hit = [bvh.ray_cast(p,(0,0,1),2.7)[3] for p in order]
        maps[k] = .4 + np.array([x or 3.0 for x in hit]).reshape(161,137)
        if k%15 == 0:
            print("target",k,"/",len(events),flush=True)
    np.savez_compressed(cache,tag=tag,maps=maps)
    return maps


def gap(p,q):
    return 2*degrees(acos(min(1,abs(p.dot(q)))))


def eye(view):
    dist,yaw,pitch,h,_,z,_,_=views[view]
    return V((-dist*sin(yaw)*cos(pitch),h+dist*sin(pitch),2.32-z-dist*cos(yaw)*cos(pitch)))

cameras=[eye('critic'),eye('stage')]
def clear(pos,cam):
    hit=targets.tree.ray_cast(cam, pos-cam)[3]
    return min(.4,hit-(pos-cam).length) if hit else .4

def fit(name, maps):
    take = body[name]
    c = take.beat
    side = take.hands[0]
    j = int(side=='r')
    sign = 1 if j==0 else -1
    a = getattr(take,side)
    ix = next(i for i,k in enumerate(a) if k[0]==c)
    initial = np.array(a[ix][1:])
    fids = [i for i,e in enumerate(events) if e['id']==name]
    npf = sum(i<=len(sets[0]) for i in fids)
    layers = maps[[0]+fids]
    bone = [k+"_"+side for k in ("clavicle","upper_arm","forearm","hand","weapon")]
    clav,upper,fore,hand,blade = bone
    parents = [actor.bind[k].inverted() for k in bone]
    increments = [actor.origins[r]-actor.origins[l] for l,r in zip(bone,bone[1:])]
    grip = socket(side)
    model = "mace" if j else "axe"
    verts = get_mesh(gear,model)[0]
    verts = verts[verts[:,2]>(.50 if j else .30)]
    chosen = np.unique(np.rint(verts/.032),axis=0,return_index=True)[1]
    verts = verts[chosen]
    cap = V(caps[side])
    other = [(actor.frame(take,c+i)[1]) for i in [-2,-1,0,1,2]]
    ready = actor.frame(take,0)[1]
    probe = copy(take)
    samples = {c-i*1.25:take.sample(c-i*1.25) for i in range(5)}
    probe.sample = lambda f:samples[f]
    pivot,rots = actor.frame(take,c)
    world = rig.world({k:dict(rotation=[q.x,q.y,q.z,q.w],**({"translation":pivot} if k=="hips" else {})) for k,q in rots.items()})
    parts,anchors=skin.pose(world,{k:v@rest[k] for k,v in world.items()})
    critic=skin.screen(world,parts,anchors,"critic",side)
    hip,mid = np.array(critic["hip"]),np.array(critic["mid"])
    seen = {}
    radius_min = 62.3
    tip=targets.tips[side]
    wing=V((-.072,-.997,0))
    def read(point,cam,mat,trace):
        gap=clear(trace,cam)
        center=clear(point,cam)
        face=abs((cam-point).normalized().dot(mat.to_3x3()@wing))
        return gap,center,face
    def assess(candidate):
        key = tuple(int(k) for k in candidate)
        if key in seen:
            return seen[key]
        samples[c][1][j] = key
        raw = actor.frame(probe,c)[1]
        rot = raw.copy()
        peak,opening = 0,0
        for k in bone[1:4]:
            q = raw[k].slerp(other[1][k].slerp(other[3][k],.5),.05)
            rot[k] = q
            left = other[1][k].slerp(other[0][k].slerp(raw[k],.5),.29)
            right = other[3][k].slerp(raw[k].slerp(other[4][k],.5),.29)
            peak = max(peak,gap(q,left),gap(q,right))
            opening = max(opening,gap(q,ready[k]))
        q = actor.deform[clav] @ actor.bind[clav]
        loc = actor.point[clav].copy()
        for i,k in enumerate(bone[1:]):
            loc += (q @ parents[i]) @ increments[i]
            q = q @ rot[k]
        deform = (q@parents[-1]).to_matrix().to_4x4()
        deform.translation = loc - (q@parents[-1])@actor.origins[blade]
        mat = deform @ grip
        head = mat @ cap
        point = project(head)
        radii = [float(np.linalg.norm((point-v)*scale)) for v in [hip,center,mid]]
        samples_3d = verts @ np.array(mat)[:3,:3].T+np.array(mat.translation)
        x = np.clip(np.rint(samples_3d[:,0]*50).astype(int)+80,0,160)
        y = np.clip(np.rint(samples_3d[:,1]*50).astype(int)-40,0,136)
        depths = np.max(samples_3d[:,2]-layers[:,x,y],axis=1)
        quality = np.clip((depths+.04)/.10,0,1)
        score = quality[0]*4 + quality[1:npf+1].sum()*2 + .38*quality[npf+1:].sum()
        show,front,face=read(head,cameras[0],mat,deform@tip)
        show2,front2,face2=read(head,cameras[1],mat,deform@tip)
        score-=max(0,.04-show)*58+max(0,.10-front)*22+max(0,.014-show2)*18+max(0,.045-front2)*9
        if j==0:
            score+=face*6.8+face2*1.0
        score-=abs(depths[0]-.044)*7
        score-=.005*np.linalg.norm(candidate-initial)**1.35
        score -= 2.0*max(0,radius_min-min(radii)) + .36*max(0,64-min(radii))
        score -= max(0,peak-44)*.50
        if name=='attack_mh':
            score -= max(0,opening-58)*2
        score -= .012*np.linalg.norm((point-orig)*scale) if seen else 0
        data = dict(row=key,views=[round(s,3) for s in (show,front,face,show2,front2,face2)],radii=[round(r,1) for r in radii],depths=np.rint(depths*100).astype(int).tolist(),peak=round(peak,1),opening=round(opening,1),screen=np.rint((point-center)*scale).astype(int).tolist())
        seen[key] = (float(score),data,point,deform)
        return seen[key]
    value,detail,orig,_ = assess(initial)
    print(name,"before",detail,flush=True)
    if len(fit_names)==1:
        for key in args:
            if ',' in key:
                assess(np.array([int(v) for v in key.split(',')]))
    for stage,(width,count) in enumerate([(13,1250),(9,850),(5,610),(3,500),(1.5,310)]):
        best = [x[1]["row"] for x in sorted(seen.values(),key=lambda a:-a[0])[:12]]
        for n in range(count):
            pick = best[rng.integers(len(best))]
            offset = rng.normal(size=6)*width
            offset[2] += width*.75
            candidate = np.rint(np.array(pick)+offset).astype(int)
            if np.max(np.abs(candidate-initial))<=35:
                assess(candidate)
    for score,detail,point,deform in sorted(seen.values(),key=lambda a:-a[0]):
        if not targets.overlaps(side,deform):
            continue
        a[ix] = (c,*detail['row'])
        print(name,"after",detail,flush=True)
        return detail
    return None


def audit():
    glb = Glb(base/"sight.glb")
    rest = {k:v.inverted() for k,v in glb.world().items()}
    for clip,ts,channels in glb.clips():
        k = clip['name']
        if k not in fit_names:
            continue
        view_path(glb,k,ts,channels,targets)
        take = body[k]
        s = take.hands[0]
        for i in range(take.beat-1,take.beat+5):
            w = glb.world({node:{p:v[i] for p,v in terms.items()} for node,terms in channels.items()})
            delta = {n:q@rest[n] for n,q in w.items()}
            pieces,anchors = skin.pose(w,delta)
            view = skin.screen(w,pieces,anchors,"critic",s)
            contact = view[s]
            print(i,"radius, mid, fixed, body gap, weapon gap",*[round(contact[t],1) for t in ["rad","midRad","guardRad","separation"]],round(view["otherGap"],1),flush=True)


if "audit" not in args:
    maps = depth_map()
    if 'entry' in args:
        from haste_entry import fit_entry
        for key in args:
            if key.startswith("lead="):
                take = body[fit_names[0]]
                sequence=getattr(take,take.hands[0])
                i=next(i for i,k in enumerate(sequence) if k[0]==take.beat-2)
                sequence[i]=(take.beat-2,*[int(v) for v in key[5:].split(',')])
        details = {k:fit_entry(k,maps,body[k],actor,targets,gear,events,len(sets[0]),'pair' in args) for k in fit_names}
    else:
        details = {k:fit(k,maps) for k in fit_names}
    (base/"sight-keys.json").write_text(json.dumps(details,indent=2))
    manifest = write(rig,actor,body,base/"sight.glb")
    (base/"sight.json").write_text(json.dumps(manifest))
audit()
