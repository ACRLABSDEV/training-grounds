from math import cos, sin, pi, radians, tan
import json
import bpy
from mathutils import Matrix, Vector as V
from asset import here, out, spec, Glb
from contact import get_mesh
from score import body

C = Matrix.Rotation(pi / 2, 4, "X")
YUP = C.inverted()


def material(name, color):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Roughness"].default_value = 0.56
    return mat


def prop(kind, color, gear):
    mount = bpy.data.objects.new(kind, None)
    bpy.context.collection.objects.link(mount)

    def part(r, z, len, mat, n=12):
        bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=len, location=(0, 0, z))
        m = bpy.context.object
        m.parent = mount
        m.data.materials.append(mat)
        return m

    accent = material(kind, color)
    if kind == "potion":
        gold = material('Brass', (0.81,0.36,0.046))
        part(.021,-.14,.09,accent,16)
        part(.029,-.179,.012,gold,16)
        part(.037,.003,.20,accent,16)
        part(.04,.085,.01,gold,16)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,radius=.078,location=(0,0,.158))
        bulb=bpy.context.object
        bulb.parent=mount
        bulb.data.materials.append(accent)
        part(.068,.195,.011,gold,16)
    elif kind == "dynamite":
        wrap=material('Binding',(0.12,0.04,0.027))
        part(.038,0,.34,accent,10)
        for s in (-1,1):
            part(.055,s*.136,.086,accent,10)
            part(.061,s*.117,.025,wrap,10)
            part(.06,s*.155,.012,wrap,10)
    else:
        vertices, faces = get_mesh(gear, "mace" if kind == "r" else "axe")
        data = bpy.data.meshes.new(kind)
        data.from_pydata(vertices.tolist(), [], faces.tolist())
        data.update()
        data.materials.append(accent)
        item = bpy.data.objects.new(kind, data)
        bpy.context.collection.objects.link(item)
        item.parent = mount
    return mount


def setup(model):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 3
    scene.cycles.max_bounces = 1
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    scene.render.fps = 30
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Slate")
    scene.world.color = (0.38, 0.44, 0.54)
    bpy.ops.import_scene.gltf(filepath=str(out / model), bone_heuristic="BLENDER")
    rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.003))
    floor = bpy.context.object
    floor.data.materials.append(material("Cinder", (0.155, 0.088, 0.058)))
    lights = [
        ((-3, 4, -5), 4.1, (1, 0.85, 0.67)),
        ((2, 3, 3.8), 2.8, (0.86, 0.93, 1)),
        ((1, 2, -1.3), 1.15, (0.56, 0.73, 1)),
    ]
    for i, (vec, strength, color) in enumerate(lights):
        lamp = bpy.data.lights.new(str(i), "SUN")
        lamp.energy = strength
        lamp.angle = 0.24
        lamp.color = color
        light = bpy.data.objects.new(str(i), lamp)
        scene.collection.objects.link(light)
        light.rotation_euler = (C @ -V(vec)).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("Study", bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.sensor_fit = "VERTICAL"
    gear = Glb(out / "weapons.glb")
    mounts = {
        s: prop(s, col, gear)
        for s, col in [
            ("r", (0.9, 0.34, 0.055)),
            ("l", (0.08, 0.62, 0.96)),
            ("potion", (0.68, 0.05, 0.39)),
            ("dynamite", (0.91, 0.07, 0.03)),
        ]
    }
    return scene, rig, mounts


def display(rig, delta):
    for b in rig.pose.bones:
        if b.name not in delta:
            continue
        parent = delta[b.parent.name] if b.parent else Matrix.Identity(4)
        bind = rig.matrix_world @ b.bone.matrix_local
        b.matrix_basis = bind.inverted() @ C @ parent.inverted() @ delta[b.name] @ YUP @ bind
    bpy.context.view_layer.update()


def samples(take):
    n, c = take.end, take.beat
    if take.name == "whirlwind":
        return [0, 2, 4, 5, 6, 7, 8, 9, 11, 13, 15, 17, 22]
    if take.name == "potion":
        return [0, 3, 7, c, 13, 15, 19, 23, n]
    if take.name=='dynamite':
        return [0, 5, 8, c, 11, 13, 17, 22, n]
    if take.arc:
        return [0,take.trail[0],c-1,c,c+1,c+3,take.trail[1],round((take.trail[1]+n)/2),n]
    if take.name.startswith("idle"):
        return [round(i * n / 8) for i in range(9)]
    return [0, 2, c - 1, c, c + 1, c + 3, c + 5, round((c + 5 + n) * 0.5), n]


def frame(scene, kind, destination, scale):
    cam = scene.camera
    w, h = 216, 180
    scene.render.resolution_x = w * scale
    scene.render.resolution_y = h * scale
    if kind == "play":
        a, p = 0.42, 0.3855
        factor = 2.42 / 2.12
        center = V((0, 1.36 * factor, 0))
        distance = 25.35 * factor
        cam.data.type = "PERSP"
        cam.data.lens = cam.data.sensor_height / (2 * tan(radians(27)) * h / 1117)
    else:
        a, p = pi / 2, 0.045
        center = V((0, 1.49, 0.18))
        distance = 7
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = 4.38
    vec = V((-sin(a) * cos(p), sin(p), -cos(a) * cos(p)))
    cam.location = C @ (center + vec * distance)
    cam.rotation_euler = (C @ -vec).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(destination)
    bpy.ops.render.render(write_still=True)


def render(asset, stage, model, names):
    folder = here / stage / ("proxy" if model == "warrior_rig.glb" else "body")
    folder.mkdir(exist_ok=True, parents=True)
    scene, rig, mounts = setup(model)
    rest = {name: m.inverted() for name, m in asset.world().items()}
    pages = {}
    rendered = set()
    for clip, ts, tracks in asset.clips():
        name = clip["name"]
        if names and name not in names:
            continue
        take = body[name]
        frames = samples(take)
        pages[name] = dict(frames=frames, beat=take.beat)
        for f in frames:
            key = "ready" if f in (0, take.end) else f"{name}-{f:03}"
            if key in rendered:
                continue
            rendered.add(key)
            world = asset.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()})
            delta = {k: v @ rest[k] for k, v in world.items()}
            display(rig, delta)
            for part, obj in mounts.items():
                window=take.meta().get('prop',{}).get('hideWeapon',[0,0])
                swap=window[0]<=f/30<window[1]
                show = (
                    part == "l"
                    or (part == "r" and not swap)
                    or (swap and part==name and (part=='potion' or f<=take.beat+3))
                )
                for child in obj.children_recursive:
                    child.hide_render = not show
                s = spec["sockets"]["hand_" + ("l" if part == "l" else "r")]
                forward, up = V(s["forward"]), V(s["up"])
                grip = Matrix((up.cross(forward), up, forward)).transposed().to_4x4()
                grip.translation = V(s["position"])
                transform=delta[s['bone']]@grip
                if name==part=='dynamite' and f>take.beat:
                    release=asset.world({k: {p: v[take.beat] for p,v in a.items()} for k,a in tracks.items()})
                    transform=release[s['bone']]@rest[s['bone']]@grip
                    t=(f-take.beat)/3
                    transform.translation=transform.translation.lerp(V((0,1.88,1.96)),t)+V((0,.45*t*(1-t),0))
                    transform=transform@Matrix.Rotation(t*pi*.8,4,'X')
                obj.matrix_world = C @ transform
            for kind in ("play", "side"):
                frame(scene, kind, folder / f"{key}-{kind}.png", 2)
        print("Rendered", folder.name, name, flush=True)
    (folder / "pages.json").write_text(json.dumps(pages, indent=2))
