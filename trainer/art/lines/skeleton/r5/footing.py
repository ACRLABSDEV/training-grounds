from collections import Counter
import hashlib
import itertools
import json
import math
from pathlib import Path
import re
import sys


def screen(camera, point):
    x, y, z = camera["direction"]
    norm = math.hypot(x, z)
    side = (-z/norm, 0, x/norm)
    up = (-x*y/norm, norm, -z*y/norm)
    eye = [a-b for a, b in zip(point, camera["position"])]
    dot = lambda axis: sum(a*b for a, b in zip(eye, axis))
    scale = 1117 / (2*math.tan(math.radians(camera["fov"])/2)*dot((x, y, z)))
    return [864+scale*dot(side), 558.5-scale*dot(up)]


def plant(frames, side, start, end):
    selected = [frame for frame in frames if start-1e-7 <= frame["time"] <= end+1e-7]
    if len(selected) < 2:
        return
    xyz = [frame["bones"]["toes_"+side] for frame in selected]
    pairs = list(itertools.combinations(range(len(xyz)), 2))
    error = lambda pair: math.dist(xyz[pair[0]], xyz[pair[1]])
    worst = max(pairs, key=error)
    fixed = [screen(selected[0]["camera"], p) for p in xyz]
    return dict(side=side, interval=[start, end], instants=[s["time"] for s in selected], metres=xyz,
                pairwiseMm=1000*error(worst), pairwiseTimes=[selected[k]["time"] for k in worst],
                fixedCameraPx=max(math.dist(fixed[i], fixed[j]) for i, j in pairs))


def bearing(scene):
    bones = scene["bones"]
    pelvis, neck, head = (bones[k] for k in ("hips", "neck", "head"))
    height = scene["sockets"]["head_top"][1] - scene["player"]["position"]["y"]
    forward = lambda a, b: a[2]-b[2]
    return dict(headTop=height, hipHeight=pelvis[1], neckAheadOfPelvis=forward(pelvis, neck),
                headAheadOfPelvis=forward(pelvis, head),
                leanDegrees=math.degrees(math.atan2(forward(pelvis, neck), neck[1]-pelvis[1])),
                wristDrop={s: bones["upper_arm_"+s][1]-bones["hand_"+s][1] for s in "lr"},
                wristAheadOfHip={s: forward(pelvis, bones["hand_"+s]) for s in "lr"})


def read_log(path):
    shots, frames = {}, {}
    for line in path.read_text().splitlines():
        if not line.startswith("{"):
            continue
        row = json.loads(line)
        if "samples" in row:
            records = [sample["scene"] for sample in row["samples"] if "scene" in sample]
            if records:
                assert len(records) == len(row["samples"])
                frames[row["step"]["prefix"]] = records
        elif isinstance(row.get("value"), dict) and "name" in row["value"]:
            item = row["value"]
            shots[item["name"]] = item
    return shots, frames


def main(name):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
        raise SystemExit("Expected frozen build name")
    root = Path(__file__).resolve().parents[4] / "gauntlet/rounds/r5"
    frozen = root / name
    source = root / "stage" / name / "drive.log"
    metadata = json.loads((frozen / "freeze.json").read_text())
    manifest = (frozen / "dist/assets/manifest.json").read_bytes()
    assert hashlib.sha256(manifest).hexdigest() == metadata["outputs"]["dist/assets/manifest.json"]
    gaits = json.loads(manifest)["assets"]["warriorLocomotion"]["clips"]
    shots, frames = read_log(source)
    inputs = {k: v for k, v in metadata["inputs"].items() if "scene/animation" in k and ".test." not in k}
    result = dict(freeze=name, source=inputs, driveHash=hashlib.sha256(source.read_bytes()).hexdigest(),
                  locomotion=metadata["outputs"]["dist/assets/warrior_locomotion.glb"], traces={})
    result["frames"] = {label: len(block) for label, block in frames.items()}
    result["clips"] = len(gaits) + len(json.loads(manifest)["assets"]["warriorClips"]["clips"])
    for block in frames.values():
        assert all(not q["standIn"] and len(q["bones"]) == 74 and len(q["clips"]) == result["clips"] for q in block)
    result["shots"] = len(shots)
    result["glError"] = {k: v["stats"]["glError"] for k, v in shots.items() if "glError" in v.get("stats", {})}
    assert not any(result["glError"].values())
    for sample in shots.values():
        scene = sample["scene"]
        assert not scene["standIn"] and len(scene["bones"]) == 74 and len(scene["clips"]) == result["clips"]
    if "play2x_idle_combat_050" in shots:
        result["bearing"] = bearing(shots["play2x_idle_combat_050"]["scene"])
    for label in ("attack_D", "attack_A"):
        if label not in frames:
            continue
        block = frames[label]
        report = result.setdefault("transitions", {})[label] = dict(times=[s["time"] for s in block])
        for side in "lr":
            path = [s["bones"]["toes_"+side] for s in block]
            report[side] = dict(metres=path, stepMm=[1000*math.dist(a, b) for a, b in itertools.pairwise(path)])
    if "attack_D" in frames and "attack_A" in frames:
        block = frames["attack_D"][-1:] + frames["attack_A"]
        phase_hit = next((q for row in block[1:] for q in row["footfalls"] if q["side"] == "r"), None)
        reversal = result["reversal"] = dict(first=block[0]["time"], marker=phase_hit, steps=[])
        if phase_hit:
            spec = gaits[phase_hit["gait"]]
            start = phase_hit["time"] - spec["markers"]["foot_r"][0]
            reversal["inferredFirstPhase"] = ((block[0]["time"] - start) / spec["duration"]) % 1
        for before, after in itertools.pairwise(block):
            step = dict(times=[before["time"], after["time"]])
            for side in "lr":
                a, b = [q["bones"]["toes_"+side] for q in (before, after)]
                camera = before["camera"]
                step[side] = dict(deltaMm=[1000*(y-x) for x, y in zip(a, b)], distanceMm=1000*math.dist(a, b),
                                  fixedCameraPx=math.dist(screen(camera, a), screen(camera, b)))
            reversal["steps"].append(step)
    for label in ("charge", "intercept", "run", "strafe", "side"):
        if label not in frames:
            continue
        rows = frames[label] + frames.get(label+"_tail", [])
        dash = label in ("charge", "intercept")
        if dash:
            shot = shots[label+"_0000"]
            rows = [shot["scene"]] + rows
            travel = shot["state"]["travel"]
            gait = label
            start = travel["start"]
            duration = travel["duration"]
        else:
            events = [event for frame in rows for event in frame["footfalls"]]
            gait = Counter(event["gait"] for event in events).most_common(1)[0][0]
            duration = gaits[gait]["duration"]
            first = next(event for event in events if event["gait"] == gait and event["side"] == "r")
            start = first["time"]-gaits[gait]["markers"]["foot_"+first["side"]][0]
            phase = lambda q: (q["time"]-start-gaits[gait]["markers"]["foot_"+q["side"]][0])/duration
            assert all(abs(phase(q)-round(phase(q))) < 1e-5
                       for q in events if q["time"] >= first["time"] and q["gait"] == gait), "Variable gait speed"
            while start > rows[0]["time"]:
                start -= duration
        assert all(len(s["bones"]) == 74 and not s["standIn"] for s in rows)
        windows = []
        spec = gaits[gait]
        assert abs(duration-spec["duration"]) < 1.e-6, "Retime the plant windows for a different dash duration"
        while start < rows[-1]["time"]:
            for side in "lr":
                for a, b in spec["plantWindows"]["foot_"+side]:
                    sample = plant(rows, side, start+a, start+b)
                    if sample:
                        windows.append(sample)
            if dash:
                break
            start += duration
        windows.sort(key=lambda w: w["interval"][0])
        result["traces"][label] = dict(gait=gait, windows=windows)
        if not dash:
            result["traces"][label]["phaseAnchor"] = first
        print(label, gait, [(q["side"], len(q["instants"]), round(q["pairwiseMm"], 5), round(q["fixedCameraPx"], 3)) for q in windows])
    assert result["traces"]
    output = root / "skeleton" / name
    output.mkdir(exist_ok=True)
    (output / "footing.json").write_text(json.dumps(result, indent=2)+"\n")


if __name__ == "__main__":
    main(sys.argv[1])
