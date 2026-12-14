from math import acos, degrees, sqrt

import numpy as np

from balance import grounded, link
from contract_check import sha
from frame import CHECKS, CLIPS, HERE, NEXT, SOURCE, put, read
from rigio import Binary, Rig, align, unit


def measure_arm(rig, w, s, reference, extra):
    arm, fore, wrist = [n + "_" + s for n in ("upper_arm", "forearm", "hand")]
    p, q, r = [rig.pos(n) for n in (arm, fore, wrist)]
    a, b, c = [w[n][:3, 3] for n in (arm, fore, wrist)]
    A, B = np.linalg.norm(q - p), np.linalg.norm(r - q)
    goal = reference[wrist][:3, 3] + np.array([0, 0, extra])
    delta = goal - a
    D = np.linalg.norm(delta)
    limit = sqrt((A + B) ** 2 - delta[0] ** 2 - delta[1] ** 2) - delta[2] + extra
    result = {
        "shoulder": a.tolist(),
        "targetWrist": goal.tolist(),
        "maximum": A + B,
        "distance": D,
        "remaining": A + B - D,
        "limitForward": limit,
        "angle": None,
    }
    if D >= A + B or D <= abs(A - B):
        return result, None
    result["angle"] = degrees(acos((D * D - A * A - B * B) / (2 * A * B)))
    basis = unit(c - a)
    pole = (b - a) - basis.dot(b - a) * basis
    upper, _ = link(p, q, r, a, goal, pole)
    desired = a + upper @ (q - p)
    pose = {n: m.copy() for n, m in w.items()}
    for name, direction, end, center in [
        (arm, b - a, desired - a, a),
        (fore, c - b, goal - desired, desired),
    ]:
        swing = align(direction, end)
        old = w[name][:3, 3]
        for k in [name, name[:-2] + "_twist_" + s]:
            pose[k][:3, :3] = swing @ w[k][:3, :3]
            pose[k][:3, 3] = center + swing @ (w[k][:3, 3] - old)
    children = {wrist}
    for name, data in rig.b.items():
        if data["parent"] in children:
            children.add(name)
    for name in children:
        pose[name][:3, 3] += goal - c
    return result, pose


def analyse(label, dz, verify=False):
    old, new = Rig(SOURCE), Rig(NEXT)
    folder = {"r3": SOURCE, "live": HERE / "tested", "update": HERE / "update"}[label]
    source = folder / "warrior_clips.glb"
    lib = Binary(source)
    meta = read(CHECKS / label / "contacts.json")
    assert sha(source) == meta["clipHash"]
    checks, poses = {}, {}
    for name, rec in meta["markers"].items():
        if not rec["active"]:
            continue
        keys = lib.keys(name, rec["frame"])
        a, b = old.fk(keys), new.fk(keys)
        w, lift = grounded(old, new, a, b)
        stats = {"frame": rec["frame"], "lift": lift, "active": {}}
        for s in rec["active"]:
            arm, proposed = measure_arm(new, w, s, a, dz)
            stats["active"][s] = arm
            if proposed:
                w = proposed
        checks[name] = stats
        if not all(test["angle"] for test in stats["active"].values()):
            continue
        if verify:
            from arm_check import options, swivel
            from strain import angular_slice
            from studio import collision

            if dz == 0.060:
                stats["initialCrossings"] = collision(new, new.deform(w))
                if stats["initialCrossings"]:
                    for side in rec["active"]:
                        proposal = options(new, w, name, side)
                        if proposal:
                            w = swivel(w, *proposal["angles"], side=side)
                            stats["active"][side]["adjustment"] = proposal
                            break
            angles = angular_slice(new, w)
            local = angles["gltfLocal"]
            for s in rec["active"]:
                for part in ("upper_arm_", "forearm_", "hand_"):
                    keys[part + s] = local[part + s]
            for s in "lr":
                for part in ("thigh_", "shin_", "foot_"):
                    keys[part + s] = local[part + s]
            keys["hips"]["translation"] = local["hips"]["translation"]
            w = new.fk(keys)
            stats["crossings"] = collision(new, new.deform(w))
            stats["feetError"] = max(
                np.linalg.norm(a["toes_" + s][:3, 3] - w["toes_" + s][:3, 3]) for s in "lr"
            )
            for s in rec["active"]:
                if dz == 0.060:
                    stats["active"][s]["localXYZW"] = {
                        p + s: local[p + s]["rotation"] for p in ("upper_arm_", "forearm_", "hand_")
                    }
                target = old.socket(a, "hand_" + s)
                target[2, 3] += dz
                actual = new.socket(w, "hand_" + s)
                tip = read(CHECKS / label / "player.json")["tipOffsets"]["mace" if s == "r" else "axe"]
                errors = [np.linalg.norm((actual - target) @ np.r_[pt, 1]) for pt in ((0.0, 0.0, 0.0), tip)]
                assert max(errors + [stats["feetError"]]) < 0.00001, (name, s, errors)
                stats["active"][s]["gripError"] = errors[0]
                stats["active"][s]["tipError"] = errors[1]
        if name in CLIPS:
            poses[name] = w
    return checks, poses


def evaluate(labels=("live", "r3")):
    for label in labels:
        trials = {}
        for mm in [0, 50, 60, 75, 100, 164]:
            checks, _ = analyse(label, mm / 1000, mm in (0, 50, 60))
            trials[str(mm)] = checks
            rejected = [n for n, r in checks.items() if any(d["angle"] is None for d in r["active"].values())]
            overlap = [(n, sum(r["crossings"].values())) for n, r in checks.items() if r.get("crossings")]
            print("Reach", label, mm, rejected, overlap, flush=True)
        put(
            CHECKS / label / "reach.json",
            {
                "clipHash": read(CHECKS / label / "contacts.json")["clipHash"],
                "basis": "All distances in metres except the keys of spacingDeltaMM. Match the old wrist frame and the original active tip in target space after lifting the pelvis and solving both legs. Bend is zero at full extension. Crossings only checked for 0, 50 and 60 mm.",
                "spacingDeltaMM": trials,
            },
        )


def sheet(material):
    from boards import bold, faint, jade, mono, panel, white

    from folios import CLOUD, CYAN, DIM, GOLD, INK, Page
    from frame import IMAGES
    from strain import angular_slice
    from studio import collision, skin_mesh, start, update
    from visuals import RET_CENTER, ortho
    from visuals import RET_H as h
    from visuals import RET_PPM as ppm
    from visuals import RET_W as w

    data = read(CHECKS / "live/reach.json")
    markers = read(CHECKS / "live/contacts.json")
    tips = read(CHECKS / "live/player.json")["tipOffsets"]
    assert markers["clipHash"] == data["clipHash"]
    src = HERE / "tested/warrior_clips.glb"
    assert sha(src) == data["clipHash"]
    library = Binary(src)
    old, new = Rig(SOURCE), Rig(NEXT)
    start()
    obj = skin_mesh(new, new.xyz, material)
    (IMAGES / "live").mkdir(exist_ok=True, parents=True)
    width = 96 + w * 4 + 3 * 24
    page = Page(
        width,
        2610,
        "11    /    REACH",
        "A 60 mm step back with the old hand targets",
        "Grounded R04 at 2.38 m in every panel. Each ring marks the previous tip in target space. The two arm segments move, the shoulder stays put.",
    )
    page.text(48, 248, "R    MAIN", 24, GOLD, mono)
    page.text(300, 248, "L    OFF", 24, CYAN, mono)
    page.dot(566, 241, 9, white, INK, 2)
    page.text(597, 248, "Grip", 24, white)
    page.dot(750, 241, 7, GOLD, INK, 2)
    page.text(780, 248, "Tip", 24, white)
    page.dot(937, 241, 15, "none", white, 3)
    page.text(976, 248, "Goal", 24, white)
    page.text(1203, 248, "Angles show elbow flexion after the solve. 0° is straight.", 25, CLOUD)
    page.text(width - 439, 248, data["clipHash"][:16], 22, jade, mono)
    for j, name in enumerate(CLIPS[1:]):
        m = markers["markers"][name]
        r = data["spacingDeltaMM"]["60"][name]
        keys = library.keys(name, r["frame"])
        before = old.fk(keys)
        pose, _ = grounded(old, new, before, new.fk(keys))
        local = angular_slice(new, pose)["gltfLocal"]
        for s, arm in r["active"].items():
            for bone, q in arm["localXYZW"].items():
                local[bone]["rotation"] = q
        trial = new.fk(local)
        pts = new.deform(trial)
        assert not collision(new, pts)
        update(obj, pts)
        oy = 348 + j * 724
        page.text(48, oy - 26, name, 33, white, bold)
        page.text(386, oy - 26, f"f{r['frame']:02}", 24, jade, mono)
        for s, v in r["active"].items():
            page.text(
                725 if s == "r" else 1540,
                oy - 26,
                f"{s.upper()}   {v['angle']:.1f}°    /    {1000 * v['remaining']:.1f} mm short of full extension",
                22,
                GOLD if s == "r" else CYAN,
                mono,
            )
        for i in range(4):
            side = i < 2
            mode = "side" if side else "rear"
            label = "SIDE" if side else "REAR"
            ox = 48 + i * (w + 24)
            floor = oy + h / 2 + RET_CENTER[1] * ppm + 28
            page.box(ox, oy, ox + w, oy + h, panel)
            for lvl in [0, 1, 2]:
                fy = round(floor - lvl * ppm)
                page.line(ox, fy, ox + w, fy, DIM if lvl else faint)
            page.text(
                ox + 22, oy + 34, label + ("   /   RE-AIMED" if i % 2 else "   /   LEGS ONLY"), 21, jade, mono
            )
            file = IMAGES / "live" / f"{name}-{'aligned' if i % 2 else 'preview'}-{mode}.png"
            if i % 2:
                ortho(file, w, h, RET_CENTER, -90 if side else 180, ppm, 9)
            elif not file.exists():
                update(obj, new.deform(pose))
                ortho(file, w, h, RET_CENTER, -90 if side else 180, ppm, 6)
                update(obj, pts)
            page.image(file, ox, oy + 28, "-crop", f"{w}x{h - 28}+0+0", "+repage")
            for s in m["active"]:
                color = GOLD if s == "r" else CYAN
                hand = new.socket(trial if i % 2 else pose, "hand_" + s)
                tip = (hand @ np.r_[tips["mace" if s == "r" else "axe"], 1])[:3]
                goal = np.array(m[s]["tip"]["old"]) + [0, 0, 0.060]
                if i % 2:
                    assert np.linalg.norm(tip - goal) < 0.000005

                def point(p, side=side, ox=ox, oy=oy, floor=floor):
                    u = p[2] - RET_CENTER[2] if side else RET_CENTER[0] - p[0]
                    x = round(ox + w / 2 + u * ppm)
                    y = round(floor - ppm * p[1])
                    assert ox + 14 < x < ox + w - 14 and oy + 14 < y < oy + h - 14
                    return x, y

                x, y = point(hand[:3, 3])
                a, b = point(tip)
                c, d = point(goal)
                page.dashed(x, y, a, b, color, 2)
                page.dot(x, y, 8, color, INK, 2)
                page.dot(a, b, 7, color, INK, 2)
                page.dot(c, d, 14, "none", white, 3)
    page.foot(
        "The check holds hand orientation and the original ankle goals. Item volume, armor and in-between poses remain to be tested.",
        "MARKERS    /    11",
    )
    page.finish("reach")
