from pathlib import Path
import sys
workspace=Path(__file__).resolve().parent
exec((workspace/"checkfit.py").read_text().split("stats={}")[0])
from motion import GLB,Surface
body=GLB(out/"warrior_body.glb")
body.bind(names)
nodes={n:Surface(body,n) for n in obs if n.startswith("Reef_")}
for name,t in [("attack_oh",.533333333),("bloodthirst",.25),("dynamite",.233333333),("execute",.3)]:
    d=D[next(i for i,(n,u) in enumerate(poses) if n==name and abs(t-u)<1e-6)]
    plate.deform(d)
    skin={body:{0:d[body.bones[0][0],:3]}}
    print(name,t)
    for k,g in nodes.items():
        ob=obs[k]
        g.update(d,skin)
        ob.deform(d)
        print(k, len(g.xyz),len(ob.x),len(plate.tree().overlap(ob.tree())),len(plate.tree().overlap(g.tree())),np.round(ob.x.min(0)-g.xyz.min(0),4),np.round(ob.x.max(0)-g.xyz.max(0),4))

