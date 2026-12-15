from pathlib import Path
import argparse
import json
import hashlib
import shutil

round_dir=Path(__file__).resolve().parents[3]/"gauntlet/rounds/r5"
parser=argparse.ArgumentParser()
parser.add_argument("trial")
parser.add_argument("--source",type=Path)
parser.add_argument("--dist",type=Path)
opts=parser.parse_args()
assert opts.trial.replace("-","").isalnum()
source=opts.source or round_dir/"stage"/opts.trial
dist=opts.dist or round_dir/opts.trial/"dist"
dest=round_dir/"armor"/opts.trial
dest.mkdir(exist_ok=True)
manifest=json.loads((dist/"assets/manifest.json").read_bytes())["assets"]
def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()
hashes={}
for asset in ["warriorBody","warriorArmor","warriorClips","warriorLocomotion","weapons","target"]:
    record=manifest[asset]
    path=dist/"assets"/record["path"]
    if "bytes" in record:assert path.stat().st_size==record["bytes"]
    hashes[path.name]=sha(path)
hashes["skeleton.json"]=sha(dist/"assets/skeleton.json")
assert hashes["warrior_body.glb"]==manifest["warriorArmor"]["bodySha256"]
proof={}
for name in ["play2x_idle_combat_050","play2x_attack_mh_025","play2x_attack_oh_025"]:
    path=source/(name+".png")
    if not path.exists() and name=="play2x_attack_oh_025":continue
    shutil.copyfile(path,dest/path.name)
    proof[path.name]=sha(path)
print(hashes)
record=dict(dist=str(dist.resolve()),source=str(source.resolve()),hashes=hashes,sharedShots=proof)
(dest/"input.json").write_text(json.dumps(record,indent=2)+"\n")
