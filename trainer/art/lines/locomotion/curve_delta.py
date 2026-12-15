import hashlib
import json
import math
from pathlib import Path
import struct
import sys


proof = Path(__file__).resolve().parents[3] / "gauntlet/rounds/r5/locomotion"
roles = {"run_l", "run_r", "walk_l", "walk_r", "strafe_l", "strafe_r",
         "walk_strafe_l", "walk_strafe_r", "walk_back_l", "walk_back_r"}
arms = ("clavicle", "pauldron", "upper_arm", "forearm", "hand", "weapon",
        "thumb", "index", "middle", "ring")


def angle(a,b):
    dot = sum(x*y for x,y in zip(a,b)) / math.hypot(*a) / math.hypot(*b)
    return 2 * math.degrees(math.acos(min(1.,abs(dot))))


def diff(original, revised):
    name = "warrior_locomotion.glb"
    manifest = Path("manifest.d/locomotion.json")
    assert (original/manifest).read_bytes()==(revised/manifest).read_bytes()
    old, new = (folder.joinpath(name).read_bytes() for folder in [original, revised])
    end = struct.unpack_from("<I", new, 12)[0]+20
    assert old[:end+8]==new[:end+8] and len(old)==len(new)
    doc = json.loads(new[20:end])
    unchanged = bytearray(new)
    peaks = {}
    for clip in doc["animations"]:
        role = clip["name"]
        steps = []
        seams = []
        for channel in clip["channels"]:
            sample = clip["samplers"][channel["sampler"]]
            view = doc["bufferViews"][doc["accessors"][sample["output"]]["bufferView"]]
            start = end+8+view["byteOffset"]
            stop = start+view["byteLength"]
            if old[start:stop]==new[start:stop]:
                continue
            unchanged[start:stop] = old[start:stop]
            bone = doc["nodes"][channel["target"]["node"]]["name"]
            assert role in roles and clip["extras"]["loop"] and bone.startswith(arms)
            assert sample["interpolation"]=="LINEAR" and channel["target"]["path"]=="rotation"
            values = list(struct.iter_unpack("<4f",new[start:stop]))
            assert all(abs(math.hypot(*q)-1)<.000001 for q in values)
            seams.append(angle(values[0],values[-1]))
            steps.extend((angle(a,b),bone,i+1) for i,(a,b) in enumerate(zip(values,values[1:])))
        if steps:
            assert max(seams)<.001
            peaks[role] = dict(maxStep=max(steps),maxSeamDeg=max(seams),keys=len(steps))
    assert unchanged==old and set(peaks)==roles
    return dict(base=hashlib.sha256(old).hexdigest(),sha256=hashlib.sha256(new).hexdigest(),clips=peaks)


result = {}
for rig in ["next","preview"]:
    data = diff(proof/sys.argv[1]/rig,proof/sys.argv[2]/rig)
    result[rig] = data
    print(rig,data["sha256"],max(v["maxStep"] for v in data["clips"].values()),
          max(v["maxSeamDeg"] for v in data["clips"].values()))
(proof/sys.argv[2]/"curve-delta.json").write_text(json.dumps(result,indent=1))
