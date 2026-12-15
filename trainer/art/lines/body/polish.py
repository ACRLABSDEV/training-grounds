import json
import numpy as np
from .publish import read_glb, write_glb


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def carve_ivory(part, view):
    attr = part["attributes"]
    position = view(attr["POSITION"])
    color = view(attr["COLOR_0"])
    uv = view(attr["TEXCOORD_0"])
    assert len(position) == 2440
    altered = np.zeros(len(position), bool)
    for start in (0, len(position) // 2):
        ids = slice(start, start + 41 * 20)
        altered[ids] = True
        rings = position[ids].reshape(41, 20, 3)
        t = 1 - uv[ids, 1].reshape(41, 20)
        assert np.allclose(t, np.linspace(0, 1, 41)[:, None])
        a = np.linspace(0, 2 * np.pi, 20, endpoint=False)[None, :]
        s = np.sign(rings[0, 0, 0])
        center = rings.mean(axis=1, keepdims=True)
        radius = np.interp(t, [0, .15, .24, .39, .58, .8, 1], [.76, .90, .99, .89, .77, .71, .9])
        vein = t + .008 * np.sin(a * 3.0 + t * 7.1) + .018 * np.cos(a + s * .6)
        growth = np.zeros_like(vein)
        for band, width in [(.248, .014), (.295, .009), (.36, .016), (.397, .009), (.506, .013), (.685, .008)]:
            growth += np.exp(-((vein - band) / width) ** 2) * (1.23 - band)
        radius *= 1 - .044 * growth + .017 * np.cos(a * 5 + t * 4)
        base = 1 - smooth(.025, .41, t)
        seat = np.array([-.003 * s, -.021, -.024])
        rings[:] = center + (rings - center) * radius[:, :, None] + base[:, :, None] * seat
        rings[:, :, 1] -= .006 * np.sin(2 * np.pi * (t - .076))
        tones = np.array([[58, 31, 15], [89, 51, 27], [145, 93, 42], [194, 146, 86],
                          [224, 183, 122], [240, 209, 163], [252, 234, 195]])
        stops = [0, .165, .261, .384, .552, .761, 1]
        grain = .049 * np.sin(8 * a + t * 3) + .054 * np.cos(5 * a + s * t * 5) + .04 * np.sin(vein * 127)
        tooth = np.stack([np.interp(vein, stops, channel) for channel in tones.T], axis=2)
        pigment = np.clip(tooth * (1 + grain - .31 * growth)[:, :, None] / 255, 0, 1)
        color[ids] = pigment.reshape(-1, 3) ** 2.2
    tri = view(part["indices"]).reshape(-1, 3)
    a, b, c = position[tri].transpose(1, 0, 2)
    normals = np.zeros_like(position)
    face = np.cross(b - a, c - a)
    for corner in tri.T:
        np.add.at(normals, corner, face)
    view(attr["NORMAL"])[altered] = unit(normals[altered])


def arm_frame(positions, bone, sign):
    start = np.array(bone["head"])
    axis = np.array(bone["tail"]) - start
    outside = unit(np.array([-sign * axis[1], sign * axis[0], 0]))
    forward = sign * unit(np.cross(axis, outside))
    local = positions - start
    t = local @ axis / (axis @ axis)
    spoke = unit(local - t[:, None] * axis)
    return spoke @ outside, t, spoke @ forward, spoke


def arm_surface(positions, bone, sign):
    x, t, z, spoke = arm_frame(positions, bone, sign)
    front = np.exp(-((t - .604 - .047 * x) / .191) ** 2) * np.maximum(0, .68 * z + .32) ** 2
    back = np.exp(-((t - .573 + .066 * x) / .221) ** 2) * np.maximum(0, .34 - .72 * z) ** 2
    side = np.exp(-((t - .633 - .073 * z) / .17) ** 2) * np.maximum(0, x) ** 4
    hollow = np.exp(-((z - .48 + .42 * t) / .23) ** 2) * np.maximum(x, 0) * smooth(.45, .733, t)
    taper = smooth(.33, .488, t) * (1 - smooth(.749, .913, t))
    mass = (.034 * front + .025 * back + .018 * side - .011 * hollow) * taper
    tendon = np.exp(-((t - .756 + .057 * x) / .145) ** 2 - ((x - .53) / .33) ** 2)
    mass += .012 * tendon * np.maximum(-z, 0) * smooth(.40, .64, t)
    elbow = np.exp(-((t - .972 + .027 * z) / .143) ** 2) * (1 - smooth(1.08, 1.24, t))
    mass += (.013 + .009 * np.maximum(0, -z) + .003 * x * x) * elbow
    return positions + spoke * mass[:, None]


def skin_shade(positions, bone, sign):
    x, t, z, _ = arm_frame(positions, bone, sign)
    cuff = t - .59 - .036 * (x * np.cos(.62) - z * np.sin(.62))
    contact = (1 - smooth(.004, .112, cuff)) * smooth(.28, .501, t)
    flank = np.exp(-((x - .21 - .38 * t) / .15) ** 2 - ((t - .714) / .162) ** 2)
    groove = np.exp(-((z - .48 + .42 * t) / .22) ** 2 - ((t - .725) / .182) ** 2)
    crease = np.exp(-((t - .952 - .046 * x) / .037) ** 2) * np.maximum(z, 0)
    volume = smooth(.28, .525, t) * (1 - smooth(.877, 1.187, t))
    shade = 1 - volume * (.12 + .21 * np.maximum(-x, 0))
    shade -= .32 * contact + .24 * crease + .17 * groove * np.maximum(x, 0) + .18 * flank * np.maximum(-z, 0)
    return np.stack((shade, shade - .074 * volume, shade + .044 * volume), axis=1)


def carve_arms(part, view, bones):
    attr = part["attributes"]
    position = view(attr["POSITION"])
    normal = view(attr["NORMAL"])
    tangent = view(attr["TANGENT"])[:, :3]
    dye = np.ones((len(position), 4), "f")
    for s, name in ((1, "upper_arm_l"), (-1, "upper_arm_r")):
        group = np.flatnonzero(position[:, 0] * s > 0)
        p = position[group].astype(float)
        dye[group, :3] = skin_shade(p, bones[name], s)
        sculpt = arm_surface(p, bones[name], s)
        selected = np.linalg.norm(sculpt - p, axis=1) > 1e-8
        keep = group[selected]
        p = p[selected]
        delta = .00005
        jacobian = np.stack([(arm_surface(p + d, bones[name], s) - arm_surface(p - d, bones[name], s))
                             / (2 * delta) for d in np.eye(3) * delta], axis=2)
        position[keep] = sculpt[selected]
        normal[keep] = unit(np.einsum("ikj,ik->ij", np.linalg.inv(jacobian), normal[keep]))
        tangent[keep] = unit(np.einsum("ijk,ik->ij", jacobian, tangent[keep]))
    return np.rint(255 * np.clip(dye, 0, 1)).astype("u1")


def pack_views(doc, data, replacements):
    packed = bytearray()
    for i, buf in enumerate(doc["bufferViews"]):
        off = buf.get("byteOffset", 0)
        chunk = replacements.get(i)
        if chunk is None:
            chunk = memoryview(data)[off:off + buf["byteLength"]]
        buf.update(byteOffset=len(packed), byteLength=len(chunk))
        packed.extend(chunk)
        packed.extend(bytes(-len(chunk) % 4))
    return packed


def bare_arms(doc, data, cage):
    master, raw = read_glb(cage)
    assert doc["skins"] == master["skins"]
    ids = {im["bufferView"] for im in master["images"] if im["name"] == "lagoon_color"}
    for mesh in master["meshes"]:
        if mesh["name"] in ("Reef_upperArms", "Reef_forearms"):
            part = mesh["primitives"][0]
            assert mesh == next(m for m in doc["meshes"] if m["name"] == mesh["name"])
            for k in part["attributes"].values():
                src, dst = master["accessors"][k], doc["accessors"][k]
                assert (src["count"], src["bufferView"]) == (dst["count"], dst["bufferView"])
                ids.add(src["bufferView"])
    patches = {}
    for i in ids:
        b = master["bufferViews"][i]
        start = b.get("byteOffset", 0)
        patches[i] = memoryview(raw)[start:start + b["byteLength"]]
    return pack_views(doc, data, patches)


def trim_strands(doc, part, view, joints):
    attr = part["attributes"]
    braid = [i for i, name in enumerate(joints) if name.startswith("braid_")]
    tied = (np.isin(view(attr["JOINTS_0"]), braid) & (view(attr["WEIGHTS_0"]) > 0)).any(axis=1)
    faces = view(part["indices"]).reshape(-1, 3)
    keep = faces[~tied[faces].any(axis=1)]
    used, indices = np.unique(keep.ravel(), return_inverse=True)
    assert 0 < len(keep) < len(faces)
    faces[:len(keep)] = indices.reshape(-1, 3)
    doc["accessors"][part["indices"]]["count"] = keep.size
    for key in attr.values():
        values = view(key)
        values[:len(used)] = values[used]
        doc["accessors"][key]["count"] = len(used)
    buffers = {doc["accessors"][k]["bufferView"]: view(k).tobytes() for k in [*attr.values(), part["indices"]]}
    return len(keep), buffers


def refine(path, manifest, spec, sculpt=False, cage=None):
    doc, raw = read_glb(path)
    fragment = json.loads(manifest.read_bytes())
    body = fragment["assets"]["warriorBody"]
    data = bare_arms(doc, raw, cage) if cage else bytearray(raw)
    buffers = {}
    colors = bytearray()

    def view(index):
        a = doc["accessors"][index]
        buf = doc["bufferViews"][a["bufferView"]]
        offset = buf.get("byteOffset", 0) + a.get("byteOffset", 0)
        width = {"VEC2": 2, "VEC3": 3, "VEC4": 4, "SCALAR": 1}[a["type"]]
        dtype = np.dtype({5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]])
        stride = buf.get("byteStride", width * dtype.itemsize)
        return np.ndarray((a["count"], width), dtype, data, offset, strides=(stride, dtype.itemsize))

    bounds = []
    bones = {b["name"]: b for b in spec["bones"]}
    if sculpt:
        from .elbows import arms, surface
        joints = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
        data = surface(doc, view, data, bones)
    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            key = part["attributes"]["POSITION"]
            a = doc["accessors"][key]
            bounds.append(a)
            if sculpt:
                if cage and mesh["name"] == "Reef_Strands":
                    count, buffers = trim_strands(doc, part, view, joints)
                    body["triangles"] += count - body["objects"][mesh["name"]]
                    body["objects"][mesh["name"]] = count
                elif mesh["name"] in ("Reef_upperArms", "Reef_forearms"):
                    arms(part, view, bones, joints)
                else:
                    continue
            elif mesh["name"] == "Reef_Ivory":
                carve_ivory(part, view)
            elif mesh["name"] in ("Reef_upperArms", "Reef_forearms"):
                dye = carve_arms(part, view, bones)
                part["attributes"]["COLOR_0"] = len(doc["accessors"])
                doc["accessors"].append(dict(bufferView=len(doc["bufferViews"]), count=len(dye),
                                             componentType=5121, type="VEC4", normalized=True))
                doc["bufferViews"].append(dict(buffer=0, byteOffset=len(data) + len(colors),
                                               byteLength=dye.nbytes, target=34962))
                colors.extend(dye.tobytes())
            else:
                continue
            pos = view(key)
            a.update(min=pos.min(axis=0).tolist(), max=pos.max(axis=0).tolist())
    if cage:
        data = pack_views(doc, data, buffers)
        for material in doc["materials"]:
            if material["name"] in ("Reef_Strands", "Reef_Crest"):
                material["pbrMetallicRoughness"]["roughnessFactor"] = .94
    doc["buffers"][0]["byteLength"] = len(data) + len(colors)
    write_glb(path, doc, data + colors)
    body["bytes"] = path.stat().st_size
    body["boundsMeters"] = {
        "min": np.min([a["min"] for a in bounds], axis=0).tolist(),
        "max": np.max([a["max"] for a in bounds], axis=0).tolist(),
    }
    manifest.write_text(json.dumps(fragment, indent=2) + "\n")
