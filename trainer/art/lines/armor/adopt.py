from pathlib import Path
import argparse
import hashlib
import json
import struct
import shutil

here=Path(__file__).resolve().parent
root=here.parents[2]
art=root/"art/next"
proof=root/"gauntlet/rounds/r5/armor"
cli=argparse.ArgumentParser()
cli.add_argument("name")
cli.add_argument("--source",type=Path,required=True)
cli.add_argument("--original",type=Path,required=True)
cli.add_argument("--stage",action="store_true")
opts=cli.parse_args()
assert opts.name.isalnum()
target=proof/opts.name
target.mkdir(exist_ok=True)
fragment=Path("manifest.d/armor.json")
assets=json.loads((opts.source/fragment).read_bytes())["assets"]

def body(path):
    raw=path.read_bytes()
    n=struct.unpack_from("<I",raw,12)[0]
    doc=json.loads(raw[20:20+n])
    payload=memoryview(raw)[28+n:]
    images={e["bufferView"] for e in doc["images"]}
    hasher=hashlib.sha256()
    for k in ("nodes","accessors","meshes","skins"):
        hasher.update(json.dumps(doc[k],sort_keys=True).encode())
    count=0
    for i,v in enumerate(doc["bufferViews"]):
        if i in images:continue
        count+=1
        start=v.get("byteOffset",0)
        hasher.update(payload[start:start+v["byteLength"]])
    return hashlib.sha256(raw).hexdigest(),hasher.hexdigest(),count

original=body(opts.original)
avatar=art/"warrior_body.glb"
current=body(avatar)
assert assets["warriorArmor"]["bodySha256"]==original[0]
assert current[1:]==original[1:],(original,current)
assets["warriorArmor"]["bodySha256"]=current[0]
log=dict(fitted=original,staged=current)
for record in assets.values():
    path=opts.source/record["path"]
    dest=target/path.name
    shutil.copyfile(path,dest)
    assert dest.stat().st_size==record["bytes"]
    log[path.name]=hashlib.sha256(dest.read_bytes()).hexdigest()
(target/"manifest.d").mkdir(exist_ok=True)
(target/fragment).write_text(json.dumps(dict(assets=assets),indent=2)+"\n")
(target/"fit.json").write_text(json.dumps(log,indent=2)+"\n")
if opts.stage:
    assert hashlib.sha256(avatar.read_bytes()).hexdigest()==current[0]
    for file in ["weapons.glb","warrior_armor.glb",fragment]:(target/file).replace(art/file)
print(log)
