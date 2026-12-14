from pathlib import Path
import json,sys,re,hashlib
home=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path[:0]=[str(home),str(home.parent)]
from asset import Glb,out,V,np
from probe import body,views,actor_for,caps,Targets,socket,project,scale,center
from math import sin,cos,degrees,acos
from copy import copy
from idle_sweep import head_bvh,idle_poses
from haste_geometry import Target
from subframe import samples
from contact import get_mesh
from silhouette import separation,outline

args=sys.argv[sys.argv.index('--')+1:]
t=Targets()
a=Glb(home/'fair.glb')
actor=actor_for(a)
gear=Glb(out/'weapons.glb')
dummy=Glb(out/'target.glb')
scene=Target()
views2=['critic','stage']
cameras=[]
for v in views2:
    d,y,p,h,_,z,_,_=views[v]
    cameras.append(V((-d*sin(y)*cos(p),h+d*sin(p),2.32-z-d*cos(y)*cos(p))))
stationary=list(idle_poses(dummy,scene,9))
eyes=[head_bvh(b,scene.faces) for _,b in stationary]
rotated=[]
for key in ['profile','fast']:
    rotated.append(json.load(open(home/f'haste-{key}-targets.json'))['contacts'])
allposes=[None]+rotated[0]+rotated[1]
path=home/'fair-depth.npz'
entry=(home.parents[3]/'app/src/scene/animation.ts').read_text().split("const padEntryMs")[1]
sig=hashlib.sha1(json.dumps(allposes).encode()+hashlib.sha1(dummy.bin).digest()).hexdigest()
if path.exists() and np.load(path)['sig']==sig:
    maps=np.load(path)['data']
else:
    grid=[(x/80,y/80,.5) for x in range(-114,115) for y in range(100,254)]
    def depth(tree):
        return .5+np.array([tree.ray_cast(p,(0,0,1),3)[3] or 3.5 for p in grid],dtype=np.float32).reshape((229,154))
    maps=[depth(t.tree)]
    for k,entry in enumerate(allposes[1:]):
        points=scene.deform(entry['matrices'])*[-1,1,-1]+[0,0,2.32]
        maps.append(depth(head_bvh(points,scene.faces)))
    maps.extend(depth(tree) for tree in eyes)
    maps=np.stack(maps)
    np.savez_compressed(path,data=maps,sig=sig)
screen=json.load(open(home/'lift-screens.json'))['clips']
def search(name,rel,count):
    take=body[name]
    s=take.hands[0]
    j=int(s=='r')
    c=take.beat
    offset=int(re.search(rf"\b{name}: (\d+),",entry).group(1))
    moment=(-offset*.03 if (name.startswith('attack') or name=='heroic_strike') else -offset*.03+.4)
    clip,ts,tracks=next(r for r in a.clips() if r[0]['name']==name)
    posed=samples(a,clip,tracks)
    baked=copy(take)
    target=c+rel
    data={target-i*1.25:take.sample(target-i*1.25) for i in range(5)}
    baked.sample=lambda f:data[f]
    start=np.array(data[target][1][j],dtype=float)
    chain=[q+'_'+s for q in ['clavicle','upper_arm','forearm','hand','weapon']]
    lines={i:actor.frame(take,c+i)[1] for i in range(-5,5)}
    offsets=[actor.origins[y]-actor.origins[x] for x,y in zip(chain,chain[1:])]
    bind=[actor.bind[k].inverted() for k in chain]
    mount=socket(s)
    cap=V(caps[s])
    v,f=get_mesh(gear,'mace' if j else 'axe')
    v=v[v[:,2]>(.496 if j else .298)]
    v=v[np.unique(np.rint(v/.023),axis=0,return_index=True)[1]]
    rim=v[np.unique(np.rint(v/.049),axis=0,return_index=True)[1]]
    spans=[round(f/8,4) for f in range(-16,9)]
    roots={}
    for x in spans+[moment]:
        w=posed(c+x)
        roots[x]=(w[chain[0]].translation,w['spine_04'].to_quaternion())
    def delta(r,x):
        xyz,q=roots[x]
        xyz=xyz.copy()
        q=q@r[0]
        for k,m in enumerate(r[1:]):
            xyz+=(q@bind[k])@offsets[k]
            q=q@m
        rot=q@bind[-1]
        mat=rot.to_matrix().to_4x4()
        mat.translation=xyz-rot@actor.origins[chain[-1]]
        return mat
    def clearance(mats,trees):
        safety=.32
        for m in mats:
            tip=m@t.tips[s]
            for cam in cameras:
                ray=tip-cam
                d=ray.length
                for tree in trees:
                    first=tree.ray_cast(cam,ray,d+safety)[3]
                    if first:safety=min(safety,first-d)
        return safety
    chosen=[i for i,e in enumerate(allposes) if i and e['id']==name]
    n=sum(k<=len(rotated[0]) for k in chosen)
    moving=maps[[0]+chosen]
    allidle=maps[-len(stationary):]
    def overlap(m,grids):
        transform=np.array(m@mount)
        pts=v@transform[:3,:3].T+transform[:3,3]
        x,y=np.rint(80*pts[:,:2]).astype(int).T
        x=np.clip(x+114,0,228)
        y=np.clip(y-100,0,153)
        return np.max(pts[:,2]-grids[:,x,y],axis=1)
    def joint(f,k):
        q=lines[f][k]
        if k in chain[1:4]:
            q=q.slerp(lines[f-1][k].slerp(lines[f+1][k],.5),.05 if f==0 else .29)
        return q
    def angle(x):
        return degrees(2*acos(min(1,abs(x))))
    hulls=[np.array(screen[name]['frames'][str(c-1)][key]['hull']) for key in views2]
    def gap(m):
        tran=np.array(m@mount)
        pts=rim@tran[:3,:3].T+tran[:3,3]
        return [separation(outline(project(pts,vw)*scale),h*scale) for vw,h in zip(views2,hulls)]
    known={}
    def sample(seq):
        key=tuple(int(z) for z in seq)
        if key in known:return
        data[target][1][j]=key
        lines[rel]=actor.frame(baked,target)[1]
        track={f:[joint(f,k) for k in chain] for f in range(-3,4)}
        def pose(x):
            f=int(np.floor(x))
            return delta(track[f] if f==x else [p.slerp(q,x-f) for p,q in zip(track[f],track[f+1])],x)
        frames={x:pose(x) for x in spans}
        p0=frames[0]
        p1=frames[-1]
        peak=max(angle(q.dot(p)) for f in range(-3,3) for p,q in zip(track[f],track[f+1]))
        if peak>57:return
        top=(project((p1@mount)@cap)-center)*scale
        strike=(project((p0@mount)@cap)-center)*scale
        at=overlap(p0,allidle)
        before=overlap(p1,moving[:1])[0]
        hits=overlap(pose(moment),moving)
        margin=clearance(frames.values(),[t.tree])
        touch=clearance([frames[z] for z in spans if (z*4)%1==0],eyes)
        room=gap(p1)
        distance=np.linalg.norm(seq-start)
        score=0
        score-=max(0,.022-margin)*480
        score-=max(0,.018-touch)*500
        score-=max(0,.024-at.min())*300
        score-=max(0,before+.004)*600
        score-=max(0,peak-48)*1.7+max(0,peak-53)*5
        score-=max(0,2.5-room[0])*6+max(0,1.15-room[1])*5
        score-=max(0,66.5-np.linalg.norm(strike))*5+max(0,64-np.linalg.norm(top))*.8
        score-=distance*.034
        score-=max(0,.012-hits[0])*180
        score-=np.clip((.026-hits[1:1+n])*175,0,21).sum()
        score-=np.clip((.025-hits[1+n:])*45,0,5).sum()
        score-=max(0,np.linalg.norm(strike-top)-50)*1.2
        score+=.5*np.clip(touch/.03,-3,3)+.1*np.clip(margin/.04,-3,3)
        if name=='attack_oh':
            score-=max(0,-hits[2])*.3
        record=dict(v=key,score=float(round(score,3)),angle=round(peak,1),gap=[round(z,2) for z in room],dist=round(distance,1),pre=round(1000*before),idle=round(1000*at.min()),rim=round(1000*margin),seen=round(1000*touch),deadline=[round(q*1000) for q in hits[:n+1]],stress=sum(int(q>0) for q in hits[n+1:]),rad=round(float(np.linalg.norm(top)),2))
        known[key]=record
    sample(start)
    print(name,rel,'baseline',list(known.values())[0],flush=True)
    rng=np.random.default_rng(42+sum(map(ord,name)))
    for step in range(count):
        centres=sorted(known,key=lambda k:-known[k]['score'])[:12]
        width=max(.09,1-step/(count+1))
        for _ in range(100):
            take_key=start if rng.random()<.12 else centres[rng.integers(len(centres))]
            nudge=rng.normal(0,width,6)*[11,12,16,8,7,11]
            if rng.random()<.15:nudge*=.25
            sample(np.rint(take_key+nudge))
        best=sorted(known.values(),key=lambda k:-k['score'])[:20]
        (home/f'fair-{name}.json').write_text(json.dumps(best,indent=1))
        if step%4==0 or step==count-1:print(name,step,best[0],flush=True)
for arg in args:
    if ':' in arg:
        k,y,z=arg.split(':')
        search(k,int(y),int(z))

