from pathlib import Path
import numpy as np
import sys,json,time,hashlib
from collections import Counter
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
out=here.parents[3]/"out"
sys.path[:0]=[str(here.parent/"contacts/hem")]
from motion import motion,GLB,Surface
from check import poses as critic
from screen import mask
start=time.monotonic()
a=sys.argv[sys.argv.index("--")+1:]
name=a[0]
fps=int(a[1])
rev=a[2]
base=here.parent/"studio"/("pass"+rev)
dest=here/name
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
clip=digest(out/"warrior_clips.glb")
cache=here/(clip[:8]+f"-{fps}.npz")
if "p11" in a:
    clip="2821566f18182e8312502931f4f5f3f4ae9c804ad2e786ae7376ae83d0b24700"
    cache=here.parent/"poses"/(clip[:8]+f"-{fps}.npz")
    assert cache.exists()
if not cache.exists():
    samples,names,D,W=motion(fps,out)
    assert digest(out/"warrior_clips.glb")==clip
    np.savez_compressed(cache,names=[p[0] for p in samples],times=[p[1] for p in samples],bones=names,D=D)
else:
    source=np.load(cache)
    names=source["bones"].tolist()
    D=source["D"]
    samples=list(zip(source["names"].tolist(),source["times"].tolist()))
assert samples[:len(critic)]==critic
spec=json.loads((out/"skeleton.json").read_bytes())
gear=GLB(base/"warrior_armor.glb")
hero=GLB(out/"warrior_body.glb")
props=GLB(base/"weapons.glb")
source=gear if name=="baseline" else GLB(dest/"shoulder.glb")
for model in (gear,hero,props,source):model.bind(names)
P=Surface(source,"armor_shoulder")
seen={n:Surface(gear,n) for n in ("armor_head","armor_back","armor_wrist")}
seen.update({n:Surface(hero,n) for n in ("Reef_head","Reef_Ivory","Reef_upperArms","Reef_forearms","Reef_Crest","Reef_Strands")})
socket=Surface(props,"ranged",len(names))
socket.xyz[:]=socket.source*[-1,1,-1]+np.array(spec["sockets"]["back"]["position"])
socket.bvh=None
socket.low=socket.xyz.min(0)
socket.high=socket.xyz.max(0)
seen["ranged"]=socket
dye=np.rint(65535*(np.array([[34,55,53],[21,57,51]])/255)**2.2)
trims=[]
for p in source.doc["meshes"][source.meshes["armor_shoulder"]["mesh"]]["primitives"]:
    f=source.read(p["indices"]).reshape(-1,3)
    col=source.read(p["attributes"]["COLOR_0"])[:,:3]*65535.
    trims.append(np.logical_or.reduce([(np.abs(col[f]-color)<1.1).all(axis=(1,2)) for color in dye]))
trim=np.concatenate(trims)
assert trim.sum()>500
plate=P.materials!="Foundry_leather"
parts=np.where(plate,"metal",np.where(trim,"sleeve","leather"))
deltas=np.linalg.inv(D[:,names.index("spine_04"),None])@D
results={}
views={}
if "holds" in a:samples=samples[:len(critic)]
for i,((pose,t),d) in enumerate(zip(samples,deltas)):
    mats={model:{0:d[model.bones[0][0],:3]} for model in (gear,source,hero)}
    P.update(d,mats)
    tag=pose+"@"+format(t,".5f").rstrip("0").rstrip(".")
    row={}
    for k,B in seen.items():
        if k!="ranged":B.update(d,mats)
        if i==0 and k=="Reef_head":
            P.update(D[i],{source:{0:D[i][source.bones[0][0],:3]}})
            B.update(D[i],{hero:{0:D[i][hero.bones[0][0],:3]}})
            active={"armor_shoulder":P,k:B}
            for wide in [True,False]:
                a1=mask("ear_l",active,"frontr",wide)[0]
                a2=mask("armor_shoulder",active,"frontr",wide)[0]
                pixels=(a1>0)&(a2>0)
                views["wide" if wide else "close"]={"ear_pixels":int((a1>0).sum()),"common":int(pixels.sum()),"shoulder_in_front":int(((a2>a1)&pixels).sum())}
            P.update(d,mats)
            B.update(d,mats)
        if (P.low>B.high).any() or (B.low>P.high).any():continue
        hits=P.tree().overlap(B.tree())
        if not hits:continue
        fa,fb=np.array(hits).T
        for side in ("metal","leather","sleeve"):
            if k in ("Reef_upperArms","Reef_forearms") and side!="metal":continue
            subset=fa[parts[fa]==side]
            if not len(subset):continue
            idx=np.unique(P.faces[subset])
            p=P.source[idx]*1000
            q=B.source[B.faces[fb[parts[fa]==side]]].mean(axis=1)
            if k=="Reef_head" and np.any((np.abs(q[:,0])>.165)&(q[:,1]>2.16)):
                row["ear/"+side]=int(((np.abs(q[:,0])>.165)&(q[:,1]>2.16)).sum())
            key=k
            if k=="armor_head" and np.any(q[:,1]<2.10):
                if np.any(q[:,1]>=2.10):row["armor_head/"+side]=int((q[:,1]>=2.10).sum())
                key="braid_cover"
            row[key+"/"+side]=len(subset)
    results[tag]=row
    if i<16 or i%300==299:print(i+1,tag,row,round(time.monotonic()-start,2),flush=True)
def count(rows):
    tally=Counter()
    for v in rows:tally.update(v.keys())
    return dict(tally)
values=dict(samples=len(results),rate=fps,digest=dict(shoulder=source.sha,reference=gear.sha,props=props.sha,body=hero.sha,clips=clip,rig=digest(out/"skeleton.json")),triangles=dict(Counter(parts.tolist())),projected=views,held=count(list(results.values())[:len(critic)]),total=count(results.values()),hits={k:v for k,v in results.items() if v})
file=dest/f"audit-{fps}-{clip[:8]}-pass{rev}{'-holds' if 'holds' in a else ''}.json"
file.write_text(json.dumps(values,indent=1)+"\n")
if "strict" in a:
    assert views["close"]["shoulder_in_front"]==0,views
    assert not any(k.endswith("/metal") for k in values["held"]),values["held"]
    assert not any(k.startswith(("ranged/","armor_back/")) for k in values["total"]),values["total"]
print(name,file.name,"elapsed",round(time.monotonic()-start,2),{k:v for k,v in values.items() if k not in ("hits","digest")},flush=True)
