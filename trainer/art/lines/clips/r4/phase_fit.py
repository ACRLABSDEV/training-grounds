from copy import copy
from math import acos, degrees, cos, sin
from probe import views
from pathlib import Path
import re
import json

import numpy as np
from mathutils import Vector as V
from probe import caps, center, project, scale, socket
from contact import get_mesh
from idle_sweep import idle_poses,head_bvh
from asset import out
from haste_geometry import Target
from asset import Glb
from functools import lru_cache

@lru_cache
def motion():
    geometry=Target()
    dummy=Glb(out/'target.glb')
    order=[(x*.02,y*.02,.4) for x in range(-80,81) for y in range(40,177)]
    depths=[]
    trees=[]
    faces=geometry.faces
    for i,vertex in idle_poses(dummy,geometry,6):
        tree=head_bvh(vertex,faces)
        trees.append(tree)
        hit=[tree.ray_cast(p,(0,0,1),2.7)[3] for p in order]
        depths.append(.4+np.array([x or 3.0 for x in hit],dtype='f').reshape(161,137))
    return np.stack(depths),trees


def fit_entry(name,maps,take,actor,targets,gear,events,profile_count,pair=False):
    text=(Path(__file__).resolve().parents[4]/"app/src/scene/animation.ts").read_text()
    pad=int(re.search(rf"\b{name}: (\d+),",text.split("const padEntryMs")[1]).group(1))
    u=1-.03*pad
    if not (name.startswith("attack") or name=="heroic_strike"):
        u+=.4
    env,trees=motion()
    c=take.beat
    s=take.hands[0]
    j=int(s=="r")
    arm=getattr(take,s)
    ix=next(i for i,k in enumerate(arm) if k[0]==c-1)
    ini=np.array(arm[ix][1:])
    end=np.array(arm[ix+1][1:])
    hand=[a+'_'+s for a in ('clavicle','upper_arm','forearm','hand','weapon')]
    grip=socket(s)
    cap=V(caps[s])
    reach=[actor.origins[b]-actor.origins[a] for a,b in zip(hand,hand[1:])]
    inv=[actor.bind[k].inverted() for k in hand]
    ready=actor.frame(take,0)[1]
    raw={}
    eye=[]
    for view in ['critic','stage']:
        dist,yaw,pitch,height,_,z,_,_=views[view]
        eye.append(V((-dist*sin(yaw)*cos(pitch),height+dist*sin(pitch),2.32-z-dist*cos(yaw)*cos(pitch))))
    samples=[-x/12 for x in range(1,12)]+[x/12 for x in range(1,12)]
    def clear(mats):
        val=.35
        for mat in mats:
            tip=mat@targets.tips[s]
            for cam in eye:
                ray=tip-cam
                dist=targets.tree.ray_cast(cam,ray)[3]
                if dist:val=min(val,dist-ray.length)
        return val
    def idle_gap(mats):
        gap=.3
        for mat in mats:
            tip=mat@targets.tips[s]
            for eyept in eye:
                ray=tip-eyept
                distance=ray.length
                for tree in trees:
                    d=tree.ray_cast(eyept,ray,distance+gap)[3]
                    if d:gap=min(gap,d-distance)
        return gap
    bases={}
    for i in [-3,-2,-1,0,1,2,u-1,-.6,-.4,-.2]+samples:
        raw[i]=actor.frame(take,c+i)[1]
        bases[i]=(actor.point[hand[0]].copy(),actor.deform["spine_04"]@actor.bind["spine_04"])
        if -1<i<1 and i!=0:
            i0,i1=(-1,0) if i<0 else (0,1)
            q=raw[i]["hips"]
            p=actor.point["hips"].copy()
            chain=["hips","spine_01","spine_02","spine_03","spine_04",hand[0]]
            for parent,k in zip(chain,chain[1:]):
                p+=(q@actor.bind[parent].inverted())@(actor.origins[k]-actor.origins[parent])
                if k!=hand[0]:
                    q=q@raw[i0][k].slerp(raw[i1][k],i-i0)
            bases[i]=(p,q)
    from subframe import samples as interpolate
    reference=Glb(Path(__file__).with_name('source-fit.glb'))
    clip,ts,channels=next(v for v in reference.clips() if v[0]['name']==name)
    world=interpolate(reference,clip,channels)
    subkeys=[z/32 for z in range(-64,33)]
    for z in subkeys+samples:
        w=world(c+z)
        bases[z]=(w[hand[0]].translation,w["spine_04"].to_quaternion())
    fids=[i for i,e in enumerate(events) if e['id']==name]
    n=sum(i<=profile_count for i in fids)
    layers=maps[[0]+fids]
    full=np.concatenate((layers,env))
    pts=get_mesh(gear,'mace' if j else 'axe')[0]
    pts=pts[pts[:,2]>(.49 if j else .29)]
    pts=pts[np.unique(np.rint(pts/.029),axis=0,return_index=True)[1]]
    clips={f-i*1.25:take.sample(f-i*1.25) for i in range(5) for f in (c-1,c)}
    probe=copy(take)
    probe.sample=lambda f:clips[f]
    def smooth(k,i):
        p=raw[i][k]
        return p.slerp(raw[i-1][k].slerp(raw[i+1][k],.5),.05 if i==0 else .29) if k in hand[1:4] else p
    def angles(a,b):
        return max(2*degrees(acos(min(1,abs(a[k].dot(b[k]))))) for k in hand)
    def matrix(rot,i):
        loc,q=bases[i]
        q=q@rot[hand[0]]
        loc=loc.copy()
        for z,k in enumerate(hand[1:]):
            loc+=(q@inv[z])@reach[z]
            q=q@rot[k]
        delta=(q@inv[-1]).to_matrix().to_4x4()
        delta.translation=loc-(q@inv[-1])@actor.origins[hand[-1]]
        return delta
    def point(m):
        return (project((m@grip)@cap)-center)*scale
    def depth(m,layers=layers):
        mat=np.array(m@grip)
        p=pts@mat[:3,:3].T+mat[:3,3]
        x=np.clip(np.rint(p[:,0]*50).astype(int)+80,0,160)
        y=np.clip(np.rint(p[:,1]*50).astype(int)-40,0,136)
        return np.max(p[:,2]-layers[:,x,y],axis=1)
    viewed={}
    def assess(candidate):
        key=tuple(int(x) for x in candidate)
        if key in viewed:
            return viewed[key]
        clips[c-1][1][j]=key[:6]
        raw[-1]=actor.frame(probe,c-1)[1]
        if pair:
            clips[c][1][j]=key[6:]
            raw[0]=actor.frame(probe,c)[1]
        a,b,d,e=[{k:smooth(k,i) for k in hand} for i in (-2,-1,0,1)]
        p={k:b[k].slerp(d[k],u) for k in hand}
        bm,pm,dm=matrix(b,-1),matrix(p,u-1),matrix(d,0)
        bridge = [matrix({k:b[k].slerp(d[k],1+z) for k in hand},z) for z in (-.6,-.4,-.2)]
        xy=point(bm)
        final=point(dm)
        radius=float(np.linalg.norm(xy))
        prev=depth(bm,full)
        first=prev[0]
        at=depth(dm,full)
        idle=at[len(layers):]
        drift=prev[len(layers):]
        touch=depth(pm)
        q=np.clip((touch+.025)/.065,0,1)
        peak=max(angles(a,b),angles(b,d),angles(d,e))
        opening=max(angles(ready,p),angles(ready,d))
        move=float(np.linalg.norm(xy-final))
        score=6*q[0]+3*q[1:n+1].sum()+.35*q[n+1:].sum()
        if n and name in ("attack_oh","attack_oh_3","hamstring","execute"):
            score+=max(-.65,min(.044,touch[1:n+1].min()))*63
        score-=max(0,.042-idle.min())*190
        score-=np.clip((.04-idle)*2,0,.18).sum()*7
        score-=np.clip((drift+.008)*3,0,.5).sum()*.24
        score-=max(0,drift.max()-.01)*33
        if pair:
            score-=max(0,np.linalg.norm(candidate[6:]-end)-4)*.18
            score-=max(0,67.5-np.linalg.norm(final))*3
            score-=max(0,-.06-depth(dm)[0])*30
            score-=max(0,peak-48)*3
        follow=np.stack([depth(m) for m in bridge])
        score+=np.clip((follow[:,0]+.03)/.075,0,1).sum()*2
        score+=np.clip((follow[:,1:n+1]+.03)/.075,0,1).mean(axis=0).sum()*.75
        score+=np.clip((touch[0]+.4)*2,0,1)
        score-=260*max(0,first+.015)
        score-=210*max(0,.025-depth(dm)[0])
        trace=[matrix({k:b[k].slerp(d[k],1+z) if z<0 else d[k].slerp(e[k],z) for k in hand},z) for z in samples]
        margin=clear([bm,pm,dm]+trace)
        score-=max(0,.023-margin)*165
        cover=idle_gap([bm,dm])
        score-=max(0,.025-cover)*220
        previous=[matrix({k:a[k].slerp(b[k],2+z) for k in hand},z) for z in (-1.75,-1.5,-1.25)]
        tween=idle_gap(previous+[tr for tr,z in zip(trace,samples) if (4*z)%1==0])
        score-=max(0,.038-tween)*218
        score-=max(0,68.0-np.linalg.norm(final))*6
        if name in ('attack_oh_3','attack_oh','attack_oh_2'):
            score-=np.maximum(0,.043-touch[1:n+1]).clip(0,.05).sum()*170
            if name=='attack_oh_3':
                score-=max(0,.031-touch[n])*240
            if name=='attack_oh':
                score-=max(0,.048-touch[3])*230
                score-=max(0,.04-touch[4])*200
        score-=max(0,.037-idle.min())*290
        if name=='attack_oh_2': score-=max(0,.035-touch[1:4].min())*120
        if s=='l':
            q=(dm@grip).to_3x3()@V((-.072,-.997,0))
            score+=min(1,abs((eye[0]-dm@targets.tips[s]).normalized().dot(q)))*3
        if pair: score+=min(1,depth(dm)[0]*15)
        score-=max(0,66-radius)*1.2
        score-=max(0,peak-46)*1.1
        score-=max(0,6-move)*.7
        if name=='attack_mh':
            score-=max(0,opening-62)*1.7
            score-=max(0,xy[0]-15)*1.35
        incoming=xy-point(matrix(a,-2))
        cosine=float(incoming@(final-xy))/max(1,move*np.linalg.norm(incoming))
        score-=max(0,.87-cosine)*9
        if viewed:
            score-=.010*np.linalg.norm(candidate-ini)+.085*np.linalg.norm(xy-xy0)
            score-=max(0,np.linalg.norm(xy-xy0)-13)*.6
            score-=max(0,np.linalg.norm(final-final0)-3)*.8
        data=dict(key=key,tipFreeMM=round(1000*margin),pad=pad,peak=round(peak,1),opening=round(opening,1),turnCos=round(float(cosine),2),pixel=np.rint(xy).astype(int).tolist(),radius=round(radius,1),prevCM=round(float(first)*100,1),atCM=np.rint(touch*100).astype(int).tolist())
        data.update(tween=round(tween*1000),idleMM=round(idle.min()*1000),prevMM=round(1000*drift.max()),cover=round(cover*1000))
        viewed[key]=(float(score),data,xy,final,bm,pm,dm,bridge)
        return viewed[key]
    if pair: ini=np.r_[ini,end]
    original,detail,xy0,final0,*_=assess(ini)
    print(name,'before',detail,flush=True)
    seed_path=Path(__file__).with_name("haste-entry1-keys.json")
    if seed_path.exists() and not pair:
        seed=json.loads(seed_path.read_text()).get(name)
        if seed: assess(np.array(seed["key"]))
    for t in ([] if pair else np.linspace(.1,.9,9)):
        for more in (0,10,20,30,40):
            row=np.rint(ini*(1-t)+end*t).astype(int)
            row[2]+=more
            assess(row)
    rng=np.random.default_rng(377+sum(map(ord,name)))
    if name=="attack_mh" and not pair:
        for i in range(1800):
            mid=rng.uniform(.2,.85)
            row=ini*(1-mid)+end*mid
            row[2]=rng.uniform(127,174)
            assess(np.rint(row+rng.normal(size=6)*[9,10,6,21,18,22]).astype(int))
    trials=[(15,1400),(10,1400),(6,1400),(4,1200),(3,880),(1.8,880),(1,440)] if pair else [(16,680),(10,720),(6,580),(3,420),(1.5,300)]
    for magnitude,count in trials:
        best=[x[1]['key'] for x in sorted(viewed.values(),key=lambda k:-k[0])[:12]]
        for _ in range(count):
            pick=best[rng.integers(len(best))]
            delta=rng.normal(size=6)*magnitude
            delta[2]+=.52*magnitude
            if pair: delta=np.r_[delta,rng.normal(size=6)*magnitude*.63]
            candidate=np.rint(np.array(pick)+delta).astype(int)
            if np.max(np.abs(candidate-ini))<=58:
                assess(candidate)
    def fine(key):
        clips[c-1][1][j]=key[:6]
        raw[-1]=actor.frame(probe,c-1)[1]
        if pair:
            clips[c][1][j]=key[6:]
            raw[0]=actor.frame(probe,c)[1]
        frames={i:{k:smooth(k,i) for k in hand} for i in (-2,-1,0,1)}
        def ray(z):
            p=min(int(np.floor(z)),0)
            return matrix({k:frames[p][k].slerp(frames[p+1][k],z-p) for k in hand},z)
        rays=[ray(z) for z in subkeys]
        return clear(rays), idle_gap(rays[::32]),idle_gap(rays[::8])
    for score,detail,xy,final,bm,pm,dm,bridge in sorted(viewed.values(),key=lambda k:-k[0]):
        if score<=original-38 or score < -95:
            break
        if detail['tipFreeMM']<12 or detail['turnCos']<.56 or np.linalg.norm(final)<66 or detail['idleMM']<14 or detail['cover']<16 or targets.overlaps(s,bm) or not targets.overlaps(s,dm):
            continue
        touch=targets.overlaps(s,pm)
        if not touch:
            continue
        if not any(targets.overlaps(s,v) for v in bridge):
            continue
        gap,best,worst=fine(detail['key'])
        if gap<.017 or best<.016 or detail['idleMM']<15 or np.linalg.norm(final)<66.3:
            continue
        detail["clear"]=round(1000*gap)
        detail["quarter"]=round(1000*worst)
        detail["restAtDue"]=touch
        arm[ix]=(c-1,*detail["key"][:6])
        if pair: arm[ix+1]=(c,*detail["key"][6:])
        print(name,'after',detail,flush=True)
        return detail
    print(name,'no clean gain',flush=True)
    return None
