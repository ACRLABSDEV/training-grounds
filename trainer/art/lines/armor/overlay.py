from pathlib import Path
import argparse
import hashlib
import json
import shutil

here=Path(__file__).resolve().parent
root=here.parents[2]
next_set=root/"art/next"
proof=root/"gauntlet/rounds/r5/armor"
parser=argparse.ArgumentParser()
parser.add_argument("name")
parser.add_argument("--armor",type=Path,default=next_set)
parser.add_argument("--body",type=Path,default=next_set)
parser.add_argument("--target",type=Path)
parser.add_argument("--source",type=Path,default=root/"gauntlet/rounds/r3/snap16/dist")
parser.add_argument("--dist",type=Path,default=proof/"dist")
args=parser.parse_args()
assert args.name.replace("-","").isalnum()
dest=proof/args.name
dest.mkdir(exist_ok=True)
dist=args.dist.resolve()
assert proof in dist.parents
if args.source.resolve()!=dist:
    if not dist.exists():shutil.copytree(args.source,dist)
    else:assert (dist/"assets/manifest.json").exists()
files=dist/"assets"
manifest=files/"manifest.json"
meta=json.loads(manifest.read_bytes())
hashes={}
for line in ["skeleton","body","armor","clips","locomotion","target"]:
    if line=="target" and not args.target:continue
    origin={"armor":args.armor,"target":args.target,"body":args.body}.get(line,next_set)
    fragment=origin/"manifest.d"/(line+".json")
    if not fragment.exists():fragment=origin/(line+".json")
    entries=json.loads(fragment.read_bytes())["assets"]
    for key,v in entries.items():
        data=(origin/v["path"]).read_bytes()
        if "bytes" in v:assert len(data)==v["bytes"],v["path"]
        (files/v["path"]).write_bytes(data)
        hashes[v["path"]]=hashlib.sha256(data).hexdigest()
        meta["assets"][key]=v
    (dest/(line+".json")).write_bytes(fragment.read_bytes())
target=files/meta["assets"]["target"]["path"]
hashes[target.name]=hashlib.sha256(target.read_bytes()).hexdigest()
assert hashes["warrior_body.glb"]==meta["assets"]["warriorArmor"]["bodySha256"]
manifest.write_text(json.dumps(meta,indent=2)+"\n")
(dest/"input.json").write_text(json.dumps(dict(source=str(args.source),dist=str(dist),hashes=hashes),indent=2)+"\n")
print(hashes)
