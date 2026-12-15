import hashlib
import json
import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
from loops import blender
from frame import NEXT
from balance import YAW
from staged import pose, posed, set_pose, project, play
from study import render
from rigio import Binary


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(rig, filename):
    old = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(filename), import_pack_images=True)
    meshes = {}
    for ob in set(bpy.context.scene.objects) - old:
        if ob.type != "MESH":
            continue
        if not ob.vertex_groups and filename.name != "weapons.glb":
            ob.hide_render = True
            continue
        ob.parent = None
        ob.matrix_world = Matrix.Identity(4)
        ob.modifiers.clear()
        if ob.vertex_groups:
            assert all(v.name in rig.data.bones for v in ob.vertex_groups)
            ob.parent = rig
            ob.modifiers.new("Bind", "ARMATURE").object = rig
        meshes[ob.name] = ob
    return meshes


def carry(rig, spec, gears, inventory, clip=None, time=0, timing=None):
    positions = {s["model"]: s["socket"] for s in inventory["slots"].values()}
    if timing:
        start, end = timing["hideWeapon"]
        if start <= time < end:
            positions = {item: mount for item, mount in positions.items() if mount != timing["socket"]}
        start, end = timing["attach"]
        if start <= time < end:
            positions[clip] = timing["socket"]
    for name, obj in gears.items():
        obj.hide_render = name not in positions
        if obj.hide_render:
            continue
        socket = spec["sockets"][positions[name]]
        target = rig.pose.bones[socket["bone"]]
        up = blender(socket["up"])
        direction = blender(socket["forward"])
        frame = Matrix((up.cross(direction), -direction, up)).transposed().to_4x4()
        frame.translation = blender(socket["position"])
        obj.matrix_world = target.matrix @ target.bone.matrix_local.inverted() @ frame
    bpy.context.view_layer.update()


def crossings(objects):
    graph = bpy.context.evaluated_depsgraph_get()
    trees = {}
    anatomy = {"Reef_Crest", "Reef_Strands", "Reef_head", "Reef_Ivory"}
    apparel = {"armor_head", "armor_back", "armor_shoulder", "armor_chest", "armor_neck", "ranged", "axe", "mace"}
    apparel.update(["potion", "dynamite"])
    for name, ob in objects.items():
        if ob.hide_render or name not in anatomy | apparel:
            continue
        data = ob.evaluated_get(graph).data
        trees[name] = BVHTree.FromPolygons(
            [ob.matrix_world @ v.co for v in data.vertices], [p.vertices[:] for p in data.polygons]
        )
    return {
        src: {dst: len(tree.overlap(other)) for dst, other in trees.items() if dst in apparel}
        for src, tree in trees.items() if src in anatomy
    }


def evaluate(rig, spec, folder, source, actions, kit, travel, retakes=False):
    report = {}
    if retakes:
        folder /= "retakes"
        folder.mkdir(exist_ok=True)
    inventory = json.loads((kit / "manifest.d/armor.json").read_bytes())["assets"]
    fragment = source.with_name("body.json") if source.parent != NEXT else NEXT / "manifest.d/body.json"
    manifest = json.loads(fragment.read_bytes())["assets"]["warriorBody"]
    body = load(rig, source)
    armor = load(rig, kit / "warrior_armor.glb")
    props = load(rig, kit / "weapons.glb")
    assert set(body) == set(sum(manifest["regions"].values(), [])), sorted(body)
    report["hash"] = dict(
        body=sha(source),
        fit=inventory["warriorArmor"]["bodySha256"],
        armor=sha(kit / "warrior_armor.glb"),
        props=sha(kit / "weapons.glb"),
    )
    slots = inventory["warriorArmor"]["slots"]
    for r in {r for slot in slots.values() for r in slot["hides"]}:
        for obj in manifest["regions"][r]:
            body[obj].hide_render = True
    height = spec["height"]
    for name in [] if retakes else ["oblique", "deep"]:
        pose(rig, name == "deep")
        carry(rig, spec, props, inventory["weapons"])
        hits = crossings(body | armor | props)
        report[name] = {"crossings": hits}
        print("Equipped", name, hits, flush=True)
        points = np.concatenate([posed(o) for o in (body | armor).values() if not o.hide_render])
        for yaw, tag in [(0, "rear"), (YAW, "play")]:
            w, h = np.ptp(project(points, height, yaw), axis=0)
            report[name][tag] = dict(width=w, height=h, ratio=h/w)
            play(folder / f"kit-{name}-{tag}.png", height, yaw, samples=9)
        if name == "oblique":
            render(folder / "kit-profile.png", 720, 760, (0, 1.29, 0.27), 79, 5, 2.96, samples=5)
            render(folder / "kit-portrait.png", 820, 600, (0, 2.16, 0.60), 19, 4, 0.93, samples=8)
            render(folder / "kit-guard.png", 650, 810, (0, 1.34, 0.16), 203.8, 22.1, 2.90, samples=6)
    if actions:
        library = {}
        timing = json.loads((NEXT / "manifest.d/clips.json").read_bytes())["assets"]["warriorClips"]["clips"]
        for key in ["clips", "locomotion"]:
            path = (travel if key == "locomotion" else NEXT) / f"warrior_{key}.glb"
            if path.exists():
                report["hash"][key] = sha(path)
                clips = Binary(path)
                for entry in clips.g["animations"]:
                    library[entry["name"]] = clips
        for clip, frame in actions:
            set_pose(rig, library[clip].keys(clip, frame))
            carry(rig, spec, props, inventory["weapons"], clip, frame / 30, timing.get(clip, {}).get("prop"))
            report[f"{clip}-{frame}"] = {"crossings": crossings(body | armor | props)}
            play(folder / f"kit-{clip}-{frame}.png", height, YAW, samples=6)
            if clip == "battle_shout":
                render(folder / "kit-shout.png", 820, 600, (0, 2.31, 0.57), 13, 4, 0.92, samples=7)
            if clip == "potion" and frame == 10:
                render(folder / "kit-sip.png", 800, 680, (0, 2.18, 0.58), -78, 6, 1.21, samples=6)
    (folder / "equipped.json").write_text(json.dumps(report, indent=2) + "\n")
