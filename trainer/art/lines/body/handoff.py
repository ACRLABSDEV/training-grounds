import hashlib
import json
import shutil
from pathlib import Path

here = Path(__file__).resolve().parent
master = here / ".work/r5/pass4"
runtime = master / "runtime"
proof = here.parents[2] / "gauntlet/rounds/r5/body/pass4"
assets = here.parents[1] / "next"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text())


def install(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.is_file() and digest(destination) == digest(source):
        return
    scratch = master / (destination.name + ".ready")
    shutil.copyfile(source, scratch)
    assert digest(source) == digest(scratch)
    scratch.replace(destination)


proofs = read(proof / "delivery.json")
audit = read(proof / "readback.json")
body = "warrior_body.glb"
fragment = "body.json"
metrics = proofs["delivery"]
assert metrics["master"] == audit["sha256"] == digest(master / body)
assert metrics["runtime"] == digest(runtime / body)
assert all(audit[key]["crossings"] == 0 for key in ["rest", "guard", "deep", "previousGuard"])
assert all(r["crossings"] == 0 for group in audit["stress"].values() for r in group)
meta = read(runtime / fragment)["assets"]["warriorBody"]
assert meta["bytes"] == (runtime / body).stat().st_size
assert meta["textures"] == metrics["textures"]
assert len(meta["bones"]) == 74 and meta["triangles"] <= 150000
assert digest(assets / "skeleton.json") == "5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af"
install(master / "Reef.blend", here / "r5/Reef.blend")
install(runtime / body, assets / body)
install(runtime / fragment, assets / "manifest.d" / fragment)
report = {
    "source": digest(here / "r5/Reef.blend"),
    "body": digest(assets / body),
    "fragment": digest(assets / "manifest.d" / fragment),
}
(proof / "published.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
