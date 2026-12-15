import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from asset import Glb, V, out, spec, np, here, proof, write, Matrix
from pose import Performer
from contact import Targets
from score import body
from math import sin,cos,tan,radians
import json

views = {
  "critic": (18,0,.5,1.2,60,.9,1728,1117),
  "stage": (12.65*spec["height"],.415,.3855,.664*spec["height"],54,2.32,1728,1117),
  "play": (8.12*spec["height"],0,.81,.815*spec["height"],73,2.32,1728,1117),
  "side": (6,1.57,.1,1.2,45,1.1,864,558),
  "left": (6,-1.57,.1,1.2,45,1.1,864,558),
}
scale = np.array([160/267,170/283])
center = np.array((864,600))
caps={"r":(0,0,.666),"l":(.244,-.018,.555)}
def project(p,view="critic"):
    dist,yaw,pitch,ht,fov,z0,w,h=views[view]
    x,y,z=np.moveaxis(np.asarray(p), -1,0)
    y=y-ht
    z=2.32-z-z0
    dx=-x*cos(yaw)-z*sin(yaw)
    dz=-x*sin(yaw)+z*cos(yaw)
    f=(h*.5/tan(radians(fov*.5)))/(dist-y*sin(pitch)-dz*cos(pitch))
    return np.stack((w*.5+f*dx,h*.5-f*(y*cos(pitch)-dz*sin(pitch))),axis=-1)

def socket(s):
    slot=spec['sockets']['hand_'+s] if s!='back' else spec['sockets']['back']
    forward, up = V(slot["forward"]), V(slot["up"])
    frame = Matrix((up.cross(forward), up, forward)).transposed().to_4x4()
    frame.translation = V(slot["position"])
    return frame

def view_path(asset,name,times,tracks,target,verbose=False):
    rest=asset.world()
    take=body[name]
    active=take.hands[0] if take.hands else 'r'
    passive='l' if active=='r' else 'r'
    c=take.beat
    wind=take.trail[0]
    last=take.trail[1]
    allrows=[]
    def get(f):
        return asset.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()})
    for f in range(len(times)):
        world=get(f)
        delta={k: v @ rest[k].inverted() for k,v in world.items()}
        hip=world['hips'].translation
        h=project(hip)
        crown=project(delta['head']@V(spec['sockets']['head_top']['position']))
        row=dict(hip=h.tolist(),crown=crown.tolist())
        for s in 'lr':
            attach=delta['weapon_'+s]@socket(s)
            pos=attach@V(caps[s])
            tip=delta['weapon_'+s]@target.tips[s]
            head=project(pos)
            wrist=world['hand_'+s].translation
            palm=attach.translation
            elbow=world['forearm_'+s].translation
            import math
            bend=math.degrees((wrist-elbow).angle(palm-wrist))
            row[s]=dict(pos=list(pos),head=head.tolist(),tip=project(tip).tolist(),rad=np.linalg.norm((head-h)*scale),fixed=np.linalg.norm((head-center)*scale),bend=bend)
            if s==active and c-2<=f<=c+2:
                row['touch']=target.overlaps(s,delta['weapon_'+s])
        allrows.append(row)
    r=allrows
    def coord(s,part):
        return (np.array([k[s][part] for k in r])-center)*scale
    a,t,b=coord(active,'head'),coord(active,'tip'),coord(passive,'head')
    def length(path):
        return np.linalg.norm(np.diff(path,axis=0),axis=1).sum()
    angles={k: np.rad2deg(2*np.arccos(np.clip(np.abs((v['rotation'][1:]*v['rotation'][:-1]).sum(axis=1)),0,1))) for k,v in tracks.items()}
    worst=max((round(float(x.max()),1),k,int(x.argmax()+1)) for k,x in angles.items())
    print(f"{name:17} {c:2} {' '.join(f'{k[active]["rad"]:2.0f}' for k in r[c:c+5])} fixed {min(k[active]['fixed'] for k in r[c:c+5]):.1f}  span {np.linalg.norm(t[last]-t[wind]):5.1f} arc {length(t[wind:last+1]):5.1f}  hands {length(a[c:c+5]):4.1f}/{length(b[c:c+5]):4.1f}  peak {max(np.linalg.norm(b[c:c+5],axis=1)):4.1f}  {worst} hit {[k.get('touch') for k in r if 'touch' in k]}",flush=True)
    if verbose:
        print('  f |  3D centre (cm)   |   head    |   tip     | passive | hip ∆ |bend |   fastest joint')
        for f,k in enumerate(r):
            pos=np.array(k[active]['pos'])*100
            speed,bone=max((v[f-1],key) for key,v in angles.items()) if f else (0,'')
            print(f"{f:3}{'*' if c==f else ' '}| {pos[0]:4.0f} {pos[1]:4.0f} {pos[2]:4.0f}   | {a[f,0]:4.0f} {a[f,1]:4.0f} | {t[f,0]:4.0f} {t[f,1]:4.0f} |{b[f,0]:4.0f} {b[f,1]:4.0f}|{k[active]['rad']:5.1f}  |{k[active]['bend']:4.0f} | {speed:4.0f} {bone}")
    return allrows

def actor_for(rig):
    world=rig.world()
    return Performer(spec, {b["name"]: world[b["name"]].to_quaternion() for b in spec["bones"]})

if __name__=='__main__':
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    names=[a for a in args if a in body] or [k for k, v in body.items() if v.hands and k not in ['whirlwind','rend','overpower']]
    if 'published' in args:
        asset=Glb(out/'warrior_clips.glb')
    else:
        rig=Glb(out/'warrior_rig.glb')
        actor=actor_for(rig)
        dest=proof/'probe.glb'
        write(rig,actor,{k:body[k] for k in names},dest)
        asset=Glb(dest)
        for name in names:
            peak=max((round(v*1000,3),k) for k,v in actor.reach.items() if k[0]==name)
            if peak[0]>-3: print('Leg limit (mm)',peak,flush=True)
    target=Targets()
    data={}
    for clip,ts,tracks in asset.clips():
        name=clip['name']
        if name in names:
            data[name]=view_path(asset,name,ts,tracks,target,'detail' in args)
    (proof/'probe.json').write_text(json.dumps(data,indent=2))
