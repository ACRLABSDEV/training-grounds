import json,sys,subprocess,math,statistics,runpy,collections
from pathlib import Path
from array import array
here=Path(__file__).resolve().parent
root=here.parents[3]
name=sys.argv[1]
source=root/".eyes/results"/name
projection=here/"projection"/name
metrics=here/"runs"/name/"metrics"
critic=root/"gauntlet/rounds/r3/verdicts/warrior/work"
def fetch(p):return json.loads(p.read_bytes())
sys.dont_write_bytecode=True
ns=runpy.run_path(str(critic/"measure.py"),run_name="contour")
def mean(a):return round(statistics.mean(a),2)
def lab_mean(group):return [mean(list(p)) for p in zip(*group)][:3]
result={}
for pose,key in [("idle_combat_050","idle"),("attack_mh_025","mh")]:
    image=source/("play2x_"+pose+".png")
    table=fetch(projection/(pose+"-labels.json"))
    x,y,w,h=[table[k] for k in ["cx","cy","w","h"]]
    ids=(projection/(pose+"-ids.bin")).read_bytes()
    parts=array("H",(projection/(pose+"-parts.bin")).read_bytes())
    labels=table["labels"]
    px=ns["pixels"](ns["load"](str(image),x,y,w,h))
    spec=fetch(metrics/"measure_sil.json")[2 if key=="idle" else 3]
    sx,sy,sw,sh=spec["fig"]
    mask=ns["load"](str(metrics/("sil_ours_"+key+".png")),0,0,sw,sh)
    def inside(n):return sx<=n%w+x<sx+sw and sy<=n//w+y<sy+sh
    def white(n):return mask[3*(n%w+x-sx+sw*(n//w+y-sy))]>0
    def neighbors(n):return [n-1,n+1,n-w,n+w]
    def summary(selected):
        region=sorted(k for k in selected if inside(k))
        if not region:return None
        boundary=[(i,j) for i in region for j in neighbors(i) if j not in selected and inside(j)]
        def stats(group):
            if not group:return None
            differences=[math.dist(px[i][:3],px[j][:3]) for i,j in group]
            return dict(count=len(group),mean_delta_E=mean(differences),mask_changes=sum(white(i)!=white(j) for i,j in group))
        split=collections.defaultdict(list)
        for i in region:
            mat=table["parts"][parts[i]]
            split[mat].append(i)
        materials={s:dict(pixels=len(g),Lab=lab_mean([px[i] for i in g]),black=sum(not white(i) for i in g)) for s,g in split.items()}
        return dict(projected=len(selected),in_mask_window=len(region),threshold_white=sum(white(i) for i in region),Lab=lab_mean([px[i] for i in region]),materials=materials,boundary=stats(boundary),target_contacts=stats([(i,j) for i,j in boundary if labels[ids[j]]=="target"]),scene_contacts=stats([(i,j) for i,j in boundary if labels[ids[j]]=="background"]))
    results={}
    for label,options in {"head":["head","helm"],"shoulder_l":["left"],"shoulder_r":["right"],"mace":["mace"],"axe":["axe"],"ranged":["ranged"],"fur":["cape"],"torso":["armor"]}.items():
        subset={i for i,k in enumerate(ids) if labels[k] in options}
        if label=="head":subset={i for i in subset if i//w+y<1082}
        r=summary(subset)
        results[label]=r
        if r is None: continue
        edge=r["boundary"]
        print(key,label,r["in_mask_window"],r["Lab"],"mask borders",edge["mask_changes"],"/",edge["count"],"mean edge",edge["mean_delta_E"])
    result[pose]=results
(metrics/"outlines.json").write_text(json.dumps(result,indent=2)+"\n")

