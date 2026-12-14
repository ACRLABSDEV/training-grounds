import json
import struct
from math import pi

import bpy
import numpy as np
from mathutils import Matrix, Quaternion
from mathutils import Vector as V


def check_pose(xyz, ids, weights, ordered, inverse, rig, model):
    from pose import guard, neutral

    guard(rig, 3)
    convert = Matrix.Rotation(-pi / 2, 4, "X")
    transforms = np.stack([np.array(convert @ rig.pose.bones[name].matrix) for name in ordered]) @ inverse
    points = np.c_[xyz, np.ones(len(xyz))]
    result = np.zeros_like(points)
    for i in range(4):
        result += weights[:, i : i + 1] * np.einsum("ijk,ik->ij", transforms[ids[:, i]], points)

    def points_of(mesh):
        flat = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", flat)
        return flat.reshape(-1, 3)[:, [0, 2, 1]] * np.array([1, 1, -1])

    rest = points_of(model.data)
    mapping = {tuple(row): j for j, row in enumerate(rest)}
    assert len(mapping) == len(xyz)
    order = [mapping[tuple(p)] for p in xyz]
    posed = points_of(model.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    error = np.linalg.norm(result[:, :3] - posed[order], axis=1).max()
    assert error < 1e-5, error
    print(f"Guard skin, {len(xyz)} vertices. Largest GLB to Blender distance {error:.2e} m", flush=True)
    neutral(rig)


def inspect(path, spec, rig, model):
    raw = path.read_bytes()
    assert struct.unpack_from("<4sII", raw) == (b"glTF", 2, len(raw))
    size, chunk = struct.unpack_from("<I4s", raw, 12)
    assert chunk == b"JSON"
    doc = json.loads(raw[20 : 20 + size])
    offset = 28 + size

    def array(i):
        a = doc["accessors"][i]
        b = doc["bufferViews"][a["bufferView"]]
        dtype = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        channels = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        assert not b.get("byteStride")
        return np.frombuffer(
            raw,
            dtype=dtype,
            count=a["count"] * channels,
            offset=offset + b.get("byteOffset", 0) + a.get("byteOffset", 0),
        ).reshape(-1, channels)

    nodes = doc["nodes"]
    parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

    def world(i):
        if i is None:
            return Matrix.Identity(4)
        n = nodes[i]
        x, y, z, w = n.get("rotation", [0, 0, 0, 1])
        assert "matrix" not in n
        return world(parents.get(i)) @ Matrix.LocRotScale(
            V(n.get("translation", (0, 0, 0))), Quaternion((w, x, y, z)), V(n.get("scale", (1, 1, 1)))
        )

    (skin,) = doc["skins"]
    (mesh,) = doc["meshes"]
    assert not doc.get("animations")
    joint_ids = skin["joints"]
    ordered = [nodes[i]["name"] for i in joint_ids]
    entries = {b["name"]: b for b in spec["bones"]}
    assert len(ordered) == len(entries) == 74 and set(ordered) == set(entries)
    inverse = array(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    arm = bpy.data.armatures["Warrior"]
    err, bind = 0, 0
    for idx, i in enumerate(joint_ids):
        name = ordered[idx]
        b = entries[name]
        actual = world(i)
        parent = parents.get(i)
        assert (nodes[parent]["name"] if parent in joint_ids else None) == b["parent"]
        expected = Matrix.Rotation(-pi / 2, 4, "X") @ arm.bones[name].matrix_local
        err = max(
            err,
            (actual.translation - V(b["head"])).length,
            (actual @ V((0, arm.bones[name].length, 0)) - V(b["tail"])).length,
        )
        assert np.max(np.abs(np.array(actual) - np.array(expected))) < 0.00001, name
        bind = max(bind, float(np.max(np.abs(np.array(actual) @ inverse[idx] - np.identity(4)))))
    assert err < 1e-5 and bind < 1e-5
    pos = []
    used = set()
    tris = 0
    assert len(mesh["primitives"]) == 1
    for p in mesh["primitives"]:
        a = p["attributes"]
        assert "COLOR_0" in a
        xyz = array(a["POSITION"])
        assert np.isfinite(xyz).all()
        pos.append(xyz)
        ids = array(a["JOINTS_0"])
        weights = array(a["WEIGHTS_0"])
        assert np.all(weights >= 0) and np.allclose(weights.sum(axis=1), 1) and np.max(ids) < len(ordered)
        used.update(ordered[i] for i in np.unique(ids[weights > 0]))
        indices = array(p["indices"]).reshape(-1, 3)
        assert indices.max() < len(xyz)
        edges = np.stack([indices, np.roll(indices, -1, axis=1)], axis=-1).reshape(-1, 2).astype(np.int64)
        directed = edges[:, 0] * len(xyz) + edges[:, 1]
        assert np.array_equal(np.sort(directed), np.sort(edges[:, 1] * len(xyz) + edges[:, 0]))
        assert len(np.unique(directed)) == len(directed)
        assert len(xyz) - len(edges) // 2 + len(indices) == 2
        labels = np.arange(len(xyz))
        src, dst = edges.T
        while True:
            old = labels.copy()
            np.minimum.at(labels, src, old[dst])
            labels = labels[labels]
            if np.array_equal(old, labels):
                break
        assert labels.max() == 0
        check_pose(xyz, ids, weights, ordered, inverse, rig, model)
        tris += len(indices)
    assert all(b["name"] in used for b in entries.values() if b["role"] in ("body", "twist"))
    pos = np.concatenate(pos)
    bounds = {k: [round(float(v), 6) for v in f(pos, axis=0)] for k, f in (("min", np.min), ("max", np.max))}
    assert abs(bounds["min"][1]) < 0.0001 and abs(bounds["max"][1] - spec["height"]) < 0.0001
    print(
        f"Verified {len(ordered)} joints, {len(used)} weighted, worst endpoint {err:.2e} m, inverse bind residual {bind:.2e}, {tris} triangles, {bounds}",
        flush=True,
    )
    return {
        "bones": ordered,
        "boundsMeters": bounds,
        "triangles": tris,
        "objects": {mesh["name"]: tris},
        "clipsSeconds": {},
    }
