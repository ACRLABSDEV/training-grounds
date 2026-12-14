import numpy as np

from arm_check import axis_rotation, options, swivel
from balance import grounded
from contract_check import sha
from frame import CHECKS, HERE, NEXT, SOURCE, put, read
from rigio import Binary, Rig
from strain import angular_slice
from studio import collision


def slide_foot(old, new, a, b, delta):
    desired = {name: m.copy() for name, m in a.items()}
    for n, m in desired.items():
        if n.endswith("_r") and (n.startswith("toe") or n == "foot_r"):
            m[:3, 3] += delta
    return grounded(old, new, desired, b)[0]


def skin(new, w):
    return new.fk(angular_slice(new, w)["gltfLocal"])


def shift_head(rig, w, base, axis, degrees):
    joint = w[base]
    origin = joint[:3, 3]
    rot = joint[:3, :3] @ np.linalg.inv(rig.rest[base][:3, :3])
    tilt = axis_rotation(rot[:, axis], degrees)
    change = {}
    for n in ("head", "jaw", "braid_01", "braid_02", "braid_03", "braid_04", "neck"):
        if n == "neck" and base == "head":
            continue
        m = w[n].copy()
        if base == "neck" and n != "neck":
            m[:3, 3] += (tilt - np.eye(3)) @ (w["head"][:3, 3] - origin)
        else:
            m[:3, 3] = origin + tilt @ (m[:3, 3] - origin)
            m[:3, :3] = tilt @ m[:3, :3]
        change[n] = m
    return {**w, **change}


def clear(rig, adjusted, sample):
    pose = skin(rig, adjusted)
    if not collision(rig, rig.deform(pose)):
        return pose
    for degrees in (4, 8, 12, 16, 20):
        for base, axis in [("neck", 2), ("neck", 0), ("head", 2), ("head", 1), ("head", 0)]:
            for sign in (-1, 1):
                pose = skin(rig, shift_head(rig, adjusted, base, axis, degrees * sign))
                if not collision(rig, rig.deform(pose)):
                    sample["additionalRotation"] = [base, "XYZ"[axis], degrees * sign]
                    return pose


def inspect():
    src = HERE / "tested/warrior_clips.glb"
    record = read(CHECKS / "live/motion.json")
    assert sha(src) == record["clipHash"]
    lib = Binary(src)
    old, new = Rig(SOURCE), Rig(NEXT)
    stats = []
    for entry in record["samples"]:
        if not entry["preview"]["crossings"]:
            continue
        name, f = entry["clip"], entry["frame"]
        keys = lib.keys(name, f)
        a, b = old.fk(keys), new.fk(keys)
        w, lift = grounded(old, new, a, b)
        sample = {
            "clip": name,
            "frame": f,
            "lift": lift,
            "pairs": sum(entry["preview"]["crossings"].values()),
        }
        stats.append(sample)
        tested = None
        if name == "whirlwind":
            meta = next(a["extras"] for a in lib.g["animations"] if a["name"] == name)
            assert not any(u <= f / 30 <= v for u, v in meta["plantWindows"]["foot_r"])
            assert any(u <= f / 30 <= v for u, v in meta["plantWindows"]["foot_l"])
            ray = a["foot_r"][:3, 3] - a["foot_l"][:3, 3]
            ray[1] = 0.0
            ray /= np.linalg.norm(ray)
            for mm in range(5, 305, 5):
                delta = ray * mm / 1000
                candidate = skin(new, slide_foot(old, new, a, b, delta))
                if not collision(new, new.deform(candidate)):
                    sample["rightAnkleOffsetM"] = delta.tolist()
                    tested = candidate
                    break
        else:
            choice = options(new, w, name, local_only=True)
            if choice:
                sample["shoulder"] = choice
                tested = clear(new, swivel(w, *choice["angles"]), sample)
        if tested:
            pairs = collision(new, new.deform(tested))
            sample["afterPairs"] = sum(pairs.values())
            sample["maxHandDriftM"] = max(
                np.linalg.norm(new.socket(tested, "hand_" + s)[:3, 3] - new.socket(w, "hand_" + s)[:3, 3])
                for s in "rl"
            )
            sample["maxPlantDriftM"] = max(
                np.linalg.norm(tested["toes_" + s][:3, 3] - a["toes_" + s][:3, 3])
                for s in ("l" if name == "whirlwind" else "rl")
            )
        print(
            "Recovery",
            name,
            f,
            sample.get("afterPairs"),
            sample.get("shoulder", {}).get("angles"),
            sample.get("rightAnkleOffsetM"),
            sample.get("additionalRotation"),
            flush=True,
        )
    put(
        CHECKS / "live/recovery-clearance.json",
        {
            "clipHash": record["clipHash"],
            "samples": stats,
            "scope": "Discrete diagnostics after grounding, before arm re-aiming. Angle order is elbow swivel, upper axial roll and lower axial roll. Additional rotations are in degrees about posed model axes. Neck rotation is countered at the head. The moving right foot shifts away from the left in XZ, in 5 mm steps preserving orientation. Each sample is independent.",
        },
    )


def touched(rig, points):
    from mathutils.bvhtree import BVHTree

    tree = BVHTree.FromPolygons(points.tolist(), rig.faces.tolist(), all_triangles=True)
    pairs = [(a, b) for a, b in tree.overlap(tree) if a < b and set(rig.faces[a]).isdisjoint(rig.faces[b])]
    return len(pairs), np.unique(rig.faces[np.asarray(pairs)].ravel())


def pressure(material):
    from math import cos, radians, sin
    from pathlib import Path
    from tempfile import TemporaryDirectory

    from boards import bold, faint, jade, mono, panel, white

    from folios import CLOUD, GOLD, Page
    from studio import render, skin_mesh, start, update

    data = read(CHECKS / "live/recovery-clearance.json")
    src = HERE / "tested/warrior_clips.glb"
    assert sha(src) == data["clipHash"]
    library = Binary(src)
    old, new = Rig(SOURCE), Rig(NEXT)
    cases = [
        (
            "attack_mh",
            18,
            [-0.30, 2.10, 0.03],
            -64,
            0.71,
            [0.66, 1.87, 0.34],
            14,
            -7,
            0.90,
            "Right armpit",
            "Elbow plane −10°, upper roll −15°",
        ),
        (
            "execute",
            10,
            [-0.25, 2.253, 0.09],
            -64,
            0.90,
            [0.81, 1.62, 0.39],
            3,
            6,
            1.03,
            "Arm against head",
            "Elbow −20°, roll −20°, neck −16° with head compensation",
        ),
        (
            "whirlwind",
            12,
            [0, 0.167, 0.01],
            0,
            1.01,
            [0, 0.275, -0.439],
            6,
            20,
            1.09,
            "Right swing step",
            "Right ankle 170 mm outward in the horizontal plane",
        ),
    ]
    page = Page(
        2100,
        2246,
        "12    /    SKIN CHECK",
        "Where the recovery folds",
        "The dots project both sides of each intersection through the surface. All three columns use the staged proxy.",
    )
    for i, text in enumerate(["BIND    /    AFFECTED PATCHES", "AFTER LEG SOLVE", "SEPARATE CLEARANCE TEST"]):
        page.text(48 + i * 675, 246, text, 23, jade, mono)
    start()
    ob = skin_mesh(new, new.xyz, material)
    with TemporaryDirectory(dir=CHECKS) as wd:
        for j, (name, frame, rest, az, rh, centre, yaw, elev, height, label, action) in enumerate(cases):
            rec = next(v for v in data["samples"] if v["frame"] == frame and v["clip"] == name)
            assert rec["afterPairs"] == 0
            local = library.keys(name, frame)
            a, b = old.fk(local), new.fk(local)
            pose, _ = grounded(old, new, a, b)
            if name == "whirlwind":
                fixed = slide_foot(old, new, a, b, rec["rightAnkleOffsetM"])
            else:
                fixed = swivel(pose, *rec["shoulder"]["angles"])
                if "additionalRotation" in rec:
                    origin, axis, v = rec["additionalRotation"]
                    fixed = shift_head(new, fixed, origin, "XYZ".index(axis), v)
            pts = new.deform(pose)
            solved = new.deform(skin(new, fixed))
            count, ids = touched(new, pts)
            assert count == rec["pairs"] and not collision(new, solved)
            y = 319 + j * 620
            page.text(48, y - 20, f"{name}   f{frame}", 29, white, bold)
            page.text(386, y - 20, label, 24, CLOUD)
            page.text(733, y - 20, str(count) + "  /  intersecting pairs", 23, GOLD, mono)
            page.text(1398, y - 20, action, 22, jade)
            for col, (p, target, angle, tilt, ph) in enumerate(
                [
                    (new.xyz, rest, az, 7, rh),
                    (pts, centre, yaw, elev, height),
                    (solved, centre, yaw, elev, height),
                ]
            ):
                update(ob, p)
                x = 48 + 675 * col
                path = Path(wd) / f"skin{j}-{col}.png"
                render(path, 650, 540, target, angle, tilt, ph, samples=8)
                page.box(x, y, x + 650, y + 540, panel)
                page.image(path, x, y)
                if col == 2:
                    continue
                u, v = map(radians, (angle, tilt))
                right = np.array([cos(u), 0, -sin(u)])
                up = np.array([-sin(u) * sin(v), cos(v), -cos(u) * sin(v)])
                offset = (p[ids] - target) @ np.stack([right, -up], axis=1) * (540 / ph)
                marks = np.unique(np.rint(offset / 4).astype(int), axis=0) * 4
                for dx, dy in marks:
                    if abs(dx) < 320 and abs(dy) < 265:
                        page.dot(x + 325 + dx, y + 270 + dy, 3, "#ff7754", "#561f26", 1)
        page.text(
            48,
            2160,
            "The last column clears these isolated poses while keeping the grips and planted feet. The transitions still need animation work.",
            24,
            faint,
        )
        page.foot(
            "Orange marks show the involved vertices, including hidden ones. Patches can overlap in projection.",
            "RECOVERY   /   12",
        )
        page.finish("recovery")
