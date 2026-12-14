from itertools import product
from math import radians

import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from contract_check import sha
from frame import CHECKS, HERE, NEXT, put, read
from rigio import Binary, Rig, unit
from strain import angular_slice, face_areas
from studio import collision


def axis_rotation(axis, degrees):
    return np.array(Matrix.Rotation(radians(degrees), 3, Vector(axis)), float)


def swivel(w, swivel_degrees, upper_roll, lower_roll, side="r"):
    start, bend, end = (w[n + "_" + side][:3, 3] for n in ("upper_arm", "forearm", "hand"))
    sweep = axis_rotation(unit(end - start), swivel_degrees)

    def ortho(mat):
        u, _, v = np.linalg.svd(mat)
        return u @ v

    change = {}
    for n, direction, origin, angle in [
        ("upper_arm", bend - start, start, upper_roll),
        ("forearm", end - bend, end, lower_roll),
    ]:
        q = ortho(sweep @ axis_rotation(unit(direction), angle))
        for label in [n + "_" + side, n + "_twist_" + side]:
            change[label] = w[label].copy()
            change[label][:3, :3] = q @ w[label][:3, :3]
            change[label][:3, 3] = origin + q @ (w[label][:3, 3] - origin)
    return {**w, **change}


def overlap(pts, faces):
    tree = BVHTree.FromPolygons(pts.tolist(), faces.tolist(), all_triangles=True)
    return sum(1 for i, j in tree.overlap(tree) if j > i and set(faces[i]).isdisjoint(faces[j]))


def options(rig, w, n, side="r", local_only=False):
    focus = rig.pos("forearm_r" if n == "potion" else "upper_arm_" + side)
    region = np.linalg.norm(rig.xyz - focus, axis=1) < (0.178 if n == "potion" else 0.225)
    ids, idx = np.unique(rig.faces[region[rig.faces].any(1)].ravel(), return_inverse=True)
    faces = idx.reshape(-1, 3)
    area = face_areas(rig.xyz[ids], faces)

    def score(angles):
        xyz = rig.deform(swivel(w, *angles, side=side), ids)
        scale = face_areas(xyz, faces) / area
        return float(min(scale)), float(np.quantile(scale, 0.01)), float(max(scale)), xyz

    params = product(range(-50, 51, 5), range(-65, 66, 5), [0] if n != "potion" else range(-60, 61, 10))
    ranking = sorted(params, key=lambda x: x[0] ** 2 * 1.5 + x[1] ** 2 + x[2] ** 2)
    best = float("inf")
    selected = None
    first = score((0, 0, 0))
    print(n, "region", len(faces), "original", first[:3], flush=True)
    for angles in ranking:
        cost = angles[0] ** 2 * 1.5 + angles[1] ** 2 + angles[2] ** 2
        if cost > best:
            break
        minimum, p1, high, pts = score(angles)
        if minimum < 0.07 or p1 < 0.12:
            continue
        penalty = (
            cost
            + (max(0, 0.25 - minimum) * 70) ** 2
            + (max(0, 0.44 - p1) * 42) ** 2
            + max(0, high - 2) ** 2 * 15
        )
        if penalty >= best or overlap(pts, faces):
            continue
        candidate = swivel(w, *angles, side=side)
        if not local_only and collision(rig, rig.deform(candidate)):
            continue
        best = penalty
        selected = {
            "angles": angles,
            "minArea": minimum,
            "p01": p1,
            "maxArea": high,
            "originalMin": first[0],
            "originalP01": first[1],
            "originalMax": first[2],
        }
        print(n, "recommend", selected, flush=True)
    return selected


def solve(folder=NEXT, base=CHECKS / "live"):
    rig = Rig(folder)
    source = HERE / "tested" / "warrior_clips.glb"
    lib = Binary(source)
    stats = read(base / "marker-intersections.json")
    rec = {"clipsSHA256": sha(source), "cases": {}}
    assert rec["clipsSHA256"] == read(base / "player.json")["clipsSHA256"]
    for n in stats:
        data = stats[n]
        if not data["new"] or not all(
            any(k in pair for k in ("upper_arm_r", "clavicle_r", "forearm_r", "upper_arm_twist_r"))
            for pair in data["new"]
        ):
            continue
        w = rig.fk(lib.keys(n, data["frame"]))
        r = options(rig, w, n)
        if r is None:
            print("No solution", n, flush=True)
            continue
        adjusted = swivel(w, *r["angles"])
        keys = angular_slice(rig, adjusted)["gltfLocal"]
        posed = lib.keys(n, data["frame"])
        for k in ["upper_arm_r", "forearm_r", "hand_r"]:
            posed[k]["rotation"] = keys[k]["rotation"]
        check = rig.fk(posed)
        assert np.max(abs(check["hand_r"] - w["hand_r"])) < 5e-6
        assert not collision(rig, rig.deform(check))
        r.update(
            frame=data["frame"],
            originalPairs=sum(data["new"].values()),
            currentPairs=0,
            maxHandFrameError=float(abs(check["hand_r"] - w["hand_r"]).max()),
            gripShift=float(
                np.linalg.norm(rig.socket(check, "hand_r")[:3, 3] - rig.socket(w, "hand_r")[:3, 3])
            ),
            rotations={k: keys[k]["rotation"] for k in ["upper_arm_r", "forearm_r", "hand_r"]},
        )
        rec["cases"][n] = r
    put(base / "arm-clearance.json", rec)
    return rec
