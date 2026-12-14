import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from asset import here, out, spec, Glb, write
from score import body
from pose import Performer
from inspect_motion import check, hits

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
path = out / "warrior_clips.glb"
fragment = out / "manifest.d/clips.json"
if "published" in args:
    asset = Glb(path)
    manifest = json.loads(fragment.read_text())
    check(asset, manifest, True)
else:
    rig = Glb(out / "warrior_rig.glb")
    world = rig.world()
    actor = Performer(spec, {b["name"]: world[b["name"]].to_quaternion() for b in spec["bones"]})
    tmp = here / "bake.glb"
    manifest = write(rig, actor, body, tmp)
    asset = Glb(tmp)
    assert max(actor.reach.values()) < 0
    report = check(asset, manifest, True)
    if (out / "target.glb").exists() and (out / "manifest.d/armor.json").exists():
        hits(asset, report)
        for clip, row in report["clips"].items():
            for side, counts in row.get("targetIntersections", {}).items():
                assert counts[:2] == [0, 0] and counts[2] > 0, (clip, side, counts)
    if "preview" not in args:
        pending = here / "manifest.tmp"
        pending.write_text(json.dumps(manifest, indent=2) + "\n")
        tmp.replace(path)
        pending.replace(fragment)
        (here / "audit.json").write_text(json.dumps(report, indent=2) + "\n")
        print("Published", len(report["clips"]), "clips", report["totalFrames"], "samples", flush=True)

if "render" in args:
    from studio import render

    stage = args[args.index("render") + 1]
    names = [a for a in args if a in body]
    for model, tag in [("warrior_rig.glb", "proxy"), ("warrior_body.glb", "body")]:
        if ("proxy" in args or "body" in args) and tag not in args:
            continue
        if (out / model).exists():
            render(asset, stage, model, names)
