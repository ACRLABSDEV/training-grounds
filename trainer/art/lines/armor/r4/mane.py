import sys,json,subprocess
from pathlib import Path
import numpy as np
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here/"contacts"))
sys.dont_write_bytecode=True
from check import GLB, Surface, out, checked_poses

def motion(fps):
    doc=json.loads((out/"manifest.d/clips.json").read_bytes())["assets"]["warriorClips"]
    samples=checked_poses(doc["clips"], "all" if fps else "", fps)
    skeleton=out/"skeleton.json"
    result=subprocess.run(["node",str(here/"contacts"/"sample.mjs"),str(out/doc["path"]),str(skeleton)],input=json.dumps(samples).encode(),stdout=subprocess.PIPE,check=True)
    data=iter(result.stdout.splitlines())
    h=json.loads(next(data))
    def tr(t):return np.asarray(t).reshape(-1,4,4).transpose(0,2,1)
    bind=tr(h["bind"])
    names=h["names"]
    return samples,names,np.stack([tr(json.loads(t)) for t in data])@np.linalg.inv(bind),json.loads(skeleton.read_bytes())

if __name__=="__main__":
    samples,names,D,spec=motion(30)
    nodes={b["name"]:b for b in spec["bones"]}
    def idx(key):return names.index(key)
    def trajectory(key,site="head",frame="spine_04"):
        pt=np.array([*nodes[key][site],1.])
        return ((np.linalg.inv(D[:,idx(frame)])@D[:,idx(key)])@pt)[:,:3]
    def fmt(v):return ' '.join('%4d'%n for n in np.round(v*1000))
    pts=[trajectory(k,s) for k,s in [("braid_02","head"),("braid_03","head"),("braid_04","head"),("braid_04","tail")]]
    for i,n in enumerate(samples[:16]):print(n,' '.join(fmt(p[i])+' |' for p in pts))
    for k,p in enumerate(pts):
        print(k,'min',fmt(p.min(0)),'max',fmt(p.max(0)),'median',fmt(np.median(p,0)))
    for i in np.unique([f(pts[-1][:,k]) for f in [np.argmin,np.argmax] for k in range(3)]):print(samples[i],' '.join(fmt(p[i])+' |' for p in pts))
    np.savez(here/"mane.npz",D=D,names=names,poses=np.asarray(samples))

