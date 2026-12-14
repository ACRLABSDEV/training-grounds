from pathlib import Path
import json, hashlib, sys
sys.dont_write_bytecode=True
import numpy as np
here=Path(__file__).resolve().parent
out=here.parents[2]/"out"
bones={n["name"]:n for n in json.load(open(out/"skeleton.json"))["bones"]}
name=sys.argv[-1]
data=np.load(here/"poses"/(name+".npz"))
mats=data["D"]
names=list(data["bones"])
mats=np.linalg.inv(mats[:,names.index("spine_04"),None])@mats
poses=list(zip(data["names"],data["times"]))
kinds=["braid_0"+str(i) for i in range(1,5)]
for b in kinds:
    d=mats[:,names.index(b)]
    p=np.array([*bones[b]["tail"],1])
    l=d[:,:3]@p
    print(b,"tail",np.round(l.min(0)*1000).astype(int),np.round(l.max(0)*1000).astype(int))
    if b=="braid_04":
        xy=[d[:,:3]@np.array([*bones["braid_03"]["head"],1]),l]
        selected=sorted(set(list(range(16))+[i for r in [l.argmin(0),l.argmax(0)] for i in r]))
        for i in selected:
            c,t=poses[i]
            print(f"{c}@{t:.3f}".ljust(22),np.rint(xy[0][i]*1e3).astype(int),np.rint(xy[1][i]*1e3).astype(int))
