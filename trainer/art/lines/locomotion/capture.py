import json
from pathlib import Path
from shutil import copyfile
import sys

trainer = Path(__file__).resolve().parents[3]
proof = trainer / "gauntlet/rounds/r5/locomotion"
build, label, mode = sys.argv[1:4]
assets = proof / build / "assets"
dest = proof / label
dest.mkdir(parents=True,exist_ok=True)
manifest = json.loads((assets / "manifest.json").read_text())
staged = trainer / "art/next"
for fragment in ["body","armor","skeleton","clips","locomotion"]:
    payload = json.loads((staged / f"manifest.d/{fragment}.json").read_text())["assets"]
    for key, row in payload.items():
        if key in ("warriorBody","warriorArmor","warriorRig","skeleton","warriorClips","warriorLocomotion","weapons"):
            source = staged / row["path"]
            assert source.stat().st_size == row["bytes"]
            if manifest["assets"].get(key) != row or key=="warriorLocomotion":
                copyfile(source,assets/row["path"])
            manifest["assets"][key] = row
(assets / "manifest.json").write_text(json.dumps(manifest))
clips = manifest["assets"]["warriorLocomotion"]["clips"]
jobs = [
    dict(do="viewport",w=1728,h=1117),
    dict(do="open",exact=True,query="?duration=60"),
    dict(do="start",mode="manual",seed=7,frozen=True),
    dict(do="eval",js="__trainer.hud(false); __trainer.scene()")
]
if mode=="proof":
    names = list(clips)
    columns = 9
elif mode=="dash":
    names = ["charge","intercept","jump","land"]
    columns = 12
else:
    names = ["prepull_idle","run","charge","intercept","jump","land","strafe_l","walk_back","turn_r"]
    columns = 8
for view in ["play","side"]:
    setting = "'play'" if view=="play" else '({distance:16,yaw:1.570796,pitch:.072,height:1.304,fov:54,lookAt:Object.values(__trainer.scene().player.position)})'
    jobs.append(dict(do="eval",js="__trainer.view("+setting+"); __trainer.scene().camera"))
    dim = dict(x=770,y=489,width=188,height=160) if view=="play" else dict(x=716,y=449,width=296,height=220)
    for name in names:
        for i in range(columns):
            source = clips[name]
            t = source["length"]*i/(columns if source["loop"] else columns-1)
            filename = f"{view}-{name}-{i}.png"
            jobs.extend([dict(do="eval",js=f"__trainer.pose('warrior','{name}',{t}); 1"),
                         dict(do="shot",path=str(dest / filename),clip=dim,quiet=True)])
(dest / "index.json").write_text(json.dumps(dict(clips=names,count=columns)))
(dest / "steps.json").write_text(json.dumps(jobs,indent=1))
