import json
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here / "r4"), str(here)]
sys.dont_write_bytecode = True
from surface import blender

from contour import reshape_cage
from frame import CHECKS, HERE, NEXT, OUT, SOURCE, put, read, reshape
from rigio import lock_rest

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
standalone = args[:1] == ["r5"]
if standalone:
    from r5.rebuild import destination, pin, verify

    revision = 7
    out = destination(args[1:])
else:
    revision = int(next((k for k in args if k.isdigit()), "7"))
    out = HERE / "trials" / str(revision)
    out.mkdir(exist_ok=True, parents=True)
src = read(SOURCE / "skeleton.json")
spec = reshape(src, revision)
put(out / "skeleton.json", spec)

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


def tint(mesh):
    color = mesh.color_attributes.new(name="Clay", type="FLOAT_COLOR", domain="POINT")
    rgba = np.array([slot.diffuse_color[:] for slot in mesh.materials], dtype=np.float32)
    index = np.zeros(len(mesh.vertices), np.int32)
    for poly in mesh.polygons:
        for i in poly.vertices:
            index[i] = max(index[i], poly.material_index)
    color.data.foreach_set("color", rgba[index].ravel())
    shader = material("Practice clay", (1, 1, 1))
    tree = shader.node_tree
    v = tree.nodes.new("ShaderNodeVertexColor")
    v.layer_name = "Clay"
    tree.links.new(v.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])
    mesh.materials.clear()
    mesh.materials.append(shader)
    mesh.polygons.foreach_set("material_index", np.zeros(len(mesh.polygons), np.int32))
    mesh.color_attributes.active_color = color


def create_proxy(revision):
    model = reshape_cage(src, spec, revision).object("WarriorProxy", rig)
    for m in [
        material("Jade clay", (0.128, 0.355, 0.332)),
        material("Chalk", (0.85, 0.658, 0.392)),
        material("Cord", (0.113, 0.057, 0.038)),
    ]:
        model.data.materials.append(m)
    tint(model.data)
    select(model)
    s = model.modifiers.new("Contours", "SUBSURF")
    s.levels = s.render_levels = 2
    bpy.ops.object.modifier_apply(modifier=s.name)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_clean(group_select_mode="ALL", limit=0.0001, keep_single=True)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    for v in model.data.vertices:
        assert 1 <= len(v.groups) <= 4 and abs(sum(g.weight for g in v.groups) - 1) < 0.00001
    arm = model.modifiers.new("Bind", "ARMATURE")
    arm.object = rig
    mesh = model.data
    mesh.calc_loop_triangles()
    print(
        "Cage after smoothing",
        len(mesh.vertices),
        len(mesh.loop_triangles),
        min(v.co.z for v in mesh.vertices),
        max(v.co.z for v in mesh.vertices),
    )
    return model


model = create_proxy(revision)
rig.select_set(True)
path = out / "warrior_rig.glb"


def export():
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_def_bones=False,
        export_leaf_bone=False,
        export_extras=True,
        export_rest_position_armature=True,
        export_skins=True,
        export_influence_nb=4,
        export_all_influences=False,
    )
    import check

    if standalone:
        pin(path)
    else:
        lock_rest(path, SOURCE, spec)
    info = check.inspect(path, spec, rig, model)

    put(
        out / "manifest.d" / "skeleton.json",
        {
            "assets": {
                "skeleton": {
                    "path": "skeleton.json",
                    "bytes": (out / "skeleton.json").stat().st_size,
                    "height": spec["height"],
                    "bones": info["bones"],
                    "sockets": spec["sockets"],
                },
                "warriorRig": dict(path=path.name, bytes=path.stat().st_size, **info),
            }
        },
    )


def run():
    from contract_check import check
    from current import compare
    from deliver import stage
    from dimensions import measurements
    from strain import hunch, joint_cases
    from studio import trial
    from visuals import contacts_plates, deform_plates, maps, oblique, plates

    live = "replay" not in args
    tasks = set(args) - {"replay", "7"}
    refresh = live and not (HERE / "tested/inputs.json").exists()
    if not tasks:
        tasks = {"stage", "stress", "static", "contact", "oblique", "folio", "clearance"}
    if "trial" in tasks or revision != 7:
        trial(out, revision, material, "fast" not in tasks)
        return
    check(out, OUT if live else SOURCE, out)
    if "stage" in tasks:
        stage(out, live)
    check(NEXT, OUT if live else SOURCE, CHECKS)
    if "stress" in tasks:
        base = hunch(NEXT, revision, CHECKS)
        isolates = joint_cases(NEXT, rig, CHECKS)
        assert len(base) == 26 and len(isolates) == 160
        assert not any(s["intersections"] for s in base + isolates)
    if "stress" in tasks or "dimensions" in tasks:
        measurements(NEXT, live and (refresh or not (CHECKS / "external-fit.json").exists()))
    if "static" in tasks:
        plates(rig, material)
        deform_plates(rig, material)
    if "oblique" in tasks:
        oblique(material)
        maps(material)
        for f in ["oblique-sweep.json", "oblique-test-sweep.json"]:
            samples = read(CHECKS / f)
            assert len(samples) == 13 and not any(s["intersections"] for s in samples)
    if "latest" in tasks:
        from contextlib import redirect_stdout
        from io import StringIO

        from folios import contacts
        from reach import evaluate

        contacts_plates(material, replay=not live, only="update")
        contacts("update")
        contacts("update", True)
        with redirect_stdout(StringIO()) as table:
            compare(saved=True)
        (CHECKS / "published.md").write_text(table.getvalue())
        evaluate(["update"])
    elif "contact" in tasks:
        if live:
            compare()
        contacts_plates(material, replay=not refresh)
        for package in ["r3", "live"]:
            results = subprocess.check_output(["node", str(HERE / "plant-proof.mjs"), package])
            put(CHECKS / package / "plant-proof.json", json.loads(results))
    if "clearance" in tasks:
        from arm_check import solve

        solve()
        results = subprocess.check_output(["node", str(HERE / "independent/replay-contacts.mjs")])
        put(CHECKS / "live/replay.json", json.loads(results))
    if "folio" in tasks:
        from folios import write_all

        write_all()
    if "movie" in tasks:
        from motion_proof import movie

        movie(material)
    if "reel" in tasks:
        from reel import draw

        draw(material, "thumbs" in tasks)
    if "reach" in tasks:
        from reach import evaluate

        evaluate()
    if "reach" in tasks or "aim" in tasks:
        from reach import sheet

        sheet(material)
    if "recovery" in tasks:
        from recovery import inspect

        inspect()
    if "recovery" in tasks or "pressure" in tasks:
        from recovery import pressure

        pressure(material)


export()
if standalone:
    verify(out)
else:
    run()
