import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from asset import *
from math import degrees, acos
from score import body
args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
g=Glb(here/'r4/probe.glb' if 'probe' in args else out/'warrior_clips.glb')
for clip,ts,tracks in g.clips():
 name=clip["name"]
 if args and name not in args:continue
 c=body[name].beat
 if not body[name].hands:continue
 print(name)
 for k in ("upper_arm","forearm","hand"):
  bone=k+'_'+body[name].hands[0]
  a=tracks[bone]['rotation']
  print(bone,np.rad2deg(2*np.arccos(np.clip(np.abs((a*a[0]).sum(axis=1)),0,1))).round().astype(int)[c-4:c+5])
