import numpy as np

from balance import YAW, guard, metrics
from contacts import capture, key_sweep
from frame import CHECKS, CLIPS, HERE, IMAGES, NEXT, SOURCE, put
from rigio import Binary, Rig
from strain import clip_collisions, skeleton_world
from studio import play, render, skin_mesh, start, update

RET_W, RET_H, RET_PPM = 646, 648, 180
RET_CENTER = [0.22, 1.37, 0.8]
SCALE, ORTHO_H, ORTHO_W = 360, 1044, 748
FACING = {"front": 0, "side": -90, "back": 180}


def ortho(path, w, h, center, azimuth, scale, samples=7):
    render(path, w, h, center, azimuth, 0, h / scale, samples=samples)


def plates(armature, material, folder=NEXT):
    from reference import human

    IMAGES.mkdir(exist_ok=True)
    start()
    person = human(armature, material)
    for suffix, angle in FACING.items():
        ortho(
            IMAGES / f"human-{suffix}.png",
            432 if suffix != "side" else 308,
            ORTHO_H,
            [0, 1.38, 0.045],
            angle,
            SCALE,
        )
    person.hide_render = True
    lib = Binary(SOURCE / "warrior_clips.glb")
    figures = {}
    for key, rig in [("old", Rig(SOURCE)), ("next", Rig(folder))]:
        if key == "old":
            rig.colors *= [1.76, 0.86, 0.785]
        obj = skin_mesh(rig, rig.xyz, material, key)
        for suffix, angle in FACING.items():
            ortho(
                IMAGES / f"{key}-{suffix}.png",
                ORTHO_W if suffix != "side" else 424,
                ORTHO_H,
                [0, 1.38, 0.065],
                angle,
                SCALE,
            )
        view = {key + "-at15": rig.fk(lib.keys("idle_combat", 15)), key + "-base": rig.rest}
        if key == "next":
            view.update({f"bend{i}": guard(rig, 7, True, i / 4) for i in [1, 2, 3, 4]})
            view["suggested"] = guard(rig, 7)
        for label, world in view.items():
            update(obj, rig.deform(world))
            if "bend" not in label or label == "bend4":
                figures[label] = {}
                for yaw, desc in [(YAW, "play"), (0, "rear")]:
                    play(IMAGES / f"{label}-{desc}.png", rig.h, yaw, samples=12)
                    figures[label][desc] = metrics(rig, world, yaw)
            if key == "next" and label != "next-at15":
                ortho(IMAGES / f"{label}-profile.png", 424, 738, [0, 1.36, 0.14], -90, 258, 8)
                if label in ("suggested", "bend4"):
                    for v, angle in [("three", -40), ("guard-back", 180), ("guard-front", 0)]:
                        ortho(IMAGES / f"{label}-{v}.png", 588, 840, [0, 1.31, 0.13], angle, 300, 9)
                    for v, angle, target, bias in [
                        ("neck", -105, "neck", [0, 0.026, 0]),
                        ("shoulder", 155, "upper_arm_l", [0, -0.086, 0]),
                        ("pelvis", -55, "hips", [0, -0.016, 0.11]),
                    ]:
                        ortho(
                            IMAGES / f"{label}-{v}.png",
                            440,
                            372,
                            world[target][:3, 3] + bias,
                            angle,
                            431 if v == "pelvis" else 535,
                            10,
                        )
        obj.hide_render = True
    put(CHECKS / "silhouette.json", figures)


def deform_plates(armature, material, folder=NEXT):
    from pose import cases, exercise, neutral

    directory = IMAGES / "deformation"
    directory.mkdir(exist_ok=True, parents=True)
    rig = Rig(folder)
    start()
    obj = skin_mesh(rig, rig.xyz, material)
    for key, label, angle, hint, _, az, height, targets in cases:
        for number, t in enumerate([0.2, 1]):
            exercise(armature, key, t)
            w = skeleton_world(armature)
            update(obj, rig.deform(w))
            first = w[targets[0]][:3, 3]
            last = w[targets[-1]][:3, 3]
            middle = (first + last) / 2
            if key == "reach":
                middle = w["upper_arm_l"][:3, 3]
            if key == "head":
                middle = w["head"][:3, 3] + [0, 0.03, 0.042]
            if key == "jaw":
                middle = w["jaw"][:3, 3] + [0, 0, 0.094]
            if key == "ankle":
                middle = first + [0, -0.032, 0.076]
            if key == "hip":
                middle = first + [0, -0.015, 0.045]
            if key == "digits":
                middle = last * 0.58 + first * 0.42
            if key == "ball":
                middle = first + [0, 0.008, 0.047]
            if key == "trunk":
                height = 1.53
            if key == "braid":
                middle = (first + w["braid_04"][:3, 3]) / 2
                height = 1.15
            if key == "wrist":
                middle = first + [0, -0.052, 0]
            render(directory / f"{key}-{number}.png", 312, 312, middle, az, 0, height, samples=7)
    neutral(armature)
    obj.hide_render = True


def contacts_plates(material, folder=NEXT, replay=False, only="both"):
    for key in (["r3", "live"] if only == "both" else [only]):
        path = {"r3": SOURCE, "live": HERE / "tested", "update": HERE / "update"}[key] / "warrior_clips.glb"
        (old, new), poses, markers = capture(folder, key == "r3", replay, update=key == "update")
        key_sweep(folder, path, CHECKS / key)
        directory = IMAGES / key
        directory.mkdir(exist_ok=True, parents=True)
        start()
        old.colors *= [1.76, 0.86, 0.785]
        models = [skin_mesh(r, r.xyz, material) for r in (old, new)]
        for obj in models:
            obj.hide_render = True
        for clip in CLIPS:
            for i, (pose, tag) in enumerate(zip(poses[clip], ["old", "raw", "preview"])):
                r, obj = (old, models[0]) if i == 0 else (new, models[1])
                obj.hide_render = False
                points = r.deform(pose)
                update(obj, points)
                for suffix, az in [("side", -90), ("rear", 180)]:
                    aim = np.array(RET_CENTER)
                    allpts = np.vstack([points] + [markers[clip][s]["tip"][tag] for s in "rl"])
                    xy = (allpts - aim)[:, [2 if suffix == "side" else 0, 1]] * RET_PPM
                    assert (abs(xy).max(0) < np.array([RET_W, RET_H]) * 0.5 - 5).all(), (
                        clip,
                        tag,
                        xy.min(0),
                        xy.max(0),
                    )
                    ortho(directory / f"{clip}-{tag}-{suffix}.png", RET_W, RET_H, aim, az, RET_PPM, 6)
                obj.hide_render = True
        clip_collisions(folder, CHECKS / key, path)


def oblique(material, folder=NEXT):
    from balance import camera_plan, gaps, staged_guard
    from strain import angular_slice, bands, face_areas, strain
    from studio import collision

    rig = Rig(folder)
    areas = face_areas(rig.xyz, rig.faces)
    regions = dict(bands(rig))
    start()
    obj = skin_mesh(rig, rig.xyz, material)
    metrics_by_pose = {}
    for label, deep in [("oblique", False), ("oblique-test", True)]:
        results = []
        for i in range(13):
            w = staged_guard(rig, deep, i / 12)
            pts = rig.deform(w)
            pairs = collision(rig, pts)
            if pairs:
                print("Oblique", label, i, pairs, flush=True)
            gaze = w["head"][:3, :3] @ np.linalg.inv(rig.rest["head"][:3, :3]) @ np.array([0, 0, 1])
            results.append(
                {
                    "fraction": i / 12,
                    "intersections": pairs,
                    "forward": gaze.tolist(),
                    "regions": strain(rig, w, pts, areas, regions),
                }
            )
        a, h, legs = camera_plan(rig, deep)
        stance = {k[1:]: {"ankle": v[0].tolist(), "pole": v[1].tolist(), "footYaw": -5} for k, v in legs.items()}
        put(
            CHECKS / f"{label}.json",
            dict(
                axes="Right-handed degrees about model rest axes. Append each rotation to the parent deformation in listed order.",
                space="gltfLocal gives absolute parent-local keys. Quaternion XYZW. equivalentXYZDegrees gives equivalent model basis deltas for Rz Ry Rx.",
                hipsOffset=h,
                rotations=a,
                legIK=stance,
                **angular_slice(rig, w),
            ),
        )
        put(CHECKS / f"{label}-sweep.json", results)
        update(obj, pts)
        metrics_by_pose[label] = {}
        for yaw, desc in [(YAW, "play"), (0, "rear")]:
            metrics_by_pose[label][desc] = dict(**metrics(rig, w, yaw), handLegGap=gaps(rig, w, yaw))
            play(IMAGES / f"{label}-{desc}.png", rig.h, yaw, samples=14)
        if not deep:
            for desc, angle in [("front", 0), ("side", -90), ("back", 180), ("three", -40)]:
                center = [0.176, 1.30, 0.198] if desc == "three" else [0, 1.30, 0.10]
                ortho(IMAGES / f"{label}-{desc}-large.png", 632, 938, center, angle, 330, 9)
            play(IMAGES / "oblique-large.png", rig.h, YAW, pixels=2234 * 4, size=1152, samples=8)
    for yaw, desc in [(YAW, "play"), (0, "rear")]:
        metrics_by_pose["baseline" + desc] = gaps(rig, guard(rig, 7), yaw)
    put(CHECKS / "oblique-summary.json", metrics_by_pose)
    obj.hide_render = True


def maps(material, folder=NEXT):
    from strain import face_areas

    rig = Rig(folder)
    start()
    points = rig.deform(guard(rig, 7, True))

    def area_palette(values):
        key = np.array([0.36, 0.66, 0.96, 1.04, 1.38, 1.80])
        palette = np.array(
            [
                [1.0, 0.05, 0.015],
                [0.92, 0.37, 0.04],
                [0.16, 0.26, 0.28],
                [0.16, 0.26, 0.28],
                [0.035, 0.59, 0.54],
                [0.085, 0.93, 0.865],
            ]
        )
        return np.array([np.interp(values, key, col) for col in palette.T]).T

    before = face_areas(rig.xyz, rig.faces)
    after = face_areas(points, rig.faces)

    def to_vertices(a):
        return np.bincount(rig.faces.ravel(), weights=np.repeat(a, 3))

    rig.colors = area_palette(to_vertices(after) / to_vertices(before))
    obj = skin_mesh(rig, points, material)
    world = guard(rig, 7, True)
    for name, angle, key, bias in [
        ("cervical", -94, "neck", [0, 0.041, 0]),
        ("delt", 154, "upper_arm_l", [0, -0.084, -0.01]),
        ("core", -110, "spine_02", [0, 0, -0.035]),
        ("hip", 50, "hips", [0, -0.094, 0.09]),
    ]:
        render(
            IMAGES / f"area-{name}.png",
            548,
            437,
            world[key][:3, 3] + bias,
            angle,
            0,
            0.88 if name != "cervical" else 0.674,
            samples=9,
        )
    obj.hide_render = True
    start()
    for n, angle, h in [
        ("upper_arm", -20, 0.825),
        ("forearm", -20, 0.82),
        ("thigh", -15, 0.896),
        ("shin", -18, 0.94),
    ]:
        jt = n + "_twist_l"
        alpha = ((rig.ids == rig.order.index(jt)) * rig.weights).sum(1)[:, None]
        rig.colors = (1 - alpha) * np.array([0.063, 0.114, 0.158]) + alpha * np.array([1, 0.506, 0.105])
        obj = skin_mesh(rig, rig.xyz, material, jt)
        render(IMAGES / f"twist-{n}.png", 548, 437, rig.pos(jt), angle, 0, h, samples=10)
        obj.hide_render = True
