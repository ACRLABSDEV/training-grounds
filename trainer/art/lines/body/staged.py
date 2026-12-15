import json
from math import pi, tan, radians
import bpy
from mathutils import Matrix
import numpy as np
from frame import CHECKS, NEXT
from rigio import Binary
from anatomy import points
from pose import neutral
from study import render, intersections
from loops import blender
from balance import camera, YAW


def view(height, yaw):
    eye, axes = camera(height, yaw, distance=12.65 * 2.12)
    eye[1] += (0.664 - 1.36 / 2.12) * height
    return eye, axes


def project(points, height, yaw):
    eye, axes = view(height, yaw)
    pixel = (points - eye) @ axes.T
    return (-1117 / tan(radians(27))) * pixel[..., :2] / pixel[..., 2:]


def play(path, height, yaw=YAW, samples=6):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.resolution_x = scene.render.resolution_y = 288
    eye, axes = view(height, yaw)
    lens = scene.camera
    lens.location = blender(eye)
    lens.rotation_euler = (-blender(axes[2])).to_track_quat("-Z", "Y").to_euler()
    lens.data.type = "PERSP"
    lens.data.sensor_fit = "VERTICAL"
    lens.data.lens = lens.data.sensor_height * 1117 / (288 * tan(radians(27)))
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def set_pose(rig, keys):
    reference = Binary(NEXT / "warrior_rig.glb")
    transforms = reference.fk(keys)
    orient = Matrix.Rotation(pi / 2, 4, "X")
    for p in rig.pose.bones:
        parent = p.parent
        base = p.bone.matrix_local
        dst = orient @ Matrix(transforms[p.name])
        if parent:
            base = parent.bone.matrix_local.inverted() @ base
            dst = Matrix(transforms[parent.name]).inverted() @ Matrix(transforms[p.name])
        p.matrix_basis = base.inverted() @ dst
    bpy.context.view_layer.update()
    error = max(np.max(abs(np.array(orient.inverted() @ p.matrix) - transforms[p.name])) for p in rig.pose.bones)
    assert error < 0.00001, error
    return transforms


def posed(obj):
    return points(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data, "co")


def pose(rig, deep=False):
    path = CHECKS / "oblique-test.json" if deep else NEXT.parent / "lines/clips/guard.json"
    return set_pose(rig, json.loads(path.read_text())["gltfLocal"])


def bounds(verts):
    return dict(min=verts.min(0).tolist(), max=verts.max(0).tolist(), span=np.ptp(verts, axis=0).tolist())


def record(rig, model, parts, spec, folder, images):
    neutral(rig)
    info = {}
    rest = posed(model)
    x, y, z = rest.T
    features = {p.name: posed(p) for p in parts}
    report = {}
    groups = np.array([model.vertex_groups[max(v.groups,key=lambda g:g.weight).group].name for v in model.data.vertices])
    for sign, side in [(1, "l"), (-1, "r")]:
        foot = rest[(sign * x > 0) & (y < 0.17)]
        ear = rest[(sign * x > 0.134) & (y > 2.47)]
        ivory = features["Reef_Ivory"]
        tusk = ivory[sign * ivory[:, 0] > 0.060]
        report[side] = dict(
            ear=ear[ear[:, 1].argmax()].tolist(),
            tusk=tusk[tusk[:, 1].argmax()].tolist(),
            sole=bounds(foot[foot[:, 1] < 0.005]),
            toes=bounds(foot[foot[:, 2] > 0.215]),
            ball=bounds(foot[(abs(foot[:, 2] - 0.172) < 0.016) & (foot[:, 1] < 0.008)]),
            heel=bounds(foot[(foot[:, 2] < -0.04) & (foot[:, 1] < 0.012)]),
            socket=spec["sockets"]["hand_" + side]["position"],
        )
    report["lip"] = bounds(rest[(abs(x) < 0.007) & (abs(y - 2.46) < 0.012) & (z > 0.392)])
    report["head"] = bounds(rest[np.isin(groups, ("head", "jaw")) & (abs(x) < 0.128)])
    report["crest"] = bounds(features["Reef_Crest"])
    info["landmarks"] = report
    for state in ["rest", "oblique", "deep"]:
        if state != "rest":
            pose(rig, state == "deep")
        vertices = posed(model)
        allverts = np.concatenate([vertices, *[posed(p) for p in parts]])
        diag = dict(intersections={str(k): n for k,n in intersections(model).items()})
        for label, yaw in [("play", YAW), ("rear", 0)]:
            s = project(allverts, spec["height"], yaw)
            projected = project(vertices, spec["height"], yaw)
            w, h = np.ptp(s, axis=0)
            face = projected[(abs(x) < 0.134) & np.isin(groups, ("head", "jaw"))]
            ear = projected[(abs(x) > 0.134) & (y > 2.47)]
            diag[label] = dict(width=w, height=h, ratio=h/w, head= bounds(face), ears=bounds(ear))
        print(state, diag, flush=True)
        info[state] = diag
        if images:
            if state == "rest":
                render(folder / "portrait.png", 720, 576, (0, 2.547, 0.23), 18, 5, 0.606, samples=8)
                render(folder / "face.png", 780, 540, (0, 2.547, 0.23), 0, 0, 0.553, samples=7)
                render(folder / "back.png", 720, 960, (0, 1.395, 0.09), 180, 0, 2.96, samples=5)
                render(folder / "front.png", 720, 960, (0, 1.395, 0.09), 0, 0, 2.96, samples=5)
            elif state == "oblique":
                render(folder / "guard.png", 680, 890, (0, 1.35, 0.18), 204, 20, 2.91, samples=6)
                render(folder / "side.png", 680, 890, (0, 1.35, 0.18), 90, 0, 2.91, samples=6)
                render(folder / "palm.png", 640, 700, tuple(vertices[groups == "hand_l"].mean(0)), 133, -20, 0.5, samples=6)
                play(folder / "play.png", spec["height"])
                play(folder / "rear.png", spec["height"], 0)
            else:
                play(folder / "deep.png", spec["height"])
    neutral(rig)
    (folder / "fit.json").write_text(json.dumps(info,indent=2) + "\n")
