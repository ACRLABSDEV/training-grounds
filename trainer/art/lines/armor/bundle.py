from pathlib import Path
import json
import hashlib
import sys
import subprocess

root=Path(__file__).resolve().parents[3]
proof=root/"gauntlet/rounds/r5/armor"
name=sys.argv[1]
assert name.isalnum()
folder=proof/name
source=root/"art/next"
dest=folder/"assets"
dest.mkdir(parents=True,exist_ok=False)
catalog={}
digests={}
for line in ["skeleton","body","armor","clips","locomotion","target"]:
    src=(root/"gauntlet/rounds/r5/target/assets" if line=="target" else source)
    items=json.loads((src/"manifest.d"/(line+".json")).read_bytes())["assets"]
    for key,entry in items.items():
        file=entry["path"]
        path=dest/file
        subprocess.run(["cp","-c",str(src/file),str(path)],check=True)
        assert path.stat().st_size==entry.get("bytes",path.stat().st_size)
        with path.open("rb") as f:digests[file]=hashlib.file_digest(f,"sha256").hexdigest()
        catalog[key]=entry
assert digests["warrior_body.glb"]==catalog["warriorArmor"]["bodySha256"]
(dest/"manifest.json").write_text(json.dumps(dict(assets=catalog),indent=2)+"\n")
(folder/"input.json").write_text(json.dumps(dict(source=str(source),dist=str(folder),hashes=digests),indent=2)+"\n")
print(digests)
