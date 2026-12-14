from collections import Counter
from math import cos, pi, radians, sin

import bpy
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from surface import blender


def intersections(model):
    mesh = model.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices], [f.vertices[:] for f in mesh.polygons])
    pairs = [
        (a, b)
        for a, b in bvh.overlap(bvh)
        if b > a and set(mesh.polygons[a].vertices[:]).isdisjoint(mesh.polygons[b].vertices[:])
    ]

    def group(i):
        v = mesh.vertices[mesh.polygons[i].vertices[0]]
        return model.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name

    return Counter((group(i), group(j)) for i, j in pairs)


def setup(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 5
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.cycles.seed = 42
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.34, 0.41, 0.51)
    for i, (p, color, power, size) in enumerate(
        [
            ((3, 4, 2.6), (1, 0.86, 0.68), 330, 3),
            ((-2, 4, -2), (0.83, 0.96, 1), 280, 2),
            ((0, 2, 4), (0.76, 0.9, 1), 75, 3),
            ((2, 1, -3), (1, 0.75, 0.58), 120, 2.2),
        ]
    ):
        data = bpy.data.lights.new(f"Softbox {i}", "AREA")
        data.energy = power
        data.color = color
        data.shape = "DISK"
        data.size = size
        light = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(light)
        light.location = blender(p)
        light.rotation_euler = (V((0, 0, 1.28)) - light.location).to_track_quat("-Z", "Y").to_euler()
    data = bpy.data.cameras.new("Rig study")
    cam = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(cam)
    scene.camera = cam


def render(path, w, h, center, azimuth=0, elevation=0, height=2.6, perspective=False, samples=5):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    cam = scene.camera
    a, p = map(radians, (azimuth, elevation))
    cam.data.type = "PERSP" if perspective else "ORTHO"
    cam.data.ortho_scale = height * max(1, w / h)
    cam.data.sensor_fit = "VERTICAL" if perspective else "AUTO"
    cam.data.angle = radians(96)
    direction = blender((cos(p) * sin(a), sin(p), cos(p) * cos(a)))
    cam.location = blender(center) + direction * (height if perspective else 6)
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def run(here, scene, model, rig, spec, rev, material, args, create_proxy):
    setup(scene)
    folder = here / f"pass{rev}"
    folder.mkdir(exist_ok=True)
    rest = intersections(model)
    print("Rest collisions", rest, flush=True)
    if rev == 3:
        assert not rest, rest
    if "sheets" in args:
        from boards import compare, deformation, proportions, skeleton
        from pose import cases

        proportions(here)
        skeleton(here, spec)
        deformation(here, cases)
        compare(here)
        return
    if "quick" in args:
        from pose import guard

        guard(rig, rev)
        print("Guard collisions", intersections(model), flush=True)
        return
    if "stress" in args or "bends" in args:
        tests(folder, rig, model, material, "bends" in args)
        return
    if rev == 3:
        from pose import guard, neutral
        from reference import human

        model.hide_render = True
        for step in (1, 2):
            prior = here / f"pass{step}"
            prior.mkdir(exist_ok=True)
            old = create_proxy(step)
            guard(rig, step)
            render(prior / "play.png", 1728, 1117, (0, 1.21, 0.07), 180, 29.22, 13.35, True, 8)
            old.hide_render = True
            neutral(rig)
        ref = human(rig, material)
        model.hide_render = True
        for a, name, w in [(0, "front", 416), (90, "side", 200), (180, "back", 416)]:
            render(folder / f"human-{name}.png", w, 936, (0, 1.21, 0.035), a, samples=9)
        ref.hide_render = True
        model.hide_render = False
    for a, name, w in [(0, "front", 666), (90, "side", 344), (180, "back", 666)]:
        render(folder / f"{name}.png", w, 936, (0, 1.21, 0.07), a, samples=12)

    from pose import guard

    guard(rig, rev)
    if rev > 1:
        contacts = intersections(model)
        print("Guard collisions", contacts, flush=True)
        if rev == 3:
            assert not contacts, contacts
        render(folder / "guard.png", 720, 780, (0, 1.19, 0.14), 145, 13, 2.8)
        render(folder / "profile.png", 720, 780, (0, 1.19, 0.14), -67, 5, 2.8)
    yaw = 0.32
    offset = -1.16 * sin(yaw)
    center = (-offset * cos(yaw), 0.78, 1.16 + offset * sin(yaw))
    if rev == 3:
        render(folder / "stage.png", 1728, 1117, center, 180 + yaw * 180 / pi, 0.51 * 180 / pi, 12.5, True, 8)
    render(folder / "play.png", 1728, 1117, (0, 1.21, 0.07), 180, 29.22, 13.35, True, 8)
    if rev == 3:
        from boards import compare, deformation, proportions, skeleton
        from pose import cases

        tests(folder, rig, model, material, True)
        proportions(here)
        skeleton(here, spec)
        deformation(here, cases)
        compare(here)


def tests(folder, rig, model, material, draw):
    import json

    import numpy as np
    from pose import cases, exercise, neutral

    results = {}
    skin = model.data
    color = skin.color_attributes.new(name="Influence", type="FLOAT_COLOR", domain="POINT")
    shader = material("Indicator", (0.12, 0.28, 0.29))
    nodes = shader.node_tree
    v = nodes.nodes.new("ShaderNodeVertexColor")
    v.layer_name = color.name
    nodes.links.new(v.outputs["Color"], nodes.nodes.get("Principled BSDF").inputs["Base Color"])
    skin.materials[0] = shader

    group_weights = np.zeros((len(model.vertex_groups), len(skin.vertices)), np.float32)
    for vertex in skin.vertices:
        for g in vertex.groups:
            group_weights[g.group, vertex.index] = g.weight
    xyz = np.empty(len(skin.vertices) * 3, np.float32)
    skin.vertices.foreach_get("co", xyz)
    xyz = xyz.reshape(-1, 3)
    for key, title, extent, note, center, az, h, groups in cases:
        weights = group_weights[[model.vertex_groups[name].index for name in groups]].sum(axis=0)
        assert weights.max() > 0.43
        rgba = np.array([0.074, 0.26, 0.278, 1]) + weights[:, None] * np.array([0.82, 0.103, -0.228, 0])
        if key in ("humerus", "radius", "femur", "tibia"):
            bone = rig.data.bones[groups[0]].parent
            axis = np.array((bone.tail_local - bone.head_local).normalized())
            travel = xyz - np.array(bone.head_local)
            length = travel @ axis
            radial = travel - length[:, None] * axis
            a = radians(az + 18)
            u = np.cross(axis, np.array([sin(a), -cos(a), 0]))
            inside = np.abs(radial @ u)
            stripe = np.clip((0.016 - inside) * 100, 0, 1) * (
                (length > 0) & (length < bone.length) & (np.linalg.norm(radial, axis=1) < 0.205)
            )
            rgba[:, :3] *= 1 - 0.94 * stripe[:, None]
        color.data.foreach_set("color", rgba.astype(np.float32).ravel())
        skin.update()
        counts = []
        for i, t in enumerate((0, 0.25, 0.5, 0.75, 1)):
            exercise(rig, key, t)
            collisions = intersections(model)
            counts.append(
                {
                    "time": t,
                    "pairs": sum(collisions.values()),
                    "regions": {"/".join(k): n for k, n in collisions.most_common()},
                }
            )
            if draw and i % 2 == 0:
                render(folder / f"{key}-{i // 2}.png", 310, 244, center, az, 4, h, False, 6)
            exercise(rig, key, t, True)
            reverse = intersections(model)
            counts[-1]["mirroredPairs"] = sum(reverse.values())
        print(key, [(s["pairs"], s["mirroredPairs"]) for s in counts], flush=True)
        results[key] = counts
    (folder / "bends.json").write_text(json.dumps(results, indent=2) + "\n")
    assert all(s["pairs"] == s["mirroredPairs"] == 0 for group in results.values() for s in group), (
        "Unexpected intersections in bends.json"
    )
    neutral(rig)
