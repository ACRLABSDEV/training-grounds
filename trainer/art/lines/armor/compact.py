from pathlib import Path
import json
import shutil
import hashlib
import argparse

here=Path(__file__).resolve().parent
rounds=here.parents[2]/"gauntlet/rounds/r5"
proof=rounds/"armor"
cli=argparse.ArgumentParser()
cli.add_argument("--trial",default="trial02")
cli.add_argument("--name",default="compact")
cli.add_argument("--gear",default="small5")
cli.add_argument("--target",type=Path)
opts=cli.parse_args()
assert all(label.isalnum() for label in [opts.name,opts.trial,opts.gear])
source=rounds/opts.trial/"dist"
control=rounds/"stage"/opts.trial
dest=proof/opts.name
dist=dest/"dist"
dist.mkdir(exist_ok=True,parents=True)
manifest=json.loads((source/"assets/manifest.json").read_bytes())
bakes=json.loads((proof/opts.gear/"proof.json").read_text())
overrides={}
def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()
for label,folder in [("armor",proof/opts.gear),("target",opts.target)]:
    if not folder:continue
    changes=json.loads((folder/"manifest.d"/(label+".json")).read_bytes())["assets"]
    for asset,r in changes.items():
        prior=manifest["assets"][asset]
        assert r["path"]==prior["path"]
        if label=="armor":
            assert {k:v for k,v in prior.items() if k not in ["bytes","textures"]}=={k:v for k,v in r.items() if k not in ["bytes","textures"]}
            assert sha(source/"assets"/r["path"])==bakes["files"][r["path"]]["source"]
        if label=="target":assert r["triangles"]==prior["triangles"]
        overrides["assets/"+r["path"]]=folder/r["path"]
        manifest["assets"][asset]=r
hashes={}
for old in source.rglob("*"):
    if not old.is_file():continue
    name=str(old.relative_to(source))
    path=dist/name
    path.parent.mkdir(exist_ok=True,parents=True)
    if name=="assets/manifest.json":path.write_text(json.dumps(manifest,indent=2)+"\n")
    else:
        origin=overrides.get(name,old)
        shutil.copyfile(origin,path)
        if name in overrides:hashes[name]=sha(path)
selected={"play2x_idle_combat_050","play2x_attack_mh_025","warrior_front","warrior_back","warrior_close"}
steps=[]
for row in json.loads((control/"steps.json").read_bytes()):
    if row["do"]=="shot":
        key=Path(row["path"]).stem
        if key not in selected:continue
        selected.remove(key)
        script="(()=>{const {drawCalls,triangles,textures,estimatedTextureBytes}=__trainer.stats();return {name:"+json.dumps(key)+",drawCalls,triangles,textures,estimatedTextureBytes}})()"
        steps.append(dict(do="eval",quiet=True,js=script))
        steps.append({**row,"path":str(dest/(key+".png"))})
        if not selected:break
    elif "drawCalls" not in row.get("js",""):steps.append(row)
assert not selected
if opts.target:
    steps.append(dict(do="eval",quiet=True,js='__trainer.view("target_close")'))
    steps.append(dict(do="shot",quiet=True,path=str(dest/"target_close.png")))
script="""(async()=>{const digests={};for(const key of """+json.dumps(list(hashes))+"""){const bytes=await(await fetch('./'+key)).arrayBuffer();digests[key]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),i=>i.toString(16).padStart(2,'0')).join('')}return {digests}})()"""
steps.append(dict(do="eval",quiet=True,js=script))
(dest/"steps.json").write_text(json.dumps(steps,indent=1)+"\n")
(dest/"identity.json").write_text(json.dumps(dict(source=str(source),control=str(control),trial=opts.trial,hashes=hashes,overrides={k:str(v) for k,v in overrides.items()}),indent=2)+"\n")
print(hashes)
