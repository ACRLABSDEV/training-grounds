from pathlib import Path
from ast import literal_eval
import sys,re
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from survey import *
from pose import Performer
from score import Take
here=Path(__file__).resolve().parent
rig=Glb(out/'warrior_rig.glb')
w=rig.world()
actor=Performer(spec, {b['name']: w[b['name']].to_quaternion() for b in spec['bones']})
target=Targets()
filename='candidates.txt'
if '--' in sys.argv:
    filename=sys.argv[-1]
for line in (here/filename).read_text().splitlines():
    if not re.match(r'^[0-9]+ [lr] ',line):continue
    keys=line.split()
    a,b=map(literal_eval,re.findall(r'\(.+?\)',line)[:2])
    hand=keys[1]
    sid='_'+hand
    t=Take('test',14,6,[(6,*a)],[(6,*b)] if hand=='r' else [],[(6,*b)] if hand=='l' else [],[],hands=hand,heels=[(6,0,20)],grip=[(6,.04,.04)])
    actor.frame(t,6)
    bone='weapon'+sid
    mat=actor.deform[bone].to_matrix().to_4x4()
    mat.translation=actor.point[bone]-actor.deform[bone]@actor.origins[bone]
    hits=target.overlaps(hand,mat)
    d=V((0,0,.66)) if sid=='_r' else V((-.103,-.05,.58))
    pt=actor.point[bone]+actor.deform[bone]@Q((1,0,0),-.2837941)@d
    rad=float(np.linalg.norm(screen(pt)-center())*scale)
    hip=float(np.linalg.norm(screen(pt)-screen(actor.point['hips']))*scale)
    print(*keys[:4],a,b,hits,round(rad,3),round(hip,3),round(max(actor.reach.values()),4), tuple(round(x,3) for x in pt),sep=' ')
    actor.reach.clear()
