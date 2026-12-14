from math import dist, pi

import numpy as np

from balance import YAW, gaps, project, staged_guard
from contract_check import decode, sha
from frame import CHECKS, NEXT, OUT, SOURCE, put
from rigio import Rig


def ray(points, faces, origin, dirn):
    a, b, c = points[faces].transpose(1, 0, 2)
    edge, other = b - a, c - a
    v = np.cross(dirn, other)

    def dot(u, v):
        return np.sum(u * v, axis=1)

    det = dot(edge, v)
    inv = np.divide(1.0, det, where=abs(det) > 1e-12, out=np.zeros(len(det)))
    s = origin - a
    q = np.cross(s, edge)
    u = dot(s, v) * inv
    w = dot(q, dirn) * inv
    depth = dot(other, q) * inv
    good = (u >= -1e-8) & (w >= -1e-8) & (u + w <= 1 + 1e-8) & (inv != 0)
    return sorted({float(x) for x in np.round(depth[good], 6)})


def clearances(rig, w):
    points = rig.deform(w)
    hair = rig.mask("braid")
    out = {}
    for n in ["back", "head_top", "hip_l", "hip_r"]:
        frame = rig.socket(w, n)
        origin = frame[:3, 3]
        axis = frame[:3, 1 if n == "head_top" else 2]
        body = ray(points, rig.faces[~hair[rig.faces].any(1)], origin, axis)
        entry = {"nearestSkin": min(body, key=abs) if body else None}
        if n == "back":
            braid = ray(points, rig.faces[hair[rig.faces].all(1)], origin, axis)
            entry["nearestBraid"] = min(braid, key=abs) if braid else None
        out[n] = entry
    return out


def profile(rig):
    j = rig.b
    p = rig.spec["proportions"]

    def length(n):
        return dist(j[n]["head"], j[n]["tail"])

    z = rig.xyz
    head = rig.mask("head", "jaw")
    torso = rig.mask("spine_02", "spine_03", "spine_04")
    pelvis = rig.mask("hips")
    wrist = j["hand_l"]["head"]
    finger = j["middle_03_l"]["tail"]
    return {
        "height": rig.h,
        "skinnedHeight": np.ptp(z[:, 1]),
        "hipHeight": p["hipHeight"],
        "kneeHeight": j["shin_l"]["head"][1],
        "shoulderHeight": p["shoulderHeight"],
        "shoulderJointSpan": p["shoulderJointSpan"],
        "hipJointSpan": p["hipJointSpan"],
        "ankleSpan": p["ankleSpan"],
        "headBone": length("head"),
        "skullAndJaw": np.ptp(z[head, 1]),
        "torso": np.ptp(z[torso, 0]),
        "hipSkin": np.ptp(z[pelvis, 0]),
        "neck": length("neck"),
        "spine": sum(length(f"spine_0{i}") for i in range(1, 5)),
        "thigh": length("thigh_l"),
        "shin": length("shin_l"),
        "bothLegBones": length("thigh_l") + length("shin_l"),
        "upperArm": length("upper_arm_l"),
        "forearm": length("forearm_l"),
        "bothArmBones": length("upper_arm_l") + length("forearm_l"),
        "wristY": wrist[1],
        "middleEndY": finger[1],
        "wristToMiddleEnd": dist(wrist, finger),
        "headBaseForward": p["headBaseForwardOfHips"],
    }


def captured_bounds(file, selected):
    g = decode(file)
    meshes = {}
    for m in g["meshes"]:
        if m["name"] not in selected:
            continue
        assert all(
            not set(n).intersection(("translation", "rotation", "scale", "matrix"))
            for n in g["nodes"]
            if n.get("mesh") == g["meshes"].index(m)
        )
        arrays = [g["accessors"][p["attributes"]["POSITION"]] for p in m["primitives"]]
        lower = np.min([a["min"] for a in arrays], 0)
        upper = np.max([a["max"] for a in arrays], 0)
        meshes[m["name"]] = {"min": lower.tolist(), "max": upper.tolist(), "span": (upper - lower).tolist()}
    assert set(meshes) == set(selected)
    return {"sha256": sha(file), "meshes": meshes}


def measurements(new=NEXT, include_live=True):
    old, fresh = Rig(SOURCE), Rig(new)
    dims = {}
    for label, rig in [("R3", old), ("R4", fresh)]:
        d = profile(rig)
        dims[label] = {
            "metres": d,
            "fractions": {k: v / rig.h for k, v in d.items()},
            "heads": rig.h / d["skullAndJaw"],
            "mountsAtRest": clearances(rig, rig.rest),
        }
    dims["R4"]["mountsInGuard"] = clearances(fresh, staged_guard(fresh))
    dims["R4"]["mountsInDeepGuard"] = clearances(fresh, staged_guard(fresh, True))
    dims["R4"]["cameraSweep"] = {}
    w = staged_guard(fresh)
    points = fresh.deform(w)
    for deg in [-24, -12, 0, 12, 23.77775, 36]:
        yaw = YAW if deg == 23.77775 else deg * pi / 180
        xy = project(points, fresh.h, yaw)
        width, height = np.ptp(xy, axis=0)
        dims["R4"]["cameraSweep"][str(deg)] = {
            "heightPx": height,
            "widthPx": width,
            "HW": height / width,
            "handLegGapPx": gaps(fresh, w, yaw),
        }
    d = fresh.spec["proportions"]
    budget = d["helmetRiseBudget"]
    dims["R4"]["plannedHeads"] = (fresh.h + budget) / (budget + d["chinToCrownTarget"])
    dims["socketDelta"] = {
        k: (np.array(s["position"]) - old.spec["sockets"][k]["position"]).round(9).tolist()
        for k, s in fresh.spec["sockets"].items()
    }
    dims["mountDistances"] = (
        "Metres from the socket. Positive outward. For the crown, positive along socket up. Rim thickness and cloth not modelled."
    )
    put(CHECKS / "dimensions.json", dims)
    if include_live:
        layer = captured_bounds(OUT / "warrior_body.glb", ["Reef_torso", "Reef_head", "Reef_hips"])
        apparel = captured_bounds(OUT / "warrior_armor.glb", ["armor_head", "armor_shoulder"])
        put(CHECKS / "external-fit.json", {"body": layer, "armorAtCheck": apparel})
    return dims


if __name__ == "__main__":
    measurements()
