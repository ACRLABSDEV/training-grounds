import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
sys.dont_write_bytecode = True
sys.path.insert(1, str(here.parent / "skeleton"))
sys.path.insert(2, str(here.parent / "skeleton/r4"))
import refit
from loops import blender
from study import setup, intersections
from pose import guard, neutral, exercise, cases

out = here.parents[1] / "next"
frozen = (out / "skeleton.json").read_bytes()
assert hashlib.sha256(frozen).hexdigest() == "5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af"
original = (here.parent / "skeleton/r4/source/skeleton.json").read_bytes()
assert hashlib.sha256(original).hexdigest() == "291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65"
source = json.loads(original)
spec = json.loads(frozen)
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
revision = int(next((a for a in args if a.isdigit()), 4))
folder = here.parents[2] / "gauntlet/rounds/r5/body" / f"pass{revision}"
if "audit" not in args or not any("@" in a for a in args):
    folder.mkdir(exist_ok=True, parents=True)
work = here / ".work/r5"
if revision >= 4:
    work /= f"pass{revision}"
work.mkdir(exist_ok=True, parents=True)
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
    g, pattern = refit.cage(source, spec)
    obj = g.object("Reef", rig)
    obj.data.attributes.new("Reef pattern", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", pattern.ravel())
    for k, label in enumerate(regions):
        obj.data.materials.append(material(label, (0.045, 0.297, 0.305) if k != 5 else (0.048, 0.024, 0.031)))
    print("Zones", [sum(1 for f in obj.data.polygons if f.material_index == i) for i in range(9)])
    apply(obj, "Surface", "SUBSURF", levels=2, render_levels=2)
    refit.sculpt(obj, revision)
    print("hi", len(obj.data.vertices), len(obj.data.loop_triangles))
    apply(obj, "Silhouette", "DECIMATE", ratio=96000 / len(obj.data.loop_triangles), use_collapse_triangulate=True)
    bind(obj)
    if revision >= 3:
        from drape import refine

        refine(obj, revision)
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


if "equipped" in args:
    from dressed import evaluate

    setup(scene)
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.use_persistent_data = True
    source_glb = (work if "preview" in args else out) / "warrior_body.glb"
    actions = [(key.split("@")[0], int(t)) for key in args if "@" in key for t in key.split("@")[1].split(",")]
    kit = next((Path(arg[4:]) for arg in args if arg.startswith("kit=")), out)
    travel = next((Path(arg[7:]) for arg in args if arg.startswith("travel=")), out)
    evaluate(rig, spec, folder, source_glb, actions, kit, travel, "retakes" in args)
    sys.exit(0)
if "audit" in args:
    from audit import run

    path = (work if "preview" in args else out) / "warrior_body.glb"
    kind = next((k for k in args if k in ("clips", "locomotion")), None)
    views = [k for k in args if "@" in k]
    source_file = next((Path(a) for a in args if a.endswith(".glb")), out / f"warrior_{kind or 'clips'}.glb")
    run(rig, out, folder, path, "quick" in args, kind, views, source_file)
    sys.exit(0)
model = load()
parts = [d.create(rig, material, bind) for d in refit.detail_forms(source, spec, revision)]
full = not args or "proof" in args
if "maps" in args or full:
    from pigment import apply_maps

    base = apply_maps(model, parts, work, material)
    if "export" in args or full:
        from publish import publish

        publish(model, parts, base, regions, rig, out, work, spec, dry=True)
if "uv" in args:
    import atlas

    field = atlas.rasterize(*atlas.geometry(model, parts, work, 4096)[:3], 4096)
    np.save(work / "field.npy", field)
setup(scene)
scene.render.threads_mode = "FIXED"
scene.render.threads = 4
scene.render.use_persistent_data = True
if "blend" in args or full:
    cage = refit.cage(source, spec)[0].object("Control loops", rig)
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
    bpy.ops.wm.save_as_mainfile(filepath=str(work / "Reef.blend"), compress=True, copy=True)
    rig.hide_set(False)
if "contact" in args:
    from contact import inspect_hand

    inspect_hand(rig, model, spec, folder, material)
if "hands" in args:
    from stress import grab, detail_views

    exercise(rig, "digits", 1)
    grab(model, spec)
    detail_views(rig, folder, material, spec)
if "measure" in args:
    from stress import measure

    measure(model, rig, spec, folder)
if "draw" in args:
    from stress import draw

    draw(model, rig, folder, material, spec)
if "test" in args:
    for key, *_ in cases:
        exercise(rig, key, 1)
        print(key, intersections(model), flush=True)
    neutral(rig)
if "fast" not in args or "landmarks" in args:
    from staged import record

    record(rig, model, parts, spec, folder, "fast" not in args)
