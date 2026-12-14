import sys,json
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
from mane import *
cache=np.load(here/"mane.npz")
names=list(cache["names"])
D=cache["D"]
poses=cache["poses"]
body=GLB(out/"warrior_body.glb")
body.bind(names)
sprays=[Surface(body,n) for n in ["Reef_Crest","Reef_Strands"]]
inv=np.linalg.inv(D[:,names.index("spine_04")])
pD=inv[:,None]@D
top=2350
w=30
cells=np.zeros((51,55))
for world in pD:
    matrices={body:{0:world[body.bones[0][0],:3].astype(np.float32)}}
    for s in sprays:
        s.update(world,matrices)
        x,y,z=s.xyz.T
        u=np.clip(np.round(25+x*1000/w).astype(int),0,50)
        v=np.clip(np.round((top-y*1000)/w).astype(int),0,54)
        np.maximum.at(cells,(u,v),-z*1000)
for j in range(5,32,2):
    print(top-w*j, " ".join(f"{cells[i-1:i+2,j-1:j+2].max():3.0f}" for i in range(7,45,3)))
np.save(here/"envelope.npy",cells)

