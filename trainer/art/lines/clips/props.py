import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from probe import *
from pose import Performer

def inspect(asset):
    rest={k:v.inverted() for k,v in asset.world().items()}
    for clip,ts,tr in asset.clips():
        name=clip['name']
        if name not in ('potion','dynamite'):continue
        c=body[name].beat
        print(name)
        prev=None
        report=[]
        for f in range(len(ts)):
            w=asset.world({k:{p:v[f] for p,v in a.items()} for k,a in tr.items()})
            D={k:w[k]@rest[k] for k in w}
            m=D["weapon_r"]@socket('r')
            lip=D['head']@V((0,2.124,.431))
            lip_error=1000*(m@V((0,0,-.185))-lip).length
            forward=m.to_3x3()@V((0,0,1))
            tilt=np.rad2deg(np.arcsin(forward.y))
            hand=m.translation
            elbow=w["forearm_r"].translation
            wrist=w["hand_r"].translation
            bend=np.rad2deg((wrist-elbow).angle(hand-wrist))
            vel=(hand-prev)*30 if prev else V()
            prev=hand.copy()
            turns={k:np.rad2deg(2*np.arccos(min(1,abs(v['rotation'][f].dot(v['rotation'][f-1]))))) for k,v in tr.items()} if f else {}
            step,key=max([(v,k) for k,v in turns.items()] or [(0,'')])
            report.append(dict(f=f,mouthErrorMM=lip_error,baseTiltDeg=tilt,hand=list(hand),velocity=list(vel),bend=bend,maxStep=step,bone=key))
            if 'detail' in sys.argv or step>45 or (6<=f<=15):
                print(f"{f:2}  {lip_error:5.1f}mm {tilt:4.0f}°  hand",*(f"{p:5.2f}" for p in hand),"v",*(f"{p:5.2f}" for p in vel),f" wrist {bend:3.0f}  joint {step:3.0f} {key}")
        (here/f'r4/{name}-motion.json').write_text(json.dumps(report,indent=2,default=float))
if __name__=='__main__':
    if 'published' in sys.argv:
        asset=Glb(out/'warrior_clips.glb')
    else:
        rig=Glb(out/'warrior_rig.glb')
        actor=actor_for(rig)
        dest=here/'r4/props.glb'
        write(rig,actor,{k:body[k] for k in ['potion','dynamite']},dest)
        peak=max((v,k) for k,v in actor.reach.items())
        if peak[0]>-.003: print('Leg limit', peak)
        asset=Glb(dest)
    inspect(asset)
