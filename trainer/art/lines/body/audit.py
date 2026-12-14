import hashlib
import json
from collections import Counter
import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
from math import pi
from verify import array
from publish import read_glb
from pose import cases, exercise, neutral, guard


def run(rig, out, folder, here, quick=False):
    path = out / "warrior_body.glb"
    doc, blob = read_glb(path)
    skin = doc["skins"][0]
    ordered = [doc["nodes"][j]["name"] for j in skin["joints"]]
    inv = array(doc, blob, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    xyz = []
    joints = []
    weights = []
    faces = []
    labels = []
    offset = 0
    for mesh in doc["meshes"]:
        prim = mesh["primitives"][0]
        if doc["materials"][prim["material"]]["name"] != "Lagoon":
            continue
        a = prim["attributes"]
        position = array(doc, blob, a["POSITION"])
        xyz.append(position)
        joints.append(array(doc, blob, a["JOINTS_0"]))
        weights.append(array(doc, blob, a["WEIGHTS_0"]))
        tris = array(doc, blob, prim["indices"]).astype(np.int32).reshape(-1, 3) + offset
        faces.append(tris)
        labels.extend([mesh["name"]] * len(tris))
        offset += len(position)
    xyz, src, idx = np.unique(np.concatenate(xyz), axis=0, return_index=True, return_inverse=True)
    f = idx.ravel()[np.concatenate(faces)]
    w = np.concatenate(weights)[src]
    j = np.concatenate(joints)[src]
    data = bpy.data.meshes.new("Inspection")
    data.from_pydata(xyz.tolist(), [], f.tolist())
    ob = bpy.data.objects.new("Inspection", data)
    bpy.context.collection.objects.link(ob)
    ob.hide_render = True
    graph = bpy.context.evaluated_depsgraph_get()
    polygons = [set(t) for t in f]
    points = np.column_stack([xyz, np.ones(len(xyz), "f")])

    def inspect(mats):
        mats = np.array(mats, dtype="f") @ inv
        posed = np.zeros_like(xyz)
        for k in range(4):
            posed += w[:, k : k + 1] * np.einsum("ijk,ik->ij", mats[j[:, k], :3, :], points)
        data.vertices.foreach_set("co", posed.ravel())
        data.update()
        bpy.context.view_layer.update()
        tree = BVHTree.FromObject(ob, graph)
        crossing = [(a, b) for a, b in tree.overlap(tree) if a < b and polygons[a].isdisjoint(polygons[b])]
        pairs = Counter("/".join(sorted([labels[a], labels[b]])) for a, b in crossing)
        if crossing:
            bounds = xyz[f[np.array(crossing).ravel()]].reshape(-1, 3)
            print("Location", np.rint(bounds.min(axis=0) * 1000), np.rint(bounds.max(axis=0) * 1000), flush=True)
        a, b, c = posed[f].transpose(1, 0, 2)
        vol = np.einsum("ij,ij->", a, np.cross(b, c)) / 6
        return dict(crossings=sum(pairs.values()), regions=dict(pairs), litres=round(float(vol * 1000), 3))

    def sample():
        transform = Matrix.Rotation(-pi / 2, 4, "X")
        return inspect([transform @ rig.pose.bones[name].matrix for name in ordered])

    neutral(rig)
    result = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "rest": sample()}
    guard(rig, 3)
    result["guard"] = sample()
    print("Exact file", result, flush=True)
    tests = {}
    for key, *_ in [] if quick else cases:
        tests[key] = []
        for mirror in (False, True):
            for t in [0, 0.25, 0.5, 0.75, 1]:
                exercise(rig, key, t, mirror)
                tests[key].append(dict(time=t, mirror=mirror, **sample()))
        print(key, [s["crossings"] for s in tests[key]], flush=True)
    result["stress"] = tests
    neutral(rig)
    clip_path = out / "warrior_clips.glb"
    if clip_path.exists():
        import sys

        sys.path.append(str(here.parent / "clips"))
        from asset import Glb

        source = Glb(clip_path)
        result["clipSha256"] = hashlib.sha256(clip_path.read_bytes()).hexdigest()
        clips = {}
        for clip, times, tracks in source.clips():
            name = clip["name"]
            stamps = {0, len(times) // 2, len(times) - 1}
            for t in clip.get("extras", {}).get("markers", {}).values():
                if isinstance(t, (int, float)):
                    stamps.add(int(np.argmin(abs(times - t))))
            clips[name] = []
            for frame in sorted(stamps):
                track = {key: {chan: values[frame] for chan, values in row.items()} for key, row in tracks.items()}
                matrices = source.world(track)
                clips[name].append(dict(frame=frame, **inspect([matrices[bone] for bone in ordered])))
            print(name, [s["crossings"] for s in clips[name]], flush=True)
        result["clips"] = clips
    (folder / ("clips.json" if quick else "readback.json")).write_text(json.dumps(result, indent=2) + "\n")
    assert result["rest"]["crossings"] == result["guard"]["crossings"] == 0
    assert all(sample["crossings"] == 0 for rows in tests.values() for sample in rows)
    bpy.data.objects.remove(ob, do_unlink=True)
