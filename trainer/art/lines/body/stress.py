import json
import numpy as np
import bpy
from pose import exercise, neutral, guard, cases
from anatomy import points
from collisions import locations
from mathutils.bvhtree import BVHTree
from study import render


def grab(model, spec):
    socket = spec["sockets"]["hand_l"]
    p = np.array(socket["position"])
    n = np.array(socket["forward"])
    v = points(model.evaluated_get(bpy.context.evaluated_depsgraph_get()).data, "co") - p
    d = np.linalg.norm(v - n[None, :] * (v @ n)[:, None], axis=1)
    groups = np.array(
        [model.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name for v in model.data.vertices]
    )
    info = {}
    for g in ("hand_l", *[f"{k}_0{i}_l" for k in ("index", "middle", "ring", "thumb") for i in range(1, 4)]):
        dist = d[groups == g] * 1000
        info[g] = round(float(dist.min()), 1)
    print("Nearest grip radii, mm", info, flush=True)
    return info


def measure(model, rig, spec, folder):
    results = {}
    polys = [set(p.vertices[:]) for p in model.data.polygons]

    def conflicts():
        tree = BVHTree.FromObject(model, bpy.context.evaluated_depsgraph_get())
        return sum(1 for a, b in tree.overlap(tree) if a < b and polys[a].isdisjoint(polys[b]))

    for key, title, extent, note, center, az, h, groups in cases:
        row = []
        for mirror in (False, True):
            for t in (0, 0.25, 0.5, 0.75, 1):
                exercise(rig, key, t, mirror)
                pairs = conflicts()
                if pairs:
                    print("Failure", key, mirror, t, flush=True)
                    locations(model)
                row.append(dict(time=t, mirror=mirror, crossings=pairs))
        results[key] = row
        print(key, [r["crossings"] for r in row], flush=True)
    exercise(rig, "digits", 1)
    (folder / "grip.json").write_text(json.dumps(grab(model, spec), indent=2) + "\n")
    guard(rig, 3)
    results["guard"] = [dict(crossings=conflicts())]
    neutral(rig)
    results["rest"] = [dict(crossings=conflicts())]
    (folder / "bends.json").write_text(json.dumps(results, indent=2) + "\n")
    assert not any(d["crossings"] for entries in results.values() for d in entries)


def draw(model, rig, folder, material, spec):
    from loops import blender
    from boards import Sheet, white, amber, panel, mono, jade, rule

    socket = spec["sockets"]["hand_l"]
    center = blender(socket["position"])
    direction = blender(socket["forward"])
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.031, depth=0.415, location=center)
    grip = bpy.context.object
    grip.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    grip.data.materials.append(material("Fit gauge", (0.42, 0.198, 0.052)))
    grip.hide_render = True
    s = Sheet(
        2220,
        2960,
        "REEF    /    BODY     +     RANGE",
        "Movement study",
        "Linear skinning    /    Left side at start, midpoint and limit    /    Angles relative to bind pose",
    )
    for i, (key, title, extent, note, origin, az, h, groups) in enumerate(cases):
        x = 48 + (i // 8) * 1082
        y = 244 + (i % 8) * 333
        s.text(x, y, "%02d" % (i + 1), 22, jade, mono)
        s.text(x + 53, y, title, 28, white)
        s.text(x + 517, y, extent, 22, amber, mono)
        if key == "digits":
            az = -64
            origin = (0.723, 0.946, 0.22)
        if key == "jaw":
            az = 28
            origin = (0, 2.18, 0.318)
        if key == "head":
            az = 56
            origin = (0, 2.199, 0.119)
        if key == "reach":
            az = 16
            origin = (0.328, 1.975, 0.047)
        if key == "braid":
            origin = (0.03, 2.05, -0.15)
            az = 154
            h = 1.16
        for j, t in enumerate([0, 0.5, 1.0]):
            exercise(rig, key, t)
            path = folder / f"{key}-{j}.png"
            grip.hide_render = key != "digits" or j != 2
            render(path, 332, 264, origin, az, 4, h, samples=4)
            left = x + 343 * j
            s.box(left, y + 19, left + 332, y + 283, panel)
            s.image(path, left, y + 19)
        s.box(x, y + 302, x + 1018, y + 303, rule)
    s.text(
        48,
        2927,
        "A 62 mm cylinder marks the grip axis. Accompanying numerical checks include both sides and both intermediate quarters.",
        22,
        white,
    )
    s.save(folder.parent / "deformation.png")
    neutral(rig)
    detail_views(rig, folder, material, spec, grip)


def detail_views(rig, folder, material, spec, grip=None):
    if grip is None:
        from loops import blender

        socket = spec["sockets"]["hand_l"]
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=40, radius=0.031, depth=0.415, location=blender(socket["position"])
        )
        grip = bpy.context.object
        grip.rotation_euler = blender(socket["forward"]).to_track_quat("Z", "Y").to_euler()
        grip.data.materials.append(material("Fit gauge", (0.42, 0.198, 0.052)))
    exercise(rig, "digits", 1)
    grip.hide_render = False
    for a, view in [(-70, "grasp"), (1, "axis")]:
        render(folder / (view + ".png"), 520, 540, (0.722, 0.966, 0.223), a, 16 if a == 1 else 11, 0.51, samples=9)
    grip.hide_render = True
    neutral(rig)
    render(folder / "palm.png", 520, 540, (0.749, 0.922, 0.235), 58, 1, 0.52, samples=9)
    render(folder / "sole.png", 520, 540, (0.344, 0.134, 0.062), 53, 24, 0.523, samples=9)
