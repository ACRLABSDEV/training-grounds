import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from probe import *
import io,contextlib,importlib
import cuts,score,pose
target=Targets()
while True:
    try:
        args=input('Probe> ').split()
    except EOFError:
        break
    if args==['quit']:break
    import traceback
    try:
        if 'gear' in args:
            target=Targets()
        importlib.reload(cuts)
        importlib.reload(score)
        importlib.reload(pose)
        body.clear()
        body.update(score.body)
        names=[a for a in args if a in body] or [k for k, v in body.items() if v.hands and k not in ['whirlwind','rend','overpower']]
        rig=Glb(out/'warrior_rig.glb')
        actor=pose.Performer(spec,{b['name']:rig.world()[b['name']].to_quaternion() for b in spec['bones']})
        dest=here/'r4/probe.glb'
        write(rig,actor,{k:body[k] for k in names},dest)
        asset=Glb(dest)
        for name in names:
            peak=max((round(v*1000,3),k) for k,v in actor.reach.items() if k[0]==name)
            if peak[0]>-3:print('Leg limit (mm)',peak,flush=True)
        data={}
        for clip,ts,tracks in asset.clips():
            name=clip['name']
            log=io.StringIO()
            with contextlib.redirect_stdout(log):data[name]=view_path(asset,name,ts,tracks,target,True)
            lines=log.getvalue().splitlines()
            (here/'r4'/(name+'.log')).write_text(log.getvalue())
            print(lines[0],flush=True)
            if 'rim' in args:
                from subframe import samples
                interp=samples(asset,clip,tracks)
                tag=body[name].hands[0]
                bone='weapon_'+tag
                inv=asset.world()[bone].inverted()
                def depths(view):
                    dist,yaw,pitch,h,_,z,_,_=views[view]
                    eye=V((-dist*sin(yaw)*cos(pitch),h+dist*sin(pitch),2.32-z-dist*cos(yaw)*cos(pitch)))
                    depths=[]
                    for i in range(-4,5):
                        pt=interp(body[name].beat+i/4)[bone]@inv@target.tips[tag]
                        ray=pt-eye
                        d=target.tree.ray_cast(eye,ray)[3]
                        depths.append(min(500,round(1000*(d-ray.length))) if d else 999)
                    return depths
                print('clearance mm',depths('critic'),depths('stage'),flush=True)
            if 'detail' in args: print('\n'.join(lines[2:]),flush=True)
            if 'path' in args: print('\n'.join(lines[body[name].beat-2:body[name].beat+8]),flush=True)
        (here/'r4/probe.json').write_text(json.dumps(data,indent=2))
    except Exception:
        traceback.print_exc()
