import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from asset import out, spec, Glb, write, proof, visual
from score import body
from pose import Performer
from inspect_motion import check, hits

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
base = proof / "candidate" if "candidate" in args else out
work = proof
if "stage" in args:
    work = proof.parent / "stage-motion" / str(int(args[args.index("stage") + 1]))
    base = work / "assets"
    assert (base / "warrior_rig.glb").is_file()
path = base / "warrior_clips.glb"
fragment = base / "manifest.d/clips.json"
checking = "published" in args or "check" in args
if checking:
    asset = Glb(path)
    manifest = json.loads(fragment.read_text())
else:
    rig = Glb((base if "stage" in args else out) / "warrior_rig.glb")
    world = rig.world()
    actor = Performer(spec, {b["name"]: world[b["name"]].to_quaternion() for b in spec["bones"]})
    tmp = work / "bake.glb"
    manifest = write(rig, actor, body, tmp)
    asset = Glb(tmp)
    assert max(actor.reach.values()) < 0
report = check(asset, manifest, True)
for required in ("target.glb","weapons.glb"):
    assert visual(required).is_file(), required
hits(asset, report)
for clip, row in report["clips"].items():
    for side, counts in row.get("targetIntersections", {}).items():
        assert counts[:2] == [0, 0] and counts[2] > 0, (clip, side, counts)
if not checking and "preview" not in args:
    pending = work / "manifest.tmp"
    pending.write_text(json.dumps(manifest, indent=2) + "\n")
    fragment.parent.mkdir(parents=True, exist_ok=True)
    tmp.replace(path)
    pending.replace(fragment)
    if "stage" not in args:
        report_path = (base if "candidate" in args else proof) / "audit.json"
        report_path.write_text(json.dumps(report, indent=2) + "\n")
    print("Candidate" if "candidate" in args else "Staged", len(report["clips"]), "clips", report["totalFrames"], "samples", flush=True)

if "render" in args:
    from studio import render

    stage = args[args.index("render") + 1]
    names = [a for a in args if a in body]
    for model, tag in [("warrior_rig.glb", "proxy"), ("warrior_body.glb", "body")]:
        if ("proxy" in args or "body" in args) and tag not in args:
            continue
        if (out / model).exists():
            render(asset, stage, model, names)
