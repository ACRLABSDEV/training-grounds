import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
sys.dont_write_bytecode = True
from probe import *
args=sys.argv[sys.argv.index('--')+1:]
file=here/'r4/probe.glb' if 'probe' in args else out/'warrior_clips.glb'
asset=Glb(file)
rest={k:v.inverted() for k,v in asset.world().items()}
for clip,ts,tr in asset.clips():
    name=clip['name']
    if name not in args:continue
    active=clip['extras']['trailHands'][0]
    s='r' if active=='l' else 'l'
    c=round(clip['extras']['markers']['contact']*30)
    print(name,'passive elbow, wrist, grip, head / active wrist')
    for f in range(c,c+min(13,len(ts)-c)):
        w=asset.world({k:{p:v[f] for p,v in a.items()} for k,a in tr.items()})
        j='weapon_'+s
        m=w[j]@rest[j]@socket(s)
        pts=[w['forearm_'+s].translation,w['hand_'+s].translation,m.translation,m@V(caps[s]),w['hand_'+active].translation]
        print(f-c,' '.join(''.join(f'{int(round(v*100)):4}' for v in p)+'|' for p in pts))
