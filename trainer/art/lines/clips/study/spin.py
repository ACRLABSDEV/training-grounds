import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from asset import Glb, out, spec, here, write
from score import body
from pose import Performer
from contact import Targets
from inspect_motion import check
from copy import deepcopy

target = Targets()
for t, x, y, z, az, el in [
    (3.7, 51, 171, 94, -6, 53),
    (3.35, 39, 172, 96, 4, 68),
    (3.15, 31, 171, 91, 15, 79),
    (3.45, 23, 173, 98, 1, 74),
    (3.5, 24, 170, 105, 13, 66),
    (3.75, 19, 167, 112, 17, 63),
    (3.8, 15, 167, 115, 1, 73),
    (3.6, 11, 163, 110, 4, 77),
    (3.25, 28, 171, 99, 2, 84),
]:
    take = deepcopy(body["whirlwind"])
    take.l[1] = (t, x, y, z, az, el, 21)
    rig = Glb(out / "warrior_rig.glb")
    rest = rig.world()
    actor = Performer(spec, {b["name"]: rest[b["name"]].to_quaternion() for b in spec["bones"]})
    path = here / "study/spin-test.glb"
    meta = write(rig, actor, {"whirlwind": take}, path)
    asset = Glb(path)
    data = check(asset, meta, True)["clips"]["whirlwind"]
    clip, ts, tracks = next(asset.clips())
    touched = []
    for f in range(2, 6):
        w = asset.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()})
        delta = w["weapon_l"] @ rest["weapon_l"].inverted()
        touched.append(target.overlaps("l", delta))
    print("TEST", take.l[1], data["stepDegrees"], touched, flush=True)
