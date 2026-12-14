import json
import sys
from pathlib import Path

import bpy
import numpy as np

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
sys.dont_write_bytecode = True
sys.path.insert(1, str(here.parent / "skeleton"))
from loops import blender, body
from study import setup, render, intersections
from pose import guard, neutral, exercise, cases
import subprocess, hashlib

out = here.parents[1] / "out"
frozen = (out / "skeleton.json").read_bytes()
assert hashlib.sha256(frozen).hexdigest() == "291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65"
spec = json.loads(frozen)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
revision = int(next((a for a in args if a.isdigit()), 3))
folder = here / f"pass{revision}"
folder.mkdir(exist_ok=True)
work = here / ".work"
work.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
data = bpy.data.armatures.new("Warrior")
rig = bpy.data.objects.new("Warrior", data)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
rig.show_in_front = True
data.display_type = "STICK"
bpy.ops.object.mode_set(mode="EDIT")
for entry in spec["bones"]:
    bone = data.edit_bones.new(entry["name"])
    bone.head = blender(entry["head"])
    bone.tail = blender(entry["tail"])
    bone.roll = entry["roll"]
    if entry["parent"]:
        bone.parent = data.edit_bones[entry["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")
for entry in spec["bones"]:
    bone = data.bones[entry["name"]]
    assert (bone.head_local - blender(entry["head"])).length < 1e-5
    assert (bone.tail_local - blender(entry["tail"])).length < 1e-5
    bone["lengthMeters"] = bone.length
    bone["role"] = entry["role"]


def material(name, rgb):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.62
    m.diffuse_color = (*rgb, 1)
    return m


def select(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


regions = ["head", "torso", "upperArms", "forearms", "hands", "hips", "thighs", "shins", "feet"]


def apply(obj, name, kind, **opts):
    select(obj)
    m = obj.modifiers.new(name, kind)
    for k, v in opts.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def bind(obj):
    select(obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_clean(group_select_mode="ALL", limit=0.0001, keep_single=True)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    arm = obj.modifiers.new("Bind", "ARMATURE")
    arm.object = rig


def load():
    import anatomy

    g = body(spec)
    obj = g.object("Reef", rig)
    for k, label in enumerate(regions):
        obj.data.materials.append(material(label, (0.045, 0.297, 0.305) if k != 5 else (0.048, 0.024, 0.031)))
    print("Zones", [sum(1 for f in obj.data.polygons if f.material_index == i) for i in range(9)])
    apply(obj, "Surface", "SUBSURF", levels=2, render_levels=2)
    anatomy.carve(obj, revision)
    print("hi", len(obj.data.vertices), len(obj.data.loop_triangles))
    apply(obj, "Silhouette", "DECIMATE", ratio=96000 / len(obj.data.loop_triangles), use_collapse_triangulate=True)
    bind(obj)
    print("rest", intersections(obj), flush=True)
    from collisions import locations

    locations(obj)
    guard(rig, 3)
    print("guard", intersections(obj), flush=True)
    if "loc" in args:
        for key in ["jaw", "trunk", "knee"]:
            exercise(rig, key, 1)
            print(key)
            locations(obj)
    neutral(rig)
    return obj


if "sheets" in args:
    from proof import sheets, compare

    sheets(here)
    compare(here)
    sys.exit(0)
if "audit" in args:
    from audit import run

    run(rig, out, folder, here, "quick" in args)
    sys.exit(0)
model = load()
from detail import additions
from mane import hair

parts = [d.create(rig, material, bind) for d in additions(spec) + hair(spec, revision)]
full = not args or "proof" in args
if "maps" in args or full:
    from pigment import apply_maps

    base = apply_maps(model, parts, work, material)
    if "export" in args or full:
        from publish import publish

        publish(model, parts, base, regions, rig, out, work, spec, dry="proof" in args or "dry" in args)
if "uv" in args:
    import atlas

    field = atlas.rasterize(*atlas.geometry(model, parts, work, 4096)[:3], 4096)
    np.save(work / "field.npy", field)
setup(scene)
scene.render.threads_mode = "FIXED"
scene.render.threads = 8
scene.render.use_persistent_data = True
if "blend" in args or full:
    cage = body(spec).object("Control loops", rig)
    cage.data.materials.append(material("Maquette", (0.05, 0.235, 0.256)))
    cage.modifiers.new("Subdivision", "SUBSURF").levels = 2
    cage.modifiers.new("Bind", "ARMATURE").object = rig
    cage.hide_render = True
    cage.hide_set(True)
    rig.show_in_front = False
    rig.hide_set(True)
    select(model)
    scene.camera.location = blender((2.4, 2.8, 5.2))
    scene.camera.rotation_euler = (
        (blender((0, 1.25, 0.15)) - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
    )
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 1500
    scene.render.resolution_percentage = 100
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_location = blender((0, 1.2, 0.05))
            area.spaces.active.region_3d.view_distance = 3.7
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = "TEXTURE"
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(here / "Reef.blend"), compress=True, copy=True)
    rig.hide_set(False)
if "contact" in args or full:
    from contact import inspect_hand

    inspect_hand(rig, model, spec, folder, material)
if "hands" in args:
    from stress import grab, detail_views

    exercise(rig, "digits", 1)
    grab(model, spec)
    detail_views(rig, folder, material, spec)
if "measure" in args or full:
    from stress import measure

    measure(model, rig, spec, folder)
if "draw" in args or full:
    from stress import draw

    draw(model, rig, folder, material, spec)
if "test" in args:
    for key, *_ in cases:
        exercise(rig, key, 1)
        print(key, intersections(model), flush=True)
    neutral(rig)
if "fast" not in args:
    render(folder / "portrait.png", 720, 690, (0, 2.22, 0.24), 21, 2, 0.67, samples=7)
    render(folder / "face.png", 700, 640, (0, 2.22, 0.24), 0, 0, 0.67, samples=6)
    render(folder / "front.png", 700, 1000, (0, 1.23, 0.09), 0, 0, 2.68, samples=5)
    render(folder / "side.png", 450, 1000, (0, 1.23, 0.09), 90, 0, 2.68, samples=5)
    render(folder / "back.png", 700, 1000, (0, 1.23, 0.09), 180, 0, 2.68, samples=5)
    guard(rig, 3)
    render(folder / "play.png", 1728, 1117, (0, 1.21, 0.07), 180, 29.22, 13.35, True, 8)
    render(folder / "guard.png", 740, 800, (0, 1.19, 0.14), 145, 13, 2.8, samples=6)
    neutral(rig)
    live = here.parents[2] / "gauntlet/bar/screens/live_out_of_combat.jpg"
    subprocess.run(
        [
            "magick",
            "(",
            str(live),
            "-resize",
            "1728x1117",
            "-crop",
            "166x146+781+503",
            "+repage",
            ")",
            "(",
            str(folder / "play.png"),
            "-crop",
            "166x146+781+485",
            "+repage",
            "-background",
            "#683823",
            "-alpha",
            "remove",
            ")",
            "+append",
            "-sample",
            "400%",
            str(folder / "comparison.png"),
        ],
        check=True,
    )

    if full:
        from proof import sheets, compare

        sheets(here)
        compare(here)
