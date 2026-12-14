from mathutils import Vector as V
from surface import proxy

from frame import TRIALS, bones


def fade(lo, hi, value):
    t = min(1, max(0, (value - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def reshape_cage(src, spec, revision):
    d = TRIALS[revision]
    a, b = bones(src), bones(spec)
    cage = proxy(src, 3)
    old = {n: V(k["head"]) for n, k in a.items()}
    new = {n: V(k["head"]) for n, k in b.items()}

    def along(v, n, scale, width):
        axis = (V(a[n]["tail"]) - old[n]).normalized()
        dist = v - old[n]
        return new[n] + width * dist + (scale - width) * axis.dot(dist) * axis

    for v, w in zip(cage.verts, cage.weights):
        x, y, z = v
        s = "_l" if x >= 0 else "_r"
        torso = new["hips"] + (v - old["hips"]) * d.trunk
        breadth = (d.waist - d.pelvis) * fade(1.24, 1.455, y) + d.pelvis + (d.chest - d.waist) * fade(1.46, 1.82, y)
        torso.x = x * breadth
        center = -0.065 + 0.105 * fade(1.25, 1.98, y)
        torso.z = z * d.depth + (d.trunk - d.depth) * center + new["hips"].z - d.trunk * old["hips"].z
        if y >= 1.98:
            throat = new["neck"] + (v - old["neck"]) * d.neck
            throat.x = x * (d.skull * 0.45 + d.chest * 0.55)
            spine_z = 0.04 + (y - 1.996) * (0.14 / 0.141)
            throat.z += (spine_z - z) * (d.neck - d.depth)
            torso = torso.lerp(throat, fade(1.98, 2.10, y))
        skull = new["head"] + (v - old["head"]) * d.skull
        if any(n.startswith("braid") for n in w):
            strand = V()
            for n, f in w.items():
                if n == "head":
                    strand += skull * f
                else:
                    k = (V(b[n]["tail"]) - new[n]).length / (V(a[n]["tail"]) - old[n]).length
                    strand += along(v, n, k, d.skull) * f
            dest = strand
        elif "head" in w or "jaw" in w:
            dest = torso.lerp(skull, min(1, (w.get("head", 0) + w.get("jaw", 0)) * 1.7))
        elif any(n.startswith(("upper_arm", "forearm", "hand", "index", "ring", "middle", "thumb")) for n in w):
            alpha = sum(f for n, f in w.items() if n.startswith("upper_arm"))
            sh = old["upper_arm" + s]
            el = old["forearm" + s]
            wr = old["hand" + s]
            u = (v - sh).dot((el - sh).normalized())
            t = (v - el).dot((wr - el).normalized())
            delt = d.biceps + 0.04 * (1 - fade(0.07, 0.25, u))
            upper = along(v, "upper_arm" + s, d.arm, delt)
            lower = along(v, "forearm" + s, d.arm, d.biceps + 0.035)
            arm = upper.lerp(lower, fade(-0.12, 0.12, t))
            hand = new["hand" + s] + (v - wr)
            arm = arm.lerp(hand, fade(0.34, 0.483, t))
            dest = torso.lerp(arm, min(1, alpha * 1.19)) if "clavicle" + s in w else arm
        elif y < 1.32:
            thigh = along(v, "thigh" + s, d.leg, d.thigh)
            shin = along(v, "shin" + s, d.leg, d.thigh + 0.02)
            leg = shin.lerp(thigh, fade(0.59, 0.80, y))
            foot = new["foot" + s] + (v - old["foot" + s])
            leg = foot.lerp(leg, fade(0.179, 0.31, y))
            dest = leg.lerp(torso, fade(1.016, 1.255, y))
            if abs(x) < 0.055 and y > 0.95:
                dest.x += (x * d.pelvis - dest.x) * (1 - fade(0, 0.055, abs(x)))
        else:
            dest = torso
        v[:] = dest
    if revision >= 4:
        relax(cage, revision)
    if revision >= 6:
        for v, w in zip(cage.verts, cage.weights):
            from_side, to_side = ("thigh_l", "thigh_r") if v.x < 0 else ("thigh_r", "thigh_l")
            if from_side in w and v.y < 1.45:
                factor = (1 - fade(1.18, 1.39, v.y)) if revision == 6 else 0.48 * (1 - fade(1.157, 1.32, v.y))
                imp = w[from_side] * factor * fade(0.003, 0.038, abs(v.x))
                w[from_side] -= imp
                w[to_side] = w.get(to_side, 0) + imp
    if revision >= 7:
        for v, w in zip(cage.verts, cage.weights):
            side = "_l" if v.x > 0 else "_r"
            key = max(w, key=w.get)
            if key.startswith(("thumb_03", "index_03", "middle_03", "ring_03")):
                axis = V(b[key]["tail"]) - new[key]
                f = (v - new[key]).dot(axis) / axis.length_squared
                radial = v - new[key] - f * axis
                v -= radial * (0.235 * fade(-0.15, 0.52, f))
            if key.startswith(("upper_arm", "forearm")):
                ref = new["forearm" + side]
                axis = (new["hand" + side] - new["upper_arm" + side]).normalized()
                pos = (v - ref).dot(axis)
                radial = v - ref - pos * axis
                inward = -radial.x if v.x >= 0 else radial.x
                v -= radial * (0.115 * fade(0.015, 0.065, inward) * (1 - fade(0.04, 0.18, abs(pos))))
    return cage


def relax(cage, revision):
    adjacency = [set() for _ in cage.verts]
    for face in cage.faces:
        for i, a in enumerate(face):
            b = face[i - 1]
            adjacency[a].add(b)
            adjacency[b].add(a)
    if revision >= 5:
        for v, w in zip(cage.verts, cage.weights):
            x, y, z = abs(v.x), v.y, v.z
            mark = (
                fade(0.13, 0.22, x)
                * (1 - fade(0.33, 0.435, x))
                * fade(1.945, 2.020, y)
                * (1 - fade(2.232, 2.34, y))
            )
            if mark < 0.0001:
                continue
            if "spine_02" in w:
                w["spine_03"] = w.get("spine_03", 0) + mark * w["spine_02"]
                w["spine_02"] *= 1 - mark
            if "spine_03" in w:
                carry = mark * w["spine_03"] * 0.36
                w["spine_03"] -= carry
                w["spine_04"] = w.get("spine_04", 0) + carry
            if any(k.startswith("upper_arm") for k in w) and x < 0.34:
                v.x += (0.027 if v.x >= 0 else -0.027) * mark * (1 - fade(0.275, 0.34, x))
    for _ in range(5 if revision == 4 else 3):
        nxt = []
        for i, (v, w) in enumerate(zip(cage.verts, cage.weights)):
            x, y, z = abs(v.x), v.y, v.z
            shoulder = (
                fade(0.13, 0.24, x) * (1 - fade(0.32, 0.435, x)) * fade(1.856, 2.06, y) * (1 - fade(2.23, 2.36, y))
            )
            nape = (
                fade(2.344, 2.438, y)
                * (1 - fade(2.47, 2.51, y))
                * (1 - fade(0.122, 0.189, z))
                * (1 - fade(0.075, 0.12, x))
            )
            u = max((0.70 if revision == 4 else 0.46) * shoulder, 0.35 * nape)
            if u < 0.0001 or not adjacency[i] or any(n.startswith("braid") for n in w):
                nxt.append(w)
                continue
            mixed = {k: f * (1 - u) for k, f in w.items()}
            for j in sorted(adjacency[i]):
                for k, f in cage.weights[j].items():
                    mixed[k] = mixed.get(k, 0) + u * f / len(adjacency[i])
            top = dict(sorted(mixed.items(), key=lambda kv: -kv[1])[:4])
            total = sum(top.values())
            nxt.append({k: f / total for k, f in top.items()})
        cage.weights[:] = nxt
