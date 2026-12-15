from collections import Counter
from pathlib import Path
import json
import subprocess
import sys
import math
import hashlib
import os

sys.dont_write_bytecode=True
os.environ["MAGICK_THREAD_LIMIT"]="2"
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/"skeleton"))
from boards import Sheet,amber,jade,faint,white,mono
proof=here.parents[2]/"gauntlet/rounds/r5/armor"
folder=proof/(sys.argv[1] if len(sys.argv)>1 else "compact")
identity=json.loads((folder/"identity.json").read_bytes())
control=Path(identity["control"])
def drive(path):
    values=[]
    for line in (path/"drive.log").read_text().splitlines():
        if not line.startswith("{"):continue
        v=json.loads(line).get("value")
        if isinstance(v,dict):values.append(v)
    return values

measure=drive(folder)
assert next(v["digests"] for v in measure if "digests" in v)==identity["hashes"]
reference={v["name"]:v["stats"] for v in drive(control) if "stats" in v and "name" in v}
capture={v["name"]:v for v in measure if "name" in v}
assert len(capture)==5
evidence={}
for k,v in capture.items():
    prev=reference[k]
    assert v["drawCalls"]==prev["drawCalls"] and v["triangles"]==prev["triangles"]
    evidence[k]=dict(original=prev,runtime=v,savingMiB=round((prev["estimatedTextureBytes"]-v["estimatedTextureBytes"])/(1024**2),2))
    print(k,v["triangles"],evidence[k]["savingMiB"],flush=True)
projection=proof/"play5/projection"
stats=json.loads((projection/"visibility.json").read_bytes())
shared=json.loads((proof/identity["trial"]/"input.json").read_bytes())
assert all(stats["input"][k]==v for k,v in shared["hashes"].items())
labels=stats["labels"]
camera=stats["camera"]
preview=next(v for v in drive(control) if v.get("name")=="play2x_idle_combat_050")["scene"]["camera"]
assert abs(camera["height"]-preview["focus"][1])<1e-6
assert abs(camera["distance"]-preview["distance"])<1e-6
assert abs(camera["yaw"]+preview["heading"])<1e-6
assert abs(camera["pitch"]-preview["pitch"])<1e-6

def pixels(path,box):
    x,y,w,h=box
    return subprocess.check_output(["magick",str(path),"-crop",f"{w}x{h}+{x}+{y}","+repage","-depth","8","rgb:-"])

def distribution(d,indices):
    peaks=Counter()
    levels=Counter()
    for i in indices:
        a=d[i*3:i*3+3]
        peaks[max(a)]+=1
        levels.update(a)
    n=peaks.total()
    if not n:return None
    def pct(p):
        count=0
        for j in sorted(peaks):
            count+=peaks[j]
            if count>=p*n:return j
    return dict(pixels=n,mean=round(sum(i*t for i,t in levels.items())/levels.total(),3),
                rms=round(math.sqrt(sum(i*i*t for i,t in levels.items())/levels.total()),3),
                peak_p95=pct(.95),peak_p99=pct(.99),maximum=max(peaks),
                over_8_percent=round(100*sum(v for k,v in peaks.items() if k>8)/n,2))

def metrics(k,box):
    path=k+".png"
    a=pixels(control/path,box)
    b=pixels(folder/path,box)
    assert len(a)==len(b)==box[2]*box[3]*3
    return bytes(abs(i-j) for i,j in zip(a,b))

regions={}
for key in ["idle_combat_050","attack_mh_025"]:
    frame="play2x_"+key
    diff=metrics(frame,stats["crop"])
    ids=(projection/(key+".bin")).read_bytes()
    for kind,allowed in [("kit",["helm","left","right","cape","ranged","armor","gauntlet"]),
                         ("axe",["axe"]),("mace",["mace"]),("target",["target"])]:
        mask={labels.index(n) for n in allowed}
        regions[key+"_"+kind]=distribution(diff,[i for i,m in enumerate(ids) if m in mask])
    regions[key+"_crop"]=distribution(diff,range(len(ids)))
samples=[
    ("Play","play2x_idle_combat_050",(1490,944,512,348)),
    ("Swing","play2x_attack_mh_025",(1490,944,512,348)),
    ("Crown","warrior_close",(1680,400,512,348)),
    ("Shoulder","warrior_close",(756,828,512,348)),
    ("Mantle","warrior_back",(1576,790,512,348)),
    ("Mace","warrior_front",(637,1307,512,348)),
    ("Axe","warrior_front",(2516,1176,512,348)),
    ("Grip","warrior_front",(1031,1282,512,348))]
sheet=Sheet(1696,298+len(samples)*416,"03    /    RUNTIME MAPS     +     IDENTICAL VERTICES","Texture detail at native size",
            "Crops from 3456 × 2234 captures, one source pixel per pixel. Difference panels amplify absolute RGB errors eightfold.")
for i,label in enumerate(["Original masters","Smaller textures","Difference ×8"]):
    sheet.text(48+i*540,237,label,22,white,mono)
for i,(label,frame,box) in enumerate(samples):
    x,y,w,h=box
    diff=metrics(frame,box)
    out=distribution(diff,range(w*h))
    regions[label]=dict(box=box,**out)
    sheet.text(48,280+i*416,label,22,jade,mono)
    sheet.text(594,280+i*416,f'RGB mean absolute error  {out["mean"]:.3f}     /     P99 maximum channel error  {out["peak_p99"]}',19,faint,mono)
    for j,base in enumerate([control,folder]):
        sheet.image(base/(frame+".png"),48+540*j,294+i*416,"-crop",f"{w}x{h}+{x}+{y}","+repage")
    mag=bytes(min(255,c*8) for c in diff)
    path=folder/(label+"-delta.png")
    subprocess.run(["magick","-size",f"{w}x{h}","-depth","8","rgb:-",str(path)],input=mag,check=True)
    sheet.image(path,1128,294+i*416)
(folder/"comparison.json").write_text(json.dumps(dict(stats=evidence,regions=regions,inputs=identity),indent=2)+"\n")
print(json.dumps(regions),flush=True)
sheet.save(folder/"comparison.png")
