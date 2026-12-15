import numpy as np
import struct
from publish import read_glb
from pose import neutral
from staged import pose
from mathutils import Matrix
from math import pi
import bpy


def array(doc, blob, i):
    acc = doc["accessors"][i]
    view = doc["bufferViews"][acc["bufferView"]]
    dt = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[acc["componentType"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(blob[start : start + view["byteLength"]], dt).reshape(acc["count"], -1)


def inspect(path, spec, model, rig, mapping, out):
    doc, blob = read_glb(path)
    reference, buf = read_glb(out / "warrior_rig.glb")
    assert not doc.get("animations")
    (skin,) = doc["skins"]
    nodes = doc["nodes"]
    names = [nodes[i]["name"] for i in skin["joints"]]
    joint_ref = reference["skins"][0]
    assert names == [reference["nodes"][i]["name"] for i in joint_ref["joints"]]
    assert len(names) == len(spec["bones"]) == 74
    bind = array(doc, blob, skin["inverseBindMatrices"])
    assert np.array_equal(bind, array(reference, buf, joint_ref["inverseBindMatrices"]))
    for joint, source in zip(skin["joints"], joint_ref["joints"]):
        for attr in ("rotation", "translation", "scale", "extras"):
            assert nodes[joint].get(attr) == reference["nodes"][source].get(attr)

        def children(doc, i):
            return sorted(
                doc["nodes"][j]["name"]
                for j in doc["nodes"][i].get("children", [])
                if j in doc["skins"][0]["joints"]
            )

        assert children(doc, joint) == children(reference, source)
    textures = {}
    for image in doc["images"]:
        view = doc["bufferViews"][image["bufferView"]]
        size = struct.unpack_from(">II", blob, view.get("byteOffset", 0) + 16)
        textures[image["name"]] = size
    print("Maps", textures, flush=True)
    assert list(textures.values()).count((4096, 4096)) == 3
    surface = next(i for i, m in enumerate(doc["materials"]) if m["name"] == "Lagoon")
    m = doc["materials"][surface]
    assert m["occlusionTexture"]["index"] == m["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"]
    assert (
        len(
            set(
                [
                    m["normalTexture"]["index"],
                    m["occlusionTexture"]["index"],
                    m["pbrMetallicRoughness"]["baseColorTexture"]["index"],
                ]
            )
        )
        == 3
    )
    card = next(m for m in doc["materials"] if "Strands" in m["name"])
    assert (
        card["alphaMode"] == "MASK" and card["doubleSided"] and "baseColorTexture" in card["pbrMetallicRoughness"]
    )
    used = set()
    objects = {}
    low = []
    high = []
    rest = []
    tris = []
    blend = []
    joints = []
    off = 0
    for node in nodes:
        if "mesh" not in node:
            continue
        assert node["skin"] == 0
        mesh = doc["meshes"][node["mesh"]]
        (p,) = mesh["primitives"]
        attr = p["attributes"]
        verts = array(doc, blob, attr["POSITION"])
        assert np.isfinite(verts).all()
        idx = array(doc, blob, p["indices"]).reshape(-1, 3)
        assert idx.max() < len(verts)
        low.append(verts.min(axis=0))
        high.append(verts.max(axis=0))
        j = array(doc, blob, attr["JOINTS_0"])
        w = array(doc, blob, attr["WEIGHTS_0"])
        assert np.allclose(w.sum(axis=1), 1) and w.min() >= 0 and j.max() < 74
        used.update(names[i] for i in np.unique(j[w > 0]))
        objects[node["name"]] = len(idx)
        if p["material"] == surface:
            assert set(["TEXCOORD_0", "NORMAL", "TANGENT"]) <= attr.keys()
            rest.append(verts)
            tris.append(idx.astype(np.int64) + off)
            blend.append(w)
            joints.append(j)
            off += len(verts)
        else:
            assert "COLOR_0" in attr
    assert set(objects) == set(sum(mapping.values(), []))
    assert len(used) == 66, len(used)
    assert sum(objects.values()) <= 150000
    pos = np.concatenate(rest)
    welded, ids = np.unique(pos, axis=0, return_inverse=True)
    faces = ids.ravel()[np.concatenate(tris)]
    count = len(welded)
    edges = np.stack([faces, np.roll(faces, -1, axis=1)], axis=-1).reshape(-1, 2)
    forward = edges[:, 0] * count + edges[:, 1]
    assert len(np.unique(forward)) == len(forward)
    assert np.array_equal(np.sort(forward), np.sort(edges[:, 1] * count + edges[:, 0]))
    assert count - len(forward) // 2 + len(faces) == 2
    labels = np.arange(count)
    while True:
        prev = labels.copy()
        np.minimum.at(labels, edges[:, 0], prev[edges[:, 1]])
        labels = labels[labels]
        if np.array_equal(prev, labels):
            break
    assert labels.max() == 0

    def coords(m):
        return np.array([(v.co.x, v.co.z, -v.co.y) for v in m.vertices])

    source = coords(model.data)
    order = {tuple(v): i for i, v in enumerate(source)}
    assert len(order) == count
    indices = [order[tuple(p)] for p in pos]
    pose(rig)
    convert = Matrix.Rotation(-pi / 2, 4, "X")
    matrices = np.stack([np.array(convert @ rig.pose.bones[k].matrix) for k in names]) @ bind.reshape(
        -1, 4, 4
    ).transpose(0, 2, 1)
    points = np.column_stack([pos, np.ones(len(pos))])
    weights = np.concatenate(blend)
    bones = np.concatenate(joints)
    posed = np.zeros_like(points)
    for i in range(4):
        posed += np.einsum("ijk,ik->ij", matrices[bones[:, i]], points) * weights[:, i : i + 1]
    expected = coords(model.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    error = np.linalg.norm(posed[:, :3] - expected[indices], axis=1).max()
    neutral(rig)
    assert error < 1e-5, error
    print("Skin", len(pos), "welded", count, "guard residual", error, flush=True)
    return dict(
        triangles=sum(objects.values()),
        objects=objects,
        clipsSeconds={},
        bones=names,
        textures=textures,
        boundsMeters=dict(min=np.min(low, axis=0).tolist(), max=np.max(high, axis=0).tolist()),
    )
