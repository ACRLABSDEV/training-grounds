from pathlib import Path
import argparse
import json
import math
import sys

sys.dont_write_bytecode=True
from r4 import measure as bar

proof=Path(__file__).resolve().parents[3]/"gauntlet/rounds/r5/armor"
parser=argparse.ArgumentParser()
parser.add_argument("name")
parser.add_argument("--height",type=float,default=170)
parser.add_argument("--shift",nargs=2,type=int,default=(0,0))
parser.add_argument("--target-shift",nargs=2,type=int,default=(0,0))
opts=parser.parse_args()
assert opts.name.replace("-","").isalnum()
source=proof/opts.name
out=source/"metrics"
out.mkdir(exist_ok=True)
inputs=bar.read(source/"input.json")
observed=None
if "sharedShots" in inputs:
    observed={name:bar.sha(Path(inputs["dist"])/"assets"/name) for name in inputs["hashes"]}
    for frame,digest in inputs["sharedShots"].items():
        assert bar.sha(source/frame)==digest==bar.sha(Path(inputs["source"])/frame)
else:
    for line in (source/"drive.out").read_text().splitlines():
        if not line.startswith("{"):continue
        rec=json.loads(line).get("value")
        if isinstance(rec,dict) and "warrior_armor.glb" in rec:observed=rec
assert observed==inputs["hashes"]
bar.write(out/"identity.json",dict(observed=observed,shots=bar.inputs(source),mode="shared frozen dist" if "sharedShots" in inputs else "browser response digest"))
boxes=bar.prepare_boxes(source,out,False)
for key in bar.keys:
    for group,shift in [("fig",opts.shift),("fig_upper",opts.shift),("target",opts.target_shift)]:
        b=boxes[key][group]
        b[0]+=shift[0]
        b[1]+=shift[1]
bar.write(out/"boxes.json",boxes)
stats,pair,threshold=bar.score(out)
measure=sys.modules["measure"]
summary={}
scores=bar.read(out/"contrast_measurements.json")
for pose,key in zip(bar.poses,bar.keys):
    item=scores[key]
    summary[pose]=dict(ground=item["figure_vs_ground"]["separability"],target=item["figure_vs_target"]["separability"],detail=item["figure_internal_gradient_L_per_px"])
masks=[]
crop=[]
colors=[("fig","#baffd2"),("ground","#ffb966"),("target","#ff9ad9"),("fig_upper","#8cbaff")]
reference=bar.read(bar.critic/"measure_sil.json")
for i,e in enumerate(reference):
    name=e["name"]
    if i>=2:e["path"]=boxes[bar.keys[i-2]]["path"]
    path=out/Path(e.pop("out")).name
    result=threshold(**e)
    ground=measure.pixels(measure.load(e["path"],*e["ground"]))
    avg=tuple(measure.mean([p[k] for p in ground]) for k in range(3))
    dist=lambda p:math.dist(p[:3],avg)
    limit=max(measure.pct([dist(p) for p in ground],.99),10.)
    data=measure.pixels(measure.load(e["path"],*e["fig"]))
    mask=bytes(255 if dist(p)>limit else 0 for p in data)
    assert sum(mask)//255==result["mask_px"]
    raw=path.with_suffix(".gray")
    raw.write_bytes(mask)
    w,h=e["fig"][2:]
    bar.magick("-size",f"{w}x{h}","-depth","8","gray:"+str(raw),path)
    masks.append(path)
    if i>=2:
        pose=bar.poses[i-2]
        b=boxes[bar.keys[i-2]]
        summary[pose]["connectivity"]=bar.connectivity(path,e,b)
        args=["-crop","420x340+1510+975","+repage","-sample","200%","-fill","none","-strokewidth","2"]
        for group,color in colors:
            x,y,w,h=b[group]
            args.extend(["-stroke",color,"-draw",bar.rect(((x-1510)*2,(y-975)*2,w*2,h*2))])
        bar.magick(e["path"],*args,"-strip",out/(pose+"-boxes.png"))
    size=300 if i<2 else round(300*opts.height/149)
    x,y=[(1724,1155),(1718,1180),(1730,1150),(1730,1150)][i]
    target=out/f"crop{i}.png"
    bar.magick(e["path"],"-crop",f"{size}x{size}+{x-size//2}+{y-size//2}","+repage","-resize","300x300!","-strip",target)
    crop.append(target)
bar.magick(*masks,"-resize","300x330!","+append","-strip",out/"masks.png")
bar.magick(*crop,"+append","-strip",out/"color.png")
bar.magick(out/"color.png",out/"masks.png","-append","-strip",out/"comparison.png")
bar.write(out/"summary.json",summary)
print(json.dumps(summary))
