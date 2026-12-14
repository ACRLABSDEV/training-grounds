from math import pi

import numpy as np
from mathutils import Matrix
from pose import cases, exercise, neutral

from balance import guard, plan
from frame import OUT, SOURCE, put
from rigio import Binary, Rig
from studio import collision


def face_areas(points, faces):
    x, y, z = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
    return np.linalg.norm(np.cross(y - x, z - x), axis=1) / 2


def bands(rig):
    for label, groups in [
        ("lumbar", ["spine_01", "spine_02"]),
        ("thoracic", ["spine_03", "spine_04"]),
        ("neck", ["neck", "head"]),
        ("leftShoulder", ["clavicle_l", "upper_arm_l"]),
        ("rightShoulder", ["clavicle_r", "upper_arm_r"]),
        ("hips", ["hips", "thigh_l", "thigh_r"]),
        ("knees", ["shin_l", "shin_r", "thigh_twist"]),
        ("wrists", ["hand", "forearm_twist"]),
    ]:
        yield label, rig.mask(*groups)[rig.faces].sum(1) >= 2


def strain(rig, world, points, rest_area, regions):
    rel = np.stack([world[k] for k in rig.order]) @ rig.inv
    grad = sum(rig.weights[:, slot, None, None] * rel[rig.ids[:, slot], :3, :3] for slot in range(4))
    volume = np.linalg.det(grad)[rig.faces].min(1)
    area = face_areas(points, rig.faces) / rest_area
    assert np.isfinite(area).all() and np.isfinite(volume).all()
    return {
        label: {
            "minimum": float(np.min(area[m])),
            "p01": float(np.quantile(area[m], 0.01)),
            "median": float(np.median(area[m])),
            "p99": float(np.quantile(area[m], 0.99)),
            "maximum": float(np.max(area[m])),
            "minBlendDeterminant": float(np.min(volume[m])),
            "triangles": int(m.sum()),
        }
        for label, m in regions.items()
    }


def skeleton_world(rig):
    c = Matrix.Rotation(-pi / 2, 4, "X")
    return {b.name: np.array(c @ b.matrix) for b in rig.pose.bones}


def angular_slice(rig, world):
    local = {}
    radians = {}
    error = 0.0
    for n, data in rig.b.items():
        parent = data["parent"]
        m = world[n] if not parent else np.linalg.inv(world[parent]) @ world[n]
        q = Matrix(m[:3, :3]).to_quaternion()
        val = [q.x, q.y, q.z, q.w]
        local[n] = {"rotation": val}
        if n == "hips":
            local[n]["translation"] = m[:3, 3].tolist()
        c = world[n][:3, :3] @ np.linalg.inv(rig.rest[n][:3, :3])
        cp = world[parent][:3, :3] @ np.linalg.inv(rig.rest[parent][:3, :3]) if parent else np.eye(3)
        radians[n] = [round(float(np.degrees(k)), 5) for k in Matrix(cp.T @ c).to_euler("XYZ")]
    test = rig.fk(local)
    error = max(float(np.abs(test[n] - world[n]).max()) for n in rig.b)
    assert error < 0.00001, error
    return {"gltfLocal": local, "equivalentXYZDegrees": radians, "roundTripError": error}


def save_plan(folder, rig, rev, deep):
    g = guard(rig, rev, deep)
    a, s, legs = plan(rig, rev, deep)
    stance = {k[1:]: {"ankle": v[0].tolist(), "pole": v[1].tolist(), "footYaw": -5} for k, v in legs.items()}
    put(
        folder / ("deep.json" if deep else "guard.json"),
        dict(
            axes="Model rest axes. Right-handed degrees. Postmultiply each listed delta onto the parent deformation in listed order.",
            space="gltfLocal gives absolute parent-local keys. Quaternion XYZW. equivalentXYZDegrees is the same model basis delta as Rz Ry Rx.",
            hipsOffset=s,
            rotations=a,
            legIK=stance,
            **angular_slice(rig, g),
        ),
    )


def hunch(folder, rev, proof, n=12):
    rig = Rig(folder)
    regions = dict(bands(rig))
    area = face_areas(rig.xyz, rig.faces)
    assert min(area) > 1.0e-12
    notes = []
    for deep in [False, True]:
        save_plan(proof, rig, rev, deep)
        for step in range(n + 1):
            u = step / n
            w = guard(rig, rev, deep, u)
            pts = rig.deform(w)
            pairs = collision(rig, pts)
            gaze = w["head"][:3, :3] @ np.linalg.inv(rig.rest["head"][:3, :3]) @ np.array([0, 0, 1])
            foot = rig.mask("foot", "toe")
            entry = {
                "fraction": u,
                "deep": deep,
                "intersections": pairs,
                "forward": gaze.tolist(),
                "lowestFootY": float(pts[foot, 1].min()),
                "regions": strain(rig, w, pts, area, regions),
            }
            notes.append(entry)
            if pairs:
                print("Hunch", deep, "at", u, "overlaps", pairs, flush=True)
    put(proof / "hunch.json", notes)
    print("Hunch samples", len(notes), "with overlap", sum(bool(n["intersections"]) for n in notes), flush=True)
    return notes


def joint_cases(folder, armature, proof, steps=5, draw=None):
    rig = Rig(folder)
    notes = []
    for key, label, angle, hint, center, az, height, targets in cases:
        for mirror in [False, True]:
            for i in range(1, steps + 1):
                t = i / steps
                exercise(armature, key, t, mirror)
                w = skeleton_world(armature)
                xyz = rig.deform(w)
                pairs = collision(rig, xyz)
                if pairs:
                    print("Exercise", key, mirror, t, pairs, flush=True)
                notes.append(
                    {"key": key, "mirrored": mirror, "fraction": t, "range": angle, "intersections": pairs}
                )
                if draw and not mirror and i in [1, steps]:
                    draw(key, label, angle, hint, center, az, height, targets, i == steps, w, xyz)
    neutral(armature)
    put(proof / "joint-sweep.json", notes)
    print("Joint samples", len(notes), "with overlap", sum(bool(n["intersections"]) for n in notes), flush=True)
    return notes


def clip_collisions(folder, proof, path=OUT / "warrior_clips.glb"):
    old, new = Rig(SOURCE), Rig(folder)
    library = Binary(path)
    results = {}
    for a in library.g["animations"]:
        clip = a["name"]
        f = round(a["extras"]["markers"]["contact"] * 30)
        k = library.keys(clip, f)
        results[clip] = {"frame": f}
        for name, r in [("old", old), ("new", new)]:
            points = r.deform(r.fk(k))
            pairs = collision(r, points)
            results[clip][name] = pairs
            if pairs:
                print("Marker", clip, f, name, "intersections", pairs, flush=True)
    put(proof / "marker-intersections.json", results)
    return results
