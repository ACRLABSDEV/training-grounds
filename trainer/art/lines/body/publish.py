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
    write_glb(path, doc, blob)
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
