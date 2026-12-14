import bpy
import numpy as np
import json
from pose import neutral, turn, rotation, z, x
from loops import blender
from study import render
from anatomy import points


def inspect_hand(rig, model, spec, folder, material):
    for side in ("r", "l"):
        measure_hand(rig, model, spec, folder, material, side)


def measure_hand(rig, model, spec, folder, material, side):
    sign = 1 if side == "l" else -1
    socket = spec["sockets"]["hand_" + side]
    p = np.array(socket["position"])
    v = np.array(socket["forward"])
    u = np.array(socket["up"])
    axis = np.array([[sign, 0, 0], u, v]).T
    group = [
        model.vertex_groups[max(vert.groups, key=lambda g: g.weight).group].name for vert in model.data.vertices
    ]
    names = ["hand", "thumb", "index", "middle", "ring"]
    idx = [
        np.array([k for k, g in enumerate(group) if g.startswith(name + "_") and g.endswith("_" + side)])
        for name in names
    ]

    def pose(rates, thumb):
        for digit, t in zip(names[2:], rates):
            for i, angle in enumerate([69, 71, 45], 1):
                turn(rig, f"{digit}_0{i}_{side}", rotation((0, 0.28, 0.96), -sign * angle * t))
        for i, angle in enumerate([-19, 4, 8], 1):
            turn(rig, f"thumb_0{i}_{side}", z(-sign * thumb * [17, 1, -12][i - 1]) @ x(thumb * angle))
        bpy.context.view_layer.update()
        return (points(model.evaluated_get(bpy.context.evaluated_depsgraph_get()).data, "co") - p) @ axis * 1000

    def sample(coords, dx, dy, tilt=0, roll=0):
        def clearance(ids):
            a, b, c = coords[ids].T
            return float(np.sqrt(((a - dx - tilt * c) ** 2 + (b - dy - roll * c) ** 2).min()))

        return np.array([clearance(g) for g in idx])

    neutral(rig)
    xyz = pose([0.85] * 3, 0.85)
    results = {"side": side, "basis": "outward, up, forward"}

    def log(label, xyz, dx, dy):
        distances = sample(xyz, dx, dy)
        results[label] = dict(x=dx, y=dy, mm=dict(zip(names, distances.round(2).tolist())))
        print(label, dx, dy, distances, flush=True)

    log("socket", xyz, 0, 0)
    dx, dy = -15.0, -33.5
    rates = [0.74, 0.7525, 0.6675]
    thumb = 0.72
    xyz = pose(rates, thumb)
    log("fitted", xyz, dx, dy)
    from mathutils.bvhtree import BVHTree

    q = p + 0.001 * (dx * axis[:, 0] + dy * u)
    pass_through = blender(v)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.031, depth=0.415, location=blender(q))
    gauge = bpy.context.object
    gauge.rotation_euler = pass_through.to_track_quat("Z", "Y").to_euler()
    gauge.data.materials.append(material("Gauge", (0.48, 0.24, 0.076)))
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    probe = BVHTree.FromPolygons(
        [gauge.matrix_world @ v.co for v in gauge.data.vertices], [p.vertices[:] for p in gauge.data.polygons]
    )
    hits = {}
    for obj in [model, bpy.data.objects["Reef_Nails"]]:
        tree = BVHTree.FromObject(obj, graph)
        hits[obj.name] = len(tree.overlap(probe))
    assert not any(hits.values()), hits
    assert all(31 <= r <= 32.25 for r in results["fitted"]["mm"].values())
    print("Gauge contacts", hits, flush=True)
    results["fitted"].update(
        pressure=dict(index=rates[0], middle=rates[1], ring=rates[2], thumb=thumb),
        position=q.tolist(),
        cylinderCrossings=hits,
    )
    path = folder / ("fitting.json" if side == "l" else "fitting-right.json")
    path.write_text(json.dumps(results, indent=2) + "\n")
    if side == "r":
        bpy.data.objects.remove(gauge, do_unlink=True)
        neutral(rig)
        return
    for a, e, name in [(-61, 13, "fit"), (0, 16.26, "bore")]:
        render(folder / (name + ".png"), 520, 540, tuple(q), a, e, 0.49, samples=10)
    gauge.hide_render = True
    neutral(rig)
