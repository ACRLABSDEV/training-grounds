import numpy as np
from anatomy import points


def fade(a, b, t):
    d = np.clip((t - a) / (b - a), 0, 1)
    return d * d * (3 - 2 * d)


def distribute(xyz, weights, names, revision):
    x, y, z = xyz.T
    x = abs(x)
    target = weights.copy()

    def carry(mask, bones, proportions):
        group = [names.index(key) for key in bones]
        before = weights[:, group]
        after = np.stack(proportions, axis=1) * before.sum(axis=1, keepdims=True)
        target[:, group] += (after - before) * mask[:, None]

    angle = fade(2.32, 2.48, y + 0.35 * (z - 0.14))
    nape = fade(2.298, 2.369, y) * fade(2.548, 2.51, y) * fade(0.339, 0.218, z)
    carry(nape, ["head", "neck"], [angle, 1 - angle])
    for side in ["_l", "_r"]:
        pick = (xyz[:, 0] > 0) == (side == "_l")
        arm, twist, collar = [key + side for key in ["upper_arm", "upper_arm_twist", "clavicle"]]
        if revision >= 4:
            deltoid = pick * fade(0.02, 0.14, x) * fade(1.84, 1.985, y) * fade(2.39, 2.29, y)
            swivel = fade(-0.005, 0.585, x + 0.08 * (y - 2.18))
        else:
            deltoid = pick * fade(0.15, 0.24, x) * fade(1.86, 2.03, y) * fade(2.35, 2.26, y)
            swivel = fade(0.045, 0.625, x + 0.08 * (y - 2.18))
        collarbone = fade(0.12, 0.33, x)
        top = fade(1.978, 2.16, y)
        broad = (1 - swivel) * (1 - collarbone)
        roll = weights[:, names.index(twist)]
        twist_part = roll / np.maximum(0.2, roll + weights[:, names.index(arm)])
        carry(
            deltoid,
            [arm, twist, collar, "spine_04", "spine_03"],
            [
                swivel * (1 - twist_part),
                swivel * twist_part,
                (1 - swivel) * collarbone,
                broad * top,
                broad * (1 - top),
            ],
        )
        cuff = pick * fade(0.52, 0.66, x) * fade(0.985, 1.095, y) * fade(1.44, 1.334, y)
        hand = fade(1.31, 1.13, y - 0.25 * (x - 0.78))
        lower = fade(1.665, 1.19, y)
        carry(
            cuff,
            ["forearm" + side, "forearm_twist" + side, "hand" + side],
            [(1 - hand) * (1 - lower), (1 - hand) * lower, hand],
        )
        ankle = pick * fade(0.025, 0.09, y) * fade(0.35, 0.272, y) * fade(0.235, 0.108, z)
        foot = fade(0.24, 0.06, y - 0.14 * (z + 0.07))
        shin = fade(0.655, 0.132, y)
        carry(
            ankle,
            ["shin" + side, "shin_twist" + side, "foot" + side],
            [(1 - foot) * (1 - shin), (1 - foot) * shin, foot],
        )
    return target


def refine(obj, revision):
    vertices = obj.data.vertices
    names = [g.name for g in obj.vertex_groups]
    src = np.zeros((len(vertices), len(names)), dtype="f")
    for v in vertices:
        for group in v.groups:
            src[v.index, group.group] = group.weight
    proposal = distribute(points(obj.data, "co"), src, names, revision)
    changed = np.flatnonzero(abs(proposal - src).max(axis=1) > 0.00001)
    picked = proposal[changed]
    kept = np.argpartition(picked, -4, axis=1)[:, -4:]
    values = np.take_along_axis(picked, kept, axis=1)
    values[values < 0.0001] = 0
    values /= values.sum(axis=1, keepdims=True)
    assert np.isfinite(values).all()
    for group in obj.vertex_groups:
        rows = changed[src[changed, group.index] > 0]
        if len(rows):
            group.remove(rows.tolist())
    for i, row, proportions in zip(changed, kept, values, strict=True):
        for index, value in zip(row, proportions):
            if value > 0:
                obj.vertex_groups[int(index)].add([int(i)], float(value), "REPLACE")
    print("Skin transfer", len(changed), flush=True)
