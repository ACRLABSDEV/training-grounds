from asset import spec
from mathutils import Vector as V
from math import degrees
import numpy as np


def check(asset, manifest, strict):
    info = manifest["assets"]["warriorClips"]
    rest = asset.world()
    assert len(rest) == 74
    for bone in spec["bones"]:
        name = bone["name"]
        assert (rest[name].translation - V(bone["head"])).length < 1e-5
        parent = asset.parents.get(asset.ids[name])
        assert (None if parent is None else asset.nodes[parent]["name"]) == bone["parent"]
    assert set(info["clips"]) == {c["name"] for c in asset.doc["animations"]}
    ready = {}
    audit = {}
    joins = []
    periods = dict(main=1.3 / (1.01**2 * 1.30 * 1.10), off=1.4 / (1.01**2 * 1.30 * 1.10))
    groups = {hand: [] for hand in periods}
    expected = set("cleave slam pummel shield_bash mocking_blow spearing_strike thunder_clap disarm defensive_stance shield_block shield_wall retaliation sweeping_strikes last_stand taunt challenging_shout intimidating_shout demoralizing_shout piercing_howl".split())
    assert expected <= set(info["clips"])
    assert len(set(info["clips"]) - expected) == 28 and info["fps"] == 30
    for clip, times, tracks in asset.clips():
        name = clip["name"]
        meta = info["clips"][name]
        assert clip["extras"] == meta and set(tracks) == set(rest)
        markers = meta["markers"]
        for key in ["trail_start", "trail_end", "contact", "foot_l", "foot_r"]:
            for sec in np.atleast_1d(markers[key]):
                assert 0 <= sec <= meta["length"] and abs(sec * 30 - round(sec * 30)) < 1e-4
        assert abs(times[-1] - meta["length"]) < 1e-6
        assert np.allclose(times * 30, np.arange(len(times)), atol=0.0001)
        assert meta["rootMotion"] == [0, 0, 0]
        assert list(k for k in tracks if "translation" in tracks[k]) == ["hips"]
        assert np.allclose(tracks["root"]["rotation"], [0, 0, 0, 1])
        assert all(np.allclose(np.linalg.norm(v["rotation"], axis=1), 1, atol=1e-5) for v in tracks.values())
        assert all(np.isfinite(a).all() for v in tracks.values() for a in v.values())
        if name.startswith("attack") or name in ("heroic_strike","cleave"):
            hand = "off" if name.startswith("attack_oh") else "main"
            groups[hand].append(name)
            assert meta["length"] < periods[hand]
            assert round(markers["trail_start"] * 30) >= 9
            assert meta["event"]["hand"] == hand
        elif not name.startswith("idle"):
            assert markers["contact"] <= 0.2 or name in ("potion","dynamite")
            assert meta["length"] < 1
        if meta["trailHands"]:
            assert markers["trail_start"] < markers["contact"] < markers["trail_end"]
        guard = []
        step = []
        for i in (0, -1):
            pose = []
            for k, v in tracks.items():
                q = v["rotation"][i]
                if k not in ready:
                    ready[k] = q
                pose.extend(q if np.dot(ready[k], q) > 0 else -q)
            pose.extend(tracks["hips"]["translation"][i])
            guard.append(np.array(pose))
        joins.append(guard)
        poses = [
            asset.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()}) for f in range(len(times))
        ]
        targets = {}
        worst = 0
        beat = round(markers["contact"] * 30)
        for s in "lr":
            foot = "foot_" + s
            points = np.array([w["toes_" + s].translation for w in poses])
            for first, last in meta["plantWindows"][foot]:
                sub = points[round(first * 30) : round(last * 30) + 1]
                worst = max(worst, float(np.linalg.norm(sub - sub[0], axis=1).max()))
            hand = spec["sockets"]["hand_" + s]
            loc = V(hand["position"])
            forward = V(hand["forward"])
            weapon = hand["bone"]
            tips = []
            bends = []
            for w in poses:
                m = w[weapon] @ rest[weapon].inverted()
                tip = m @ (loc + forward * 0.83)
                tips.append(tip)
                shaft = m @ loc
                axis = w["hand_" + s].translation - w["forearm_" + s].translation
                bends.append(degrees(axis.angle(shaft - w["hand_" + s].translation)))
            if s in meta["trailHands"]:
                targets[s] = [[round(a, 3) for a in v] for v in tips[beat - 1 : beat + 2]]
            step.append((round(max(bends)), s, int(np.argmax(bends))))
        if strict:
            assert worst < 0.00002, (name, worst)
        rotations = {
            k: np.rad2deg(2 * np.arccos(np.clip((v["rotation"][1:] * v["rotation"][:-1]).sum(axis=1), -1, 1)))
            for k, v in tracks.items()
        }
        maximum = max((round(float(x.max()), 3), k, int(x.argmax() + 1)) for k, x in rotations.items())
        if name in ("potion","dynamite"):
            prop = meta["prop"]
            assert spec["sockets"][prop["socket"]]["bone"] == prop["bone"]
            assert prop["hideWeapon"][0] == prop["attach"][0] < markers["contact"]
            assert markers["contact"] <= prop["attach"][1] <= prop["hideWeapon"][1] < meta["length"]
        assert maximum[0] < 55, (name,maximum)
        if meta["trailHands"]:
            assert round((markers["trail_end"]-markers["contact"])*30) >= 4
        for k in ["hand_l", "hand_r", "head"]:
            assert rotations[k].max() > 0.1
        report = dict(
            frames=len(times),
            contactFrame=beat,
            footDriftMeters=worst,
            gripBend=step,
            stepDegrees=maximum,
            tipSamples=targets,
        )
        audit[name] = report
        print(name, "drift", round(worst * 1000, 4), "mm", step, maximum, targets, flush=True)
    assert len(groups["main"]) == 5 and len(groups["off"]) == 3
    for hand, names in groups.items():
        clips = [info["clips"][k] for k in names]
        longest = max(a["length"] - a["markers"]["contact"] + b["markers"]["contact"] for a in clips for b in clips)
        assert longest < periods[hand]
        print(hand, len(clips)**2, "pairs, longest recovery plus next lead", longest, "limit", periods[hand])
    error = max(float(abs(t[1] - u[0]).max()) for t in joins for u in joins)
    print("Seams", len(joins) ** 2, error, flush=True)
    assert error < 1e-5
    return dict(
        clips=audit, joins=len(joins) ** 2, joinMaxAbsError=error, totalFrames=sum(a["frames"] for a in audit.values())
    )


def hits(asset, audit):
    from contact import Targets

    target = Targets()
    rest = asset.world()
    for clip, times, tracks in asset.clips():
        meta = clip["extras"]
        if not meta["trailHands"]:
            continue
        name = clip["name"]
        row = audit["clips"][name]
        c = row["contactFrame"]
        for s in meta["trailHands"]:
            bone = "weapon_" + s
            frames, points = [], []
            for f in range(c - 2, c + 3):
                w = asset.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()})
                delta = w[bone] @ rest[bone].inverted()
                item = 'shield' if name=='shield_bash' else s
                frames.append(target.overlaps(item, delta))
                if f==c:
                    contact_count = target.overlaps(item, delta, head_only=True)
                    assert contact_count > 0, (name, item, "striking surface")
                    row.setdefault("strikingIntersections", {})[s] = contact_count
                points.append([round(x, 3) for x in delta @ target.tips[item]])
            print("Touch", name, s, frames, points[2], flush=True)
            row.setdefault("targetIntersections", {})[s] = frames
            row["tipSamples"][s] = points
