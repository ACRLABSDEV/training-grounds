import hashlib
import json
from math import dist
from pathlib import Path
import sys

trial=sys.argv[1]
root=Path(__file__).resolve().parents[3]/"gauntlet/rounds/r5"
stage=root/"stage"/trial
dest=root/"locomotion"/trial
dest.mkdir(parents=True,exist_ok=True)
data=root/trial/"dist/assets"
manifest=json.loads((data/"manifest.json").read_text())["assets"]
actors=["warriorLocomotion","warriorClips","warriorArmor","weapons","warriorBody"]
hashes={key:hashlib.sha256((data/manifest[key]["path"]).read_bytes()).hexdigest() for key in actors}
logs=[json.loads(line) for line in (stage/"drive.log").read_text().splitlines() if line.startswith('{"step"')]
shots={r["value"]["name"]:r["value"] for r in logs if isinstance(r.get("value"),dict) and "name" in r["value"]}
blocks={r["step"]["prefix"]:r for r in logs if "samples" in r}
report=dict(trial=trial,sha256=hashes)


def xyz(point):
    return [point[k] for k in "xyz"]


def frame(row):
    scene=row["scene"]
    player=scene["player"]
    assert not scene["standIn"]
    hit=[dict(id=event["source"],reported=event["contactTime"]) for event in scene["contacts"] if event["kind"]=="damage"]
    pos=xyz(player["position"])
    target=xyz(scene["target"]["position"])
    return dict(t=scene["time"],xyz=pos,v=xyz(player["velocity"]),heading=player["facing"],
                distance=dist(pos[::2],target[::2])*4.5/2.32,
                left=scene["bones"]["toes_l"],right=scene["bones"]["toes_r"],hip=scene["bones"]["hips"],
                hand=scene["tips"],hit=hit,main=row.get("contact"),off=row.get("off"),steps=scene["footfalls"])


def plant(rows,side,first,last):
    points=[r[side] for r in rows[first:last+1]]
    return dict(side=side,first=first,last=last,mm=1000*max(dist(x,y) for x in points for y in points))


for role in ["charge","intercept"]:
    assert blocks[role]["clock"]=="step"
    sequence=[frame(shots[role+"_0000"])]+[frame(sample) for sample in blocks[role]["samples"]]
    report[role]=dict(rows=sequence,
                      plants=[plant(sequence,*p) for p in [("right",0,2),("right",1,2),("left",28,30),("left",30,42)]],
                      impact=[i for i,r in enumerate(sequence) if r["hit"]],
                      intersection=[i for i,r in enumerate(sequence) if r["main"]])
    print(role,{k:v for k,v in report[role].items() if k!="rows"})
motion=[role for role in blocks if role.startswith("attack_")]
cross=[frame(row) for role in motion for row in blocks[role]["samples"]]
hits=[(i+1,r) for i,r in enumerate(cross) if r["hit"]]
report["moving"]=dict(roles=motion,rows=cross,damage=hits,
                      intersection=[i+1 for i,r in enumerate(cross) if r["off"]])
print("moving",motion,hits,report["moving"]["intersection"])
report["turns"]={p:[frame(v) for v in block["samples"]] for p,block in blocks.items() if p.startswith("turn_")}
context=["pause","resume","jump_apex","both","steer"]
report["checks"]={k:frame(shots[k]) for k in context}
(dest/"impact.json").write_text(json.dumps(report,indent=1))
if "--measure" in sys.argv:
    sys.exit(0)


from PIL import Image, ImageDraw, ImageFont


def tile(p):
    image=Image.open(p).convert("RGB")
    if image.size==(972,550):
        image=image.crop((572,135,868,411))
    assert image.size==(296,276),(p,image.size)
    return image


ink="#f2f4fa"
gold="#ffc56e"
font=ImageFont.load_default(size=14)
board=Image.new("RGB",(1504,916),"#111820")
draw=ImageDraw.Draw(board)


def add(i,source,title,detail):
    x,y=4+300*(i%5),4+304*(i//5)
    draw.text((x+2,y+3),title,font=font,fill=gold)
    draw.text((x+293,y+3),detail,font=font,fill=ink,anchor="ra")
    board.paste(tile(source),(x,y+24))


for i,n in enumerate([1,6,12,18,24,28,29,30,31,42]):
    r=report["charge"]["rows"][n]
    add(i,stage/f"charge_{n:04d}.jpg",f'Charge   /   frame {n}',f'{r["t"]:.3f} s     {r["distance"]:.2f} yd')
i=10
for role in motion:
    for source in sorted(stage.glob(role+"_*.jpg")):
        n=int(source.stem.split("_")[-1])
        r=frame(blocks[role]["samples"][n-1])
        add(i,source,"Strafe   /   "+role[-1],f'{r["t"]:.3f} s     {r["xyz"][0]:+.2f} m')
        i+=1
assert i==15
board.save(dest/"impact.jpg",quality=97,subsampling=0)
