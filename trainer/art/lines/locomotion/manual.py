import hashlib
import json
from math import dist, floor
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont


trainer=Path(__file__).resolve().parents[3]
r5=trainer/"gauntlet/rounds/r5"
trial=sys.argv[1]
stage=r5/"stage"/trial
dest=r5/"locomotion"/trial
dest.mkdir(parents=True,exist_ok=True)
source=r5/trial/"dist/assets"
meta=json.loads((source/"manifest.json").read_text())["assets"]["warriorLocomotion"]
logs=[]
for path in [*stage.glob("*.log"),*stage.glob("*.jsonl"),*stage.glob("*.out")]:
    for line in path.read_text().splitlines():
        if line.startswith('{"step"'):
            logs.append(json.loads(line))
samples={row["step"]["prefix"]:row["samples"] for row in logs if "samples" in row}
assert set(["charge","run","strafe","jump","jump_tail"])<=set(samples),list(samples)
digest=hashlib.sha256((source/meta["path"]).read_bytes()).hexdigest()
report={"trial":trial,"sha256":digest,"samples":{},"plants":{}}
for label, sequence in samples.items():
    if label not in ["charge","intercept","intercept_tail","run","strafe","jump","jump_tail","attack_D","attack_A","attack_E","attack_Q"]:
        continue
    rows=[]
    for sample in sequence:
        scene=sample["scene"]
        player=scene["player"]
        rows.append(dict(time=scene["time"],root=[player["position"][k] for k in "xyz"],grounded=player["grounded"],
                         velocity=player["velocity"],facing=player["facing"],phase=sample["phase"],travel=sample.get("travel"),
                         left=scene["bones"]["toes_l"],right=scene["bones"]["toes_r"],hip=scene["bones"]["hips"],
                         tips=scene["tips"],contacts=scene["contacts"],recent=scene["recentContacts"][-2:],
                         meshHit=sample.get("contact"),footfalls=scene["footfalls"]))
        assert not scene["standIn"]
    report["samples"][label]=rows

def span(points):
    return 1000*max(dist(a,b) for a in points for b in points)


def plant_windows(label,role):
    duration=meta["clips"][role]["duration"]
    duty=meta["clips"][role]["stanceFraction"]
    rows=report["samples"][label]
    anchors={}
    falls=[f for row in rows for f in row["footfalls"] if f["gait"]==role]
    assert falls,(label,"No footfalls")
    origin=falls[0]["time"]-(.5*duration if falls[0]["side"]=="r" else 0)
    for row in rows:
        if label=="strafe" and row["time"]-rows[0]["time"]<.055:
            continue
        for leg,offset in [("left",0),("right",.5)]:
            phase=(row["time"]-origin)/duration-offset
            cycle=floor(phase+1e-6)
            if phase-cycle <= duty+1e-6:
                anchors.setdefault((leg,cycle),[]).append(row)
    report["plants"][label]=[
        dict(leg=leg,first=hold[0]["time"],last=hold[-1]["time"],n=len(hold),mm=span([row[leg] for row in hold]))
        for (leg,cycle),hold in anchors.items() if len(hold)>=2]


plant_windows("run","run")
plant_windows("strafe","strafe_r")
for role in ["charge","intercept"]:
    source_rows=report["samples"][role]+report["samples"].get(role+"_tail",[])
    planted=[]
    initial=next(d["value"]["scene"] for d in logs if isinstance(d.get("value"),dict) and d["value"].get("name")==role+"_0000")
    start=initial["bones"]["toes_r"]
    planted.append(dict(leg="right",frameFirst=0,frameLast=2,n=3,initial=start,mm=span([start]+[r["right"] for r in source_rows[:2]])))
    for leg,a,b in [("right",1,2),("left",28,30),("left",30,42)]:
        points=[r[leg] for r in source_rows[a-1:b]]
        planted.append(dict(leg=leg,frameFirst=a,frameLast=b,n=len(points),mm=span(points)))
    report["plants"][role]=planted
for role in ["charge","intercept","run","strafe","jump",*[key for key in samples if key.startswith("attack_")]]:
    rows=report["samples"][role]+report["samples"].get(role+"_tail",[])
    summary=dict(first=rows[0]["root"],last=rows[-1]["root"],height=max(row["root"][1] for row in rows),
                 n=len(rows),strikes=[(i+1,r["meshHit"]) for i,r in enumerate(rows) if r["meshHit"]],
                 events=[(i+1,r["contacts"]) for i,r in enumerate(rows) if r["contacts"]],
                 footsteps=[f for row in rows for f in row["footfalls"]])
    report.setdefault("summary",{})[role]=summary
print(json.dumps({k:v for k,v in report.items() if k!="samples"},indent=2))
(dest/"manual.json").write_text(json.dumps(report,indent=1))


def cards(label):
    if label=="moving":
        return cards("attack_E" if "attack_E" in samples else "attack_D")+cards("attack_Q" if "attack_Q" in samples else "attack_A")
    rows=[]
    for block in [label,label+"_tail"]:
        frames=sorted(stage.glob(block+"_[0-9][0-9][0-9][0-9].jpg"))
        for image in frames:
            number=int(image.stem.split("_")[-1])
            row=report["samples"][block][number-1]
            rows.append((image,row["time"]))
    return rows


def area(source):
    tile=Image.open(source).convert("RGB")
    if tile.size==(972,550):
        tile=tile.crop((572,135,868,411))
    if tile.size!=(296,276):
        raise ValueError((source,tile.size))
    return tile


def shot(source):
    return area(source).crop((38,82,226,242))


font=ImageFont.load_default(size=15)
tiny=ImageFont.load_default(size=12)
n=8
warm="#ffb966"
neutral="#e2e8ed"
back="#141b25"
data=[
    ("Live approach  /  ability unknown",(1,197,220)),
    ("Charge  /  manual input, 60 Hz","charge"),
    ("Intercept  /  manual input","intercept"),
    ("Live run",(2,126,147)),
    ("Run  /  manual input","run"),
    ("Strafe  /  manual input","strafe"),
    ("Live jump",(2,499,524)),
    ("Jump through landing  /  manual input","jump"),
    ("Off-hand recovery during a strafe reversal  /  manual input","moving"),
]
sheet=Image.new("RGB",(n*190+12,193*len(data)+6),back)
draw=ImageDraw.Draw(sheet)
for j,(title,reference) in enumerate(data):
    y=193*j
    live=isinstance(reference,tuple)
    draw.text((9,y+6),title,font=font,fill=neutral if live else warm)
    if live:
        movie,first,last=reference
    else:
        seq=cards(reference)
    for i in range(n):
        x=6+i*190
        if live:
            f=round(first+(last-first)*i/(n-1))
            tile=Image.open(r5/"locomotion/bar"/f"f{movie}-{f:03}.jpg")
            text=f"f{f}"
        else:
            source,t=seq[round(i*(len(seq)-1)/(n-1))]
            tile=shot(source)
            text=f"{t:.3f} s"
        sheet.paste(tile,(x+(188-tile.width)//2,y+27+(160-tile.height)//2))
        draw.text((x+6,y+31),text,font=tiny,fill="white",stroke_fill="black",stroke_width=1)
sheet.save(dest/"compare.jpg",quality=97,subsampling=0)
seq=cards("charge")
sheet=Image.new("RGB",(4*300+4,3*304+4),back)
draw=ImageDraw.Draw(sheet)
for i,k in enumerate([1,3,6,9,14,19,23,26,28,30,32,42]):
    source,t=seq[k-1]
    x,y=4+300*(i%4),4+304*(i//4)
    draw.text((x+4,y+3),f"Frame {k:02}",font=font,fill=warm)
    draw.text((x+292,y+3),f"{t:.3f} s",font=font,fill=neutral,anchor="ra")
    sheet.paste(area(source),(x,y+24))
sheet.save(dest/"charge.jpg",quality=97,subsampling=0)
video=dest/"video"
video.mkdir(exist_ok=True)
f=0
for title,kind in [("Charge","charge"),("Intercept","intercept"),("Running in","run"),("Strafing","strafe"),("Airborne and landing","jump"),("Off-hand recovery during a strafe reversal","moving")]:
    seq=cards(kind)
    for i,(source,t) in enumerate(seq):
        image=Image.new("RGB",(600,594),back)
        tile=area(source).resize((592,552),Image.Resampling.LANCZOS)
        image.paste(tile,(4,38))
        draw=ImageDraw.Draw(image)
        draw.text((13,9),title,font=font,fill=warm)
        draw.text((592,9),f"{t:.3f} s",font=font,fill=neutral,anchor="ra")
        dt=seq[i+1][1]-t if i+1<len(seq) else t-seq[i-1][1]
        frames=max(1,round(dt*60))
        for _ in range(frames):
            image.save(video/f"m{f:04}.png")
            f+=1
print(f,"manual display frames")
