from math import cos, pi, radians, sin, sqrt, tan

import numpy as np

from rigio import align, turn, unit

PITCH, YAW = 0.3855, 0.415


def link(a, b, c, origin, target, pole):
    length_1, length_2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
    d = np.linalg.norm(target - origin)
    direction = (target - origin) / d
    proj = (d * d + length_1 * length_1 - length_2 * length_2) / (2 * d)
    assert abs(length_1 - length_2) < d < length_1 + length_2
    normal = unit(pole - direction.dot(pole) * direction)
    bend = origin + direction * proj + normal * sqrt(length_1 * length_1 - proj * proj)
    return align(b - a, bend - origin), align(c - b, target - bend)


def multiply(rotations, t=1):
    transform = np.eye(3)
    for axis, degrees in rotations:
        transform = transform @ turn(axis, degrees * t)
    return transform


def pose(rig, angles, shift, legs=None, t=1):
    o = rig.pos
    result = {}
    rot = {None: np.eye(3)}
    absolute = {}
    for n, b in rig.b.items():
        p = b["parent"]
        r = rot[p]
        v = o(n) if not p else result[p][:3, 3] + r @ (o(n) - o(p))
        if n == "hips":
            v = v + np.array(shift) * t
        if n.startswith("thigh_") and "twist" not in n and legs is not None:
            s = n[-2:]
            shin, foot = "shin" + s, "foot" + s
            position, pole, foot_rot = legs[s]
            dest = (1 - t) * o(foot) + t * position
            axis = o(foot) - o(n)
            bend = o(shin) - o(n)
            startpole = unit(bend - (axis @ bend) * axis / (axis @ axis))
            normal = (1 - t) * startpole + t * unit(pole)
            absolute[n], absolute[shin] = link(o(n), o(shin), o(foot), v, dest, normal)
            absolute[foot] = foot_rot
        rot[n] = absolute.get(n, r @ multiply(angles.get(n, []), t))
        m = np.eye(4)
        m[:3, 3] = v
        m[:3, :3] = rot[n] @ rig.rest[n][:3, :3]
        result[n] = m
    return result


def plan(rig, rev=3, deep=False, t=1):
    values = {
        1: ([5, 4, 5, 6, 5, -14, -11], 0.12, 0.056, 0.20, 10, -3, -15, -9, -9, -4),
        2: ([8, 8, 8, 9, 8, -23, -18], 0.20, 0.092, 0.245, 12, -3, -5, 2, -7, -6),
        3: ([7, 6, 7, 8, 7, -20, -15], 0.17, 0.071, 0.215, 13, -3, 4, 3, -3, -5),
    }
    chain, back, drop, stagger, protract, depress, swing, bend, fan, curl = values[min(3, rev)]
    if deep:
        chain, back, drop = [10, 8, 9, 10, 9, -26, -20], 0.223, 0.118
    pitch = sum(chain[:5])
    angles = dict(
        zip(["hips", "spine_01", "spine_02", "spine_03", "spine_04", "neck", "head"], [[("x", a)] for a in chain])
    )
    angles["braid_01"] = [("x", pitch * {1: 0.76, 2: 0.29, 3: 0.49}[min(rev, 3)])]
    angles["braid_02"] = [("x", pitch * {1: 0.22, 2: 0.08, 3: 0.145}[min(rev, 3)])]
    angles["braid_03"] = [("x", -pitch * {1: 0.22, 2: 0.08, 3: 0.145}[min(rev, 3)])]
    legs = {}
    for s, k in [("_l", 1), ("_r", -1)]:
        sign = k
        angles["clavicle" + s] = [("y", -k * protract), ("z", k * depress)]
        angles["upper_arm" + s] = [("x", -pitch - 5 - k * 4), ("z", k * swing)]
        angles["forearm" + s] = [("z", k * fan), ("x", bend - 4 * k)]
        angles["hand" + s] = [("z", k * curl), ("x", 10)]
        if rev >= 4:
            angles["clavicle" + s] = [("y", -16 if k == 1 else 11), ("z", -1 if k == 1 else 5)]
            angles["upper_arm" + s] = [("x", -pitch - (8 if k == 1 else 1)), ("z", 5 if k == 1 else -6)]
            angles["forearm" + s] = [("z", -3 if k == 1 else 1), ("x", -6 if k == 1 else 8)]
            angles["hand" + s] = [("z", -6 * k), ("x", 14 if k == 1 else 5)]
        for digit in ["index", "middle", "ring"]:
            for j, angle in enumerate([64, 68, 42] if rev == 1 else [59, 54, 38], 1):
                angles[f"{digit}_0{j}" + s] = [("x", -16.26), ("z", -k * angle), ("x", 16.26)]
        for j, angle in enumerate([-19, 4, 8], 1):
            angles[f"thumb_0{j}" + s] = [("z", -k * [17, 1, -12][j - 1]), ("x", angle)]
        foot = rig.pos("foot" + s).copy()
        foot[0] = sign * 0.287
        foot[2] += sign * stagger - 0.035
        legs[s] = foot, np.array([0.24 * sign, 0.0, 1]), turn("y", -5 * t)
    if rev >= 4:
        angles["spine_04"] += [("y", -5)]
        angles["neck"].insert(0, ("y", 5))
        angles["braid_01"] = [("x", pitch * 0.53)]
        angles["braid_02"] = [("x", pitch * 0.16)]
        angles["braid_03"] = [("x", -pitch * 0.25)]
        angles["braid_04"] = [("x", -pitch * 0.10)]
    return angles, [0, -drop, -back], legs


def guard(rig, rev=3, deep=False, t=1):
    return pose(rig, *plan(rig, rev, deep, t), t=t)


def grounded(old, new, a, b):
    lift = new.pos("hips")[1] - old.pos("hips")[1]
    for s in ["_r", "_l"]:
        th, kn, ank = [u + s for u in ["thigh", "shin", "foot"]]
        maxreach = sum(np.linalg.norm(new.pos(n) - new.pos(m)) for n, m in [(th, kn), (kn, ank)]) - 0.004
        delta = b[th][:3, 3] - a[ank][:3, 3]
        limit = sqrt(maxreach**2 - delta[0] ** 2 - delta[2] ** 2) - delta[1]
        lift = min(lift, limit)
    result = {n: m.copy() for n, m in b.items()}
    for n in new.b:
        if n != "root":
            result[n][1, 3] += lift
    for s in ["_r", "_l"]:
        th, kn, ank = [u + s for u in ["thigh", "shin", "foot"]]
        origin, target = result[th][:3, 3], a[ank][:3, 3]
        axis = unit(a[ank][:3, 3] - a[th][:3, 3])
        midpoint = a[kn][:3, 3] - a[th][:3, 3]
        pole = midpoint - axis.dot(midpoint) * axis
        qa, qb = link(new.pos(th), new.pos(kn), new.pos(ank), origin, target, pole)
        bend = origin + qa @ (new.pos(kn) - new.pos(th))
        for n, start, q in [(th, origin, qa), (kn, bend, qb)]:
            ref = b[n][:3, :3] @ np.linalg.inv(new.rest[n][:3, :3])
            delta = align(ref @ (new.pos(new_end(n, s)) - new.pos(n)), q @ (new.pos(new_end(n, s)) - new.pos(n)))
            result[n][:3, :3] = delta @ b[n][:3, :3]
            result[n][:3, 3] = start
            tw = n[:-2] + "_twist" + s
            result[tw][:3, 3] = start + delta @ (b[tw][:3, 3] - b[n][:3, 3])
            result[tw][:3, :3] = delta @ b[tw][:3, :3]
        assert np.linalg.norm(bend + qb @ (new.pos(ank) - new.pos(kn)) - target) < 1e-6
        for n in new.b:
            if n.endswith(s) and (n.startswith("toe") or n == ank):
                result[n] = a[n].copy()
    return result, lift


def new_end(n, s):
    return ("shin" if n.startswith("thigh") else "foot") + s


def camera(h, yaw=YAW, pitch=PITCH, distance=25.35):
    az = yaw + pi
    axis = np.array([sin(az) * cos(pitch), sin(pitch), cos(az) * cos(pitch)])
    right = np.array([cos(az), 0, -sin(az)])
    up = np.cross(axis, right)
    focus = np.array([0, 1.36 * h / 2.12, 0])
    loc = focus + axis * distance * h / 2.12
    return loc, np.stack([right, up, axis])


def project(points, h, yaw=YAW, pitch=PITCH, pixels=2234, distance=25.35):
    loc, axes = camera(h, yaw, pitch, distance)
    p = (points - loc) @ axes.T
    return p[..., :2] * (-pixels / (2 * tan(radians(27)))) / p[..., 2:]


def metrics(rig, world, yaw=YAW):
    pts = rig.deform(world)
    xy = project(pts, rig.h, yaw)
    w, h = np.ptp(xy, axis=0)
    hands = project(np.array([rig.socket(world, "hand_" + s)[:3, 3] for s in "rl"]), rig.h, yaw)
    hand = rig.mask("hand", "index", "middle", "thumb", "ring")
    head = rig.mask("jaw", "head")
    tall = np.max(xy[:, 1])
    return {
        "projectionWH": [w, h],
        "HW": h / w,
        "gripGap": abs(hands[0, 0] - hands[1, 0]),
        "handDepthFromCrown": (tall - xy[hand, 1].min()) / h,
        "gripDepthFromCrown": ((tall - hands[:, 1]) / h).tolist(),
        "headFraction": np.ptp(xy[head, 1]) / h,
        "lowest": pts[:, 1].min(),
        "shoulderWidth": np.ptp(xy[rig.mask("clavicle", "upper_arm", "spine_04"), 0]),
        "feetWidth": np.ptp(xy[rig.mask("foot", "toe"), 0]),
    }


def camera_plan(rig, deep=False, t=1):
    a, h, legs = plan(rig, 7, deep, t)
    a["hips"].insert(0, ("y", 13))
    a["head"].append(("y", -13))
    a["forearm_l"] = [("z", 14), ("x", 3)]
    a["forearm_r"] = [("z", 8), ("x", 14)]
    for name, side in [("_l", 1), ("_r", -1)]:
        legs[name][0][0] = 0.26 * side
        legs[name][1][0] = 0.15 * side
    return a, h, legs


def staged_guard(rig, deep=False, t=1):
    return pose(rig, *camera_plan(rig, deep, t), t=t)


def gaps(rig, world, yaw=YAW):
    points = rig.deform(world)
    xy = project(points, rig.h, yaw)
    result = {}
    for s, sign in [("l", -1), ("r", 1)]:
        hand = rig.mask(
            "hand_" + s,
            *[f"{digit}_0{i}_{s}" for digit in ["index", "thumb", "ring", "middle"] for i in range(1, 4)],
        )
        leg = rig.mask("thigh_" + s, "shin_" + s, "thigh_twist_" + s, "shin_twist_" + s)
        cols = xy[hand, 1]
        x = xy[leg & (xy[:, 1] > cols.min()) & (xy[:, 1] < cols.max()), 0]
        result[s] = float(min(sign * xy[hand, 0]) - max(sign * x))
    return result
