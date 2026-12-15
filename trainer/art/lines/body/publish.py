import json
import struct
import bpy
import numpy as np


def split(model, regions, mat, rig):
    mesh = model.data
    normals = np.empty((len(mesh.vertices), 3), "f")
    verts = np.empty_like(normals)
    mesh.vertices.foreach_get("co", verts.ravel())
    mesh.vertices.foreach_get("normal", normals.ravel())
    faces = np.empty((len(mesh.polygons), 3), np.int32)
    mesh.loops.foreach_get("vertex_index", faces.ravel())
    uv = np.empty((len(mesh.polygons), 3, 2), "f")
    mesh.uv_layers.active.data.foreach_get("uv", uv.ravel())
    ids = np.empty(len(mesh.polygons), np.int32)
    mesh.polygons.foreach_get("material_index", ids)
    copies = []
    for i, region in enumerate(regions):
        label = "Reef_" + region
        take = ids == i
        old, new = np.unique(faces[take].ravel(), return_inverse=True)
        piece = bpy.data.meshes.new(label)
        piece.from_pydata(verts[old].tolist(), [], new.reshape(-1, 3).tolist())
        piece.update()
        piece.uv_layers.new(name="Reef").data.foreach_set("uv", uv[take].ravel())
        piece.materials.append(mat)
        piece.polygons.foreach_set("use_smooth", [True] * len(piece.polygons))
        piece.normals_split_custom_set_from_vertices(normals[old].tolist())
        ob = bpy.data.objects.new(label, piece)
        bpy.context.collection.objects.link(ob)
        ob.parent = rig
        groups = [ob.vertex_groups.new(name=b.name) for b in model.vertex_groups]
        for j, k in enumerate(old):
            for g in mesh.vertices[k].groups:
                groups[g.group].add([j], g.weight, "REPLACE")
        arm = ob.modifiers.new("Bind", "ARMATURE")
        arm.object = rig
        copies.append(ob)
    return copies


def write_glb(path, doc, blob):
    data = json.dumps(doc, separators=(",", ":")).encode()
    data += b" " * (-len(data) % 4)
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(data) + len(blob), len(data), b"JSON")
        + data
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )


def read_glb(path):
    raw = path.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20 : 20 + length]), raw[28 + length :]


def fit_head(path, manifest, origin, scale, offset, neck_share):
    fragment = json.loads(manifest.read_bytes())
    body = fragment["assets"]["warriorBody"]
    doc, raw = read_glb(path)
    blob = bytearray(raw)
    shape = np.asarray(scale) - 1
    bounds = []

    neck_joint = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]].index("neck")

    def vectors(index, count=3):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        assert a["type"] in ("VEC3", "VEC4")
        dtype = np.dtype({5126: "<f4", 5121: "u1"}[a["componentType"]])
        width = 4 if a["type"] == "VEC4" else 3
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = view.get("byteStride", width * dtype.itemsize)
        return np.ndarray((a["count"], count), dtype, blob, start, strides=(stride, dtype.itemsize))

    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            attrs = part["attributes"]
            a = doc["accessors"][attrs["POSITION"]]
            bounds.append(a)
            if mesh["name"] not in body["regions"]["head"]:
                continue
            p = vectors(attrs["POSITION"])
            neck = mesh["name"] == "Reef_head"
            span = 0.066 if neck else 0.103
            t = np.clip((p[:, 1] - 2.372) / span, 0, 1)
            weight = t * t * (3 - 2 * t)
            delta = (p - origin) * shape
            if neck:
                delta += offset
            else:
                p += offset
            jacobian = np.eye(3) + weight[:, None, None] * np.diag(shape)
            jacobian[:, :, 1] += delta * (6 * t * (1 - t) / span)[:, None]
            if mesh["name"] == "Reef_Ivory":
                side = np.sign(p[:, 0])
                tip = np.clip((np.abs(p[:, 0]) - 0.067) / 0.17, 0, 1)
                curl = np.tile((-0.033, 0.006, 0.053), (len(p), 1))
                curl[:, 0] *= side
                jacobian[:, :, 0] += curl * (side * 6 * tip * (1 - tip) / 0.17)[:, None]
                p += curl * (tip * tip * (3 - 2 * tip))[:, None]
            p += weight[:, None] * delta
            a["min"], a["max"] = p.min(axis=0).tolist(), p.max(axis=0).tolist()
            joints = vectors(attrs["JOINTS_0"], 4)
            weights = vectors(attrs["WEIGHTS_0"], 4)
            bound = joints == neck_joint
            support = neck_share * weight * (bound | (weights == 0)).any(axis=1)
            target = np.where(bound.any(axis=1), bound.argmax(axis=1), weights.argmin(axis=1))
            rows = np.flatnonzero(support > 0)
            index = rows, target[rows]
            weights *= 1 - support[:, None]
            weights[index] += support[rows]
            joints[index] = neck_joint
            for key in ("NORMAL", "TANGENT"):
                if key not in attrs:
                    continue
                direction = vectors(attrs[key])
                matrix = np.linalg.inv(jacobian).transpose(0, 2, 1) if key == "NORMAL" else jacobian
                unit = np.einsum("ijk,ik->ij", matrix, direction)
                direction[:] = unit / np.linalg.norm(unit, axis=1, keepdims=True)
    write_glb(path, doc, blob)
    body["bytes"] = path.stat().st_size
    body["boundsMeters"] = {
        "min": np.min([a["min"] for a in bounds], axis=0).tolist(),
        "max": np.max([a["max"] for a in bounds], axis=0).tolist(),
    }
    manifest.write_text(json.dumps(fragment, indent=2) + "\n")


def same_surface(candidate, current):
    if not current.exists() or current.stat().st_size != candidate.stat().st_size:
        return False
    doc, raw = read_glb(candidate)
    stored, old = read_glb(current)
    if doc != stored or len(raw) != len(old):
        return False
    changed = bytearray(raw)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            i = prim["attributes"].get("TANGENT")
            if i is None:
                continue
            a = doc["accessors"][i]
            b = doc["bufferViews"][a["bufferView"]]
            start = b.get("byteOffset", 0) + a.get("byteOffset", 0)
            end = start + 16 * a["count"]
            if not np.allclose(
                np.frombuffer(raw[start:end], "<f4"), np.frombuffer(old[start:end], "<f4"), atol=0.000101, rtol=0
            ):
                return False
            changed[start:end] = old[start:end]
    return changed == old


def publish(model, parts, base, regions, rig, out, work, spec, dry=False):
    name = "warrior_body.glb"
    path = work / name
    pieces = split(model, regions, base, rig)
    mapping = {region: [p.name] for region, p in zip(regions, pieces)}
    for p in parts:
        region = {"Reef_Nails": "hands", "Reef_Claws": "feet"}.get(p.name, "head")
        mapping[region].append(p.name)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [rig, *pieces, *parts]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    assert "FINISHED" in bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_extras=True,
        export_def_bones=False,
        export_leaf_bone=False,
        export_skins=True,
        export_influence_nb=4,
        export_all_influences=False,
        export_rest_position_armature=True,
        export_tangents=True,
        export_image_format="AUTO",
    )
    for ob in pieces:
        bpy.data.objects.remove(ob, do_unlink=True)
    doc, blob = read_glb(path)
    for m in doc["materials"]:
        if "Strands" in m["name"]:
            m.update(alphaMode="MASK", alphaCutoff=0.41, doubleSided=True)
    from refit import canonical

    write_glb(path, doc, canonical(doc, blob, out))
    from verify import inspect

    info = inspect(path, spec, model, rig, mapping, out)
    print(json.dumps(info), flush=True)
    manifest = work / "body.json"
    manifest.write_text(
        json.dumps(
            {"assets": {"warriorBody": dict(path=name, bytes=path.stat().st_size, regions=mapping, **info)}},
            indent=2,
        )
        + "\n"
    )
    unchanged = same_surface(path, out / name)
    print("Same asset within glTF tangent rounding", unchanged, flush=True)
    if dry:
        return
    if not unchanged:
        path.replace(out / name)
    fragment = out / "manifest.d" / "body.json"
    if not fragment.exists() or fragment.read_bytes() != manifest.read_bytes():
        manifest.replace(fragment)
