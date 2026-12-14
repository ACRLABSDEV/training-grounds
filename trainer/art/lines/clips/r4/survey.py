from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from contact import get_mesh
from asset import Glb, out, np

g=Glb(out/'target.glb')
print([(n['name'],n.get('translation','')) for n in g.nodes])
v,f=get_mesh(g,'Bellwether')
v=v*[-1,1,-1]+[0,0,2.32]
print("x.0", ' '.join(f"{i/10:4.1f}" for i in range(16)))
for j in range(33,0,-1):
 row=[]
 r=v[abs(v[:,1]-j/10)<.055]
 for i in range(16):
  p=r[abs(r[:,0]-i/10)<.055]
  row.append(f"{p[:,2].min():4.2f}" if len(p) else "    ")
 print(f"{j/10:3.1f}", ' '.join(row))
g=Glb(out/'weapons.glb')
for item in ['mace','axe','ranged']:
 print(item)
 v,f=get_mesh(g,item)
 for h in range(44,-12,-1):
  p=v[abs(v[:,2]-h/50)<.01]
  if len(p):
   print(f"{h/50:.2f}",len(p),' '.join(f"{n:+.3f}" for n in np.r_[p[:,:2].min(0),p[:,:2].max(0)]))
