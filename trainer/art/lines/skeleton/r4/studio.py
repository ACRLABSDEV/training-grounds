from collections import Counter
from math import radians, tan

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from study import render, setup
from surface import blender

from balance import YAW, camera, guard, metrics
from frame import OUT, put
from rigio import Binary, Rig


def skin_mesh(rig, points, material, name="Clay proof"):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(convert(points), [], rig.faces.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    color = mesh.color_attributes.new(name="Clay", type="FLOAT_COLOR", domain="POINT")
    color.data.foreach_set("color", np.c_[rig.colors, np.ones(len(rig.xyz))].astype(np.float32).ravel())
    shader = material(name, (1, 1, 1))
    tree = shader.node_tree
    v = tree.nodes.new("ShaderNodeVertexColor")
    v.layer_name = "Clay"
    tree.links.new(v.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])
    mesh.materials.append(shader)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def convert(points):
    return np.ascontiguousarray(points[:, [0, 2, 1]] * np.array([1, -1, 1]), dtype=np.float32)


def update(obj, points):
    obj.data.vertices.foreach_set("co", convert(points).ravel())
    obj.data.update()
    bpy.context.view_layer.update()


def collision(rig, points):
    faces = rig.faces
    bvh = BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)
    count = Counter()
    where = {}
    for a, b in bvh.overlap(bvh):
        if a >= b or not set(faces[a]).isdisjoint(faces[b]):
            continue
        names = sorted([rig.labels[faces[q, 0]] for q in (a, b)])
        key = " × ".join(names)
        if key not in where:
            where[key] = rig.xyz[faces[a, 0]].round(4).tolist()
        count[key] += 1
    if where:
        print("Intersections at bind coordinates", where, flush=True)
    return dict(count.most_common())


def play(path, h, yaw=YAW, pixels=2234, size=288, samples=6):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    cam = scene.camera
    loc, axes = camera(h, yaw)
    cam.location = blender(loc)
    cam.rotation_euler = (-blender(axes[2])).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.lens = cam.data.sensor_height * pixels / (2 * tan(radians(27)) * size)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def start():
    for ob in bpy.context.scene.objects:
        ob.hide_render = True
    setup(bpy.context.scene)


def trial(out, revision, material, images=True):
    rig = Rig(out)
    g = guard(rig, revision)
    deep = guard(rig, revision, True)
    old = rig.fk(Binary(OUT / "warrior_clips.glb").keys("idle_combat", 31))
    logs = {}
    for name, pose in [("rest", rig.rest), ("raw", old), ("guard", g), ("deep", deep)]:
        points = rig.deform(pose)
        info = {"play": metrics(rig, pose), "rear": metrics(rig, pose, 0), "collisions": collision(rig, points)}
        logs[name] = info
        print("Trial", revision, name, info["play"]["HW"], info["collisions"], flush=True)
    put(out / "trial.json", logs)
    if not images:
        return
    start()
    obj = skin_mesh(rig, rig.xyz, material)
    for name, pose in [("rest", rig.rest), ("guard", g), ("deep", deep), ("raw", old)]:
        update(obj, rig.deform(pose))
        if name in ("guard", "raw"):
            play(out / f"{name}-play.png", rig.h)
            play(out / f"{name}-rear.png", rig.h, 0)
        if name in ("guard", "deep", "rest"):
            for label, angle, w in [
                ("side", 90, 332),
                ("rear", 180, 458 if name == "rest" else 386),
                ("front", 0, 458 if name == "rest" else 386),
            ]:
                render(out / f"{name}-{label}-ortho.png", w, 606, [0, 1.36, 0.13], angle, 0, 2.86, samples=4)
    obj.hide_render = True
