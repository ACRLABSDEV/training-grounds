import csv
import json
import subprocess
from pathlib import Path

import numpy as np

from balance import grounded, metrics
from contract_check import sha
from frame import CHECKS, CLIPS, HERE, OUT, SOURCE, put, read
from rigio import Binary, Rig


def sample(rig, world, offsets):
    samples = {}
    for s, key in [("r", "mace"), ("l", "axe")]:
        mask = rig.mask("foot_" + s, "toes_" + s, *["toe_0" + str(i) + "_" + s for i in [1, 2, 3]])
        frame = rig.socket(world, "hand_" + s)
        samples[s] = {
            "wrist": world["hand_" + s][:3, 3],
            "grip": frame[:3, 3],
            "tip": (frame @ np.r_[offsets[key], 1])[:3],
            "ball": world["toes_" + s][:3, 3],
            "soleY": rig.deform(world, mask)[:, 1].min(),
        }
    return samples


def diff(a, b):
    return float(np.linalg.norm(np.array(a) - np.array(b)))


def player(folder, clipfile, anchors):
    data = subprocess.check_output(
        ["node", str(HERE / "verify-player.mjs"), str(SOURCE), str(folder), str(clipfile), str(anchors)]
    )
    result = json.loads(data)
    assert result["clipsSHA256"] == sha(clipfile)
    return result


def capture(folder, snapshot=False, replay=False, base=CHECKS, update=False):
    name = "r3" if snapshot else "update" if update else "live"
    dest = base / name
    dest.mkdir(exist_ok=True, parents=True)
    archive = HERE / ("update" if update else "tested")
    origin = SOURCE if snapshot else archive if replay else OUT
    path = origin / "warrior_clips.glb"
    anchors = origin / ("weapons.glb" if origin == OUT else "armor.json")
    initial = sha(path), sha(anchors)
    old, new = Rig(SOURCE), Rig(folder)
    lib = Binary(path)
    clips = {a["name"]: a["extras"] for a in lib.g["animations"]}
    result = player(folder, path, anchors)
    assert initial == (result["clipsSHA256"], sha(anchors)), "Clip or anchor file changed during capture"
    if origin == OUT:
        assert clips == read(OUT / "manifest.d" / "clips.json")["assets"]["warriorClips"]["clips"]
        assert result["clipsSHA256"] == sha(path)
        archive.mkdir(exist_ok=True)
        (archive / "warrior_clips.glb").write_bytes(path.read_bytes())
        assert sha(archive / "warrior_clips.glb") == result["clipsSHA256"]
        (archive / "clips.json").write_bytes((OUT / "manifest.d" / "clips.json").read_bytes())
        put(
            archive / "armor.json",
            {"assets": {"weapons": {"trails": {k: {"trail_tip": v} for k, v in result["tipOffsets"].items()}}}},
        )
        put(
            archive / "inputs.json",
            {
                "clipGLB": sha(path),
                "clipManifest": sha(archive / "clips.json"),
                "weapons": sha(anchors),
                "oldRig": sha(OUT / "warrior_rig.glb"),
                "oldSpec": sha(OUT / "skeleton.json"),
            },
        )
    put(dest / "player.json", result)
    report, poses, movements = {}, {}, []
    maximum = 0
    for clip, info in clips.items():
        frame = round(30 * info["markers"]["contact"])
        keys = lib.keys(clip, frame)
        a, b = old.fk(keys), new.fk(keys)
        c, lift = grounded(old, new, a, b)
        m = [sample(rig, pose, result["tipOffsets"]) for rig, pose in [(old, a), (new, b), (new, c)]]
        report[clip] = {
            "frame": frame,
            "seconds": info["markers"]["contact"],
            "active": info["trailHands"],
            "planted": result["new"]["markers"][clip]["planted"],
            "lift": lift,
        }
        for n, samples in zip(["old", "new"], m):
            reference = result[n]["markers"][clip]
            assert reference["frame"] == frame
            for side in "rl":
                for point, xyz in samples[side].items():
                    distance = diff(reference[side][point], xyz)
                    maximum = max(maximum, distance)
                    assert distance < 5e-6, (clip, n, point, distance)
        for side in "rl":
            assert diff(m[0][side]["ball"], m[2][side]["ball"]) < 0.00001
            report[clip][side] = {"soleY": [float(item[side]["soleY"]) for item in m]}
            for kind in ["wrist", "grip", "tip", "ball"]:
                p, q, r = [item[side][kind] for item in m]
                if kind in ["wrist", "grip", "tip"]:
                    assert diff(q + [0, lift, 0], r) < 0.00001
                v = q - p
                w = r - p
                entry = {
                    "old": p.tolist(),
                    "raw": q.tolist(),
                    "preview": r.tolist(),
                    "rawDelta": v.tolist(),
                    "rawDistance": diff(q, p),
                    "previewDelta": w.tolist(),
                    "previewDistance": diff(r, p),
                }
                report[clip][side][kind] = entry
                row = {
                    "clip": clip,
                    "frame": frame,
                    "seconds": info["markers"]["contact"],
                    "hand": side,
                    "active": side in info["trailHands"],
                    "point": kind,
                }
                for k, col in entry.items():
                    if isinstance(col, list):
                        row.update({k + letter: round(x, 8) for letter, x in zip("XYZ", col)})
                    else:
                        row[k] = round(col, 8)
                movements.append(row)
            grip = report[clip][side]["grip"]["rawDelta"]
            tip = report[clip][side]["tip"]["rawDelta"]
            assert diff(grip, tip) < 5.0e-6, (clip, side, grip, tip)
        if clip in CLIPS:
            poses[clip] = (a, b, c)
            report[clip]["projected"] = {
                k: metrics(r, w) for k, r, w in [("old", old, a), ("raw", new, b), ("preview", new, c)]
            }
    with (dest / "contacts.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=movements[0].keys())
        writer.writeheader()
        writer.writerows(movements)
    put(
        dest / "contacts.json",
        {
            "clipHash": result["clipsSHA256"],
            "maxPythonToThreeMetres": maximum,
            "units": "m",
            "space": "+X left, +Y up, +Z forward. No actor or scene offset.",
            "markers": report,
        },
    )
    print("Verified markers", name, len(poses), result["clipsSHA256"], maximum, flush=True)
    return (old, new), poses, report


def key_sweep(folder, clipfile, dest):
    old, new = Rig(SOURCE), Rig(folder)
    lib = Binary(clipfile)
    rows = {}
    for a in lib.g["animations"]:
        name = a["name"]
        clip = a["extras"]
        last = round(clip["length"] * 30)
        lifts, errors = [], []
        for f in range(last + 1):
            keys = lib.keys(name, f)
            before, raw = old.fk(keys), new.fk(keys)
            preview, dy = grounded(old, new, before, raw)
            lifts.append(dy)
            for s in ["_l", "_r"]:
                th, kn, ank = [k + s for k in ["thigh", "shin", "foot"]]

                def advance(x, y, preview=preview):
                    return (preview[x] @ np.linalg.inv(new.rest[x]) @ np.r_[new.pos(y), 1])[:3]

                knee = advance(th, kn)
                ankle = advance(kn, ank)
                errors.extend([diff(knee, preview[kn][:3, 3]), diff(ankle, before[ank][:3, 3])])
        rows[name] = {
            "minLift": min(lifts),
            "maxLift": max(lifts),
            "samples": last + 1,
            "maxJointClosureError": max(errors),
        }
    assert max(v["maxJointClosureError"] for v in rows.values()) < 1.0e-5
    put(dest / "ik-keys.json", rows)
    return rows


if __name__ == "__main__":
    import sys

    from frame import NEXT

    f = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else NEXT
    for n in ["r3", "live"]:
        capture(f, n == "r3")
        key_sweep(f, (SOURCE if n == "r3" else HERE / "tested") / "warrior_clips.glb", CHECKS / n)
