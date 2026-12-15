from mathutils import Vector as V
import numpy as np
from loops import blender, body, blend
from contour import relax, fade
from anatomy import points, carve, mask


def cage(source, spec):
    old = {b["name"]: V(b["head"]) for b in source["bones"]}
    new = {b["name"]: V(b["head"]) for b in spec["bones"]}
    axes = {b["name"]: (V(b["tail"]) - V(b["head"])).normalized() for b in source["bones"]}

    def limb(name, width):
        n = name + side
        offset = v - old[n]
        return new[n] + offset * width + axes[n] * ((1.23 - width) * axes[n].dot(offset))

    g = body(source)
    base = [v.copy() for v in g.verts]
    for v, w in zip(g.verts, g.weights):
        x, y, z = v
        side = "_l" if x >= 0 else "_r"
        trunk = new["hips"] + (v - old["hips"]) * 1.08
        trunk.x = x * (0.842 - 0.007 * fade(1.24, 1.455, y) + 0.045 * fade(1.46, 1.82, y))
        trunk.z = z * 0.90 + 0.18 * (-0.065 + 0.105 * fade(1.25, 1.98, y)) + new["hips"].z - 1.08 * old["hips"].z
        if y >= 1.98:
            throat = new["neck"] + (v - old["neck"]) * 1.10
            throat.x = 0.84175 * x
            throat.z += (0.04 + (y - 1.996) * (0.14 / 0.141) - z) * 0.20
            trunk = trunk.lerp(throat, fade(1.98, 2.10, y))
        if "head" in w or "jaw" in w:
            skull = new["head"] + (v - old["head"]) * 0.795
            if abs(x) > 0.154 and y > 2.18:
                reach = (abs(x) - 0.154) / 0.178
                fan = fade(0, 0.96, reach)
                sign = 1 if x > 0 else -1
                skull.x += sign * (0.072 * reach + 0.022 * fan)
                skull.y += 0.135 * reach + 0.012 * fan
                skull.z -= 0.075 * reach
            pos = trunk.lerp(skull, min(1, 1.7 * (w.get("head", 0) + w.get("jaw", 0))))
        elif any(n.startswith(("upper_arm", "forearm", "hand", "index", "middle", "ring", "thumb")) for n in w):
            u = (v - old["upper_arm" + side]).dot(axes["upper_arm" + side])
            t = (v - old["forearm" + side]).dot(axes["forearm" + side])
            upper = limb("upper_arm", 0.967 - 0.04 * fade(0.07, 0.25, u))
            arm = upper.lerp(limb("forearm", 0.962), fade(-0.12, 0.12, t))
            arm = arm.lerp(new["hand" + side] + (v - old["hand" + side]), fade(0.340, 0.483, t))
            pos = trunk.lerp(arm, min(1, 1.19 * w.get("upper_arm" + side, 0))) if "clavicle" + side in w else arm
        elif y < 1.32:
            leg = limb("shin", 0.92).lerp(limb("thigh", 0.90), fade(0.59, 0.80, y))
            foot = new["foot" + side] + (v - old["foot" + side])
            pos = foot.lerp(leg, fade(0.179, 0.31, y)).lerp(trunk, fade(1.016, 1.255, y))
            if abs(x) < 0.055 and y > 0.95:
                pos.x += (x * 0.842 - pos.x) * (1 - fade(0, 0.055, abs(x)))
        else:
            pos = trunk
        v[:] = pos
    relax(g, 7)
    for v, w in zip(g.verts, g.weights):
        far, near = ("thigh_l", "thigh_r") if v.x < 0 else ("thigh_r", "thigh_l")
        if far in w and v.y < 1.45:
            imp = w[far] * 0.48 * (1 - fade(1.157, 1.32, v.y)) * fade(0.003, 0.038, abs(v.x))
            w[far] -= imp
            w[near] = w.get(near, 0) + imp
        if max(w, key=w.get).startswith(("upper_arm", "forearm")):
            side = "_l" if v.x > 0 else "_r"
            axis = (new["hand" + side] - new["upper_arm" + side]).normalized()
            dist = v - new["forearm" + side]
            along = dist.dot(axis)
            cross = dist - axis * along
            bend = fade(0.015, 0.065, -cross.x if v.x > 0 else cross.x)
            v -= cross * (0.115 * bend * (1 - fade(0.04, 0.18, abs(along))))
    ids = sorted({i for f in g.faces for i in f})
    return g, np.array([blender(base[i]) for i in ids], "f")


def sculpt(obj, revision):
    mesh = obj.data
    pos = points(mesh, "co")
    normal = points(mesh, "normal")
    raw = np.empty(pos.shape, "f")
    ref = mesh.attributes["Reef pattern"]
    ref.data.foreach_get("vector", raw.ravel())
    mesh.vertices.foreach_set("co", raw.ravel())
    mesh.update()
    original = points(mesh, "co")
    assert np.max(abs(original - pos)) < 0.49
    directions = points(mesh, "normal")
    carve(obj, 3)
    carved = points(mesh, "co")
    height = np.einsum("ij,ij->i", directions, carved - original)
    x, y, z = original.T
    amount = 1 - 0.52 * mask((abs(x) - 0.21) / 0.05) * mask((0.33 - abs(x)) / 0.05) * mask((y - 1.70) / 0.08)
    shaped = pos + normal * (height * amount)[:, None]
    if revision >= 4:
        lift = np.exp(-((x + 0.044) / 0.037) ** 2 - ((y - 2.147) / 0.043) ** 2)
        pull = lift * mask((z - 0.351) / 0.047)
        shaped[:, 1] += pull * (0.0011 + 0.0055 * mask((y - 2.136) / 0.012))
        shaped[:, 2] -= 0.0021 * pull
        lid = np.exp(-((x + 0.072) / 0.031) ** 2 - ((y - 2.231) / 0.018) ** 2)
        shaped[:, 1] += 0.0025 * lid * mask((z - 0.338) / 0.019)
    mesh.vertices.foreach_set("co", (shaped[:, [0, 2, 1]] * (1, -1, 1)).astype("f").ravel())
    ref.data.foreach_set("vector", carved.astype("f").ravel())
    mesh.update()


def detail_forms(source, spec, revision):
    from detail import additions
    from mane import hair

    old = {b["name"]: V(b["head"]) for b in source["bones"]}
    new = {b["name"]: V(b["head"]) for b in spec["bones"]}
    axes = {b["name"]: (V(b["tail"]) - V(b["head"])).normalized() for b in source["bones"]}
    forms = additions(spec, revision) + hair(source, revision)
    for form in forms:
        if form.name in {"Reef_Claws", "Reef_Nails"}:
            continue
        for i, (p, weights) in enumerate(zip(form.verts, form.skin)):
            v = V((p.x, p.z, -p.y))
            skull = new["head"] + (v - old["head"]) * 0.795
            if revision == 1 and form.name == "Reef_Ivory" and abs(v.x) > 0.061:
                t = fade(0.072, 0.171, abs(v.x))
                skull.x += (0.085 if v.x > 0 else -0.085) * t
                skull.y += 0.061 * t * fade(2.14, 2.30, v.y)
                skull.z += 0.026 * t
            if form.name in {"Reef_Crest", "Reef_Strands"}:
                if v.y > 2.371:
                    skull.y -= 0.285 * (v.y - 2.371)
                    skull.z -= 0.17 * (v.y - 2.371)
                pos = V()
                for bone, w in weights.items():
                    if bone == "head":
                        pos += skull * w
                    else:
                        s = [1.045, 1.065, 1.02, 1.02][int(bone[-1]) - 1]
                        d = v - old[bone]
                        pos += (new[bone] + d * 0.795 + axes[bone] * (d.dot(axes[bone]) * (s - 0.795))) * w
                if revision >= 2 and any(k.startswith("braid") for k in weights):
                    tail = fade(0, 0.365, 2.56 - pos.y)
                    pos.y += 0.575 * max(0, 2.55 - pos.y)
                    pos.x *= 0.94 - 0.16 * tail
                    pos.z += 0.028 * tail + 0.02 * fade(0.02, -0.133, pos.z)
                    carry = fade(2.61, 2.515, pos.y)
                    knot = fade(2.528, 2.365, pos.y)
                    step = 0.33 * fade(2.362, 2.22, pos.y)
                    locks = blend(blend("braid_01", "braid_02", carry), blend("braid_03", "braid_04", step), knot)
                    form.skin[i] = blend("head", locks, 1 - weights.get("head", 0))
                if revision >= 3:
                    tuck = fade(0.018, 0.050, abs(pos.x)) * fade(0.115, 0.215, pos.z) * fade(2.475, 2.59, pos.y)
                    pos.x *= 1 - 0.12 * tuck
                    pos.z -= 0.013 * tuck
                skull = pos
                r, g, b, a = form.rgb[i]
                f = 1 - 0.69 * fade(1.70, 1.91, v.y) * (1 - 0.58 * fade(2.31, 2.49, v.y))
                form.rgb[i] = (f * r * 0.75, g * 0.65 * f, 0.045 * r + 0.73 * b, a)
            form.verts[i] = blender(skull)
    return forms


def canonical(doc, blob, out):
    from publish import read_glb
    from verify import array

    reference, ref = read_glb(out / "warrior_rig.glb")
    skin = doc["skins"][0]
    other = reference["skins"][0]
    for j, i in zip(skin["joints"], other["joints"], strict=True):
        dst = doc["nodes"][j]
        src = reference["nodes"][i]
        assert src["name"] == dst["name"]
        for key in ("translation", "rotation", "scale", "extras"):
            if key in src:
                dst[key] = src[key]
            else:
                dst.pop(key, None)
    attr = doc["accessors"][skin["inverseBindMatrices"]]
    offset = doc["bufferViews"][attr["bufferView"]].get("byteOffset", 0) + attr.get("byteOffset", 0)
    before = array(doc, blob, skin["inverseBindMatrices"])
    after = array(reference, ref, other["inverseBindMatrices"])
    assert before.shape == after.shape == (74, 16)
    assert np.max(abs(before - after)) < 1e-5
    return blob[:offset] + after.tobytes() + blob[offset + after.nbytes:]
