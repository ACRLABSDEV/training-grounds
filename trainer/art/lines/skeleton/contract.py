import json
import math


def specification():
    bones = []
    sockets = {}

    def point(v):
        return [round(value, 6) for value in v]

    def bone(name, parent, a, b, role="body"):
        bones.append({"name": name, "parent": parent, "head": point(a), "tail": point(b), "roll": 0.0, "role": role})
        return name

    def chain(parent, names, positions, role="body"):
        for n, a, b in zip(names, positions[:-1], positions[1:], strict=True):
            parent = bone(n, parent, a, b, role)

    def socket(name, parent, position, forward, up):
        sockets[name] = {"bone": parent, "position": point(position), "forward": point(forward), "up": point(up)}

    bone("root", None, (0, 0, 0), (0, 0.2, 0), "motion")
    chain(
        "root",
        ["hips", "spine_01", "spine_02", "spine_03", "spine_04", "neck", "head"],
        [
            (0, 1.245, -0.065),
            (0, 1.397, -0.043),
            (0, 1.54, -0.024),
            (0, 1.695, -0.04),
            (0, 1.849, -0.026),
            (0, 1.996, 0.04),
            (0, 2.137, 0.18),
            (0, 2.42, 0.206),
        ],
    )
    bone("jaw", "head", (0, 2.179, 0.235), (0, 2.077, 0.384))
    chain(
        "head",
        ["braid_01", "braid_02", "braid_03", "braid_04"],
        [(0, 2.336, 0.117), (0, 2.279, -0.055), (0, 2.12, -0.19), (0, 1.921, -0.273), (0, 1.705, -0.297)],
        "secondary",
    )
    chain(
        "hips",
        ["tabard_01", "tabard_02", "tabard_03"],
        [(0, 1.374, 0.136), (0, 1.21, 0.177), (0, 1.042, 0.215), (0, 0.866, 0.254)],
        "secondary",
    )
    socket("back", "spine_04", (0, 1.815, -0.235), (0, 0, -1), (0, 1, 0))
    socket("head_top", "head", (0, 2.42, 0.206), (0, 0, 1), (0, 1, 0))
    for side, s in [("l", 1), ("r", -1)]:

        def n(label, side=side):
            return f"{label}_{side}"

        def p(x, y, z, s=s):
            return (s * x, y, z)

        def limb(label, parent, a, b):
            bone(n(label), parent, a, b)
            bone(n(label + "_twist"), n(label), [(x + y) / 2 for x, y in zip(a, b)], b, "twist")

        shoulder, elbow, wrist, knuckle = (
            p(0.324, 1.922, 0.052),
            p(0.545, 1.508, 0.02),
            p(0.732, 1.107, 0.179),
            p(0.797, 0.927, 0.236),
        )
        bone(n("clavicle"), "spine_04", p(0.041, 1.916, 0.104), shoulder)
        limb("upper_arm", n("clavicle"), shoulder, elbow)
        limb("forearm", n("upper_arm"), elbow, wrist)
        bone(n("hand"), n("forearm"), wrist, knuckle)
        bone(n("pauldron"), n("clavicle"), p(0.257, 1.99, 0.023), p(0.455, 1.936, 0.039), "secondary")
        grip = p(0.722, 0.968, 0.217)
        bone(n("weapon"), n("hand"), grip, p(0.722, 1.052, 0.505), "secondary")
        socket(n("hand"), n("weapon"), grip, (0, 0.28, 0.96), (0, 0.96, -0.28))
        chain(
            n("hand"),
            [n(f"thumb_{i:02}") for i in range(1, 4)],
            [p(0.731, 1.052, 0.239), p(0.683, 1.005, 0.299), p(0.658, 0.944, 0.325), p(0.647, 0.891, 0.32)],
        )
        for digit, offset, length in [("index", 0.066, 0.94), ("middle", 0, 1), ("ring", -0.066, 0.86)]:
            chain(
                n("hand"),
                [n(f"{digit}_{i:02}") for i in range(1, 4)],
                [
                    p(0.797 + dx * length, 0.927 + 0.28 * offset - dy * length, 0.236 + offset * k + dz * length)
                    for dx, dy, dz, k in [
                        (0, 0, 0, 1),
                        (0.021, 0.087, 0.026, 1.12),
                        (0.019, 0.154, 0.046, 1.21),
                        (-0.003, 0.203, 0.061, 1.26),
                    ]
                ],
            )
        hip, knee, ankle, ball = (
            p(0.155, 1.237, -0.059),
            p(0.24, 0.697, 0.116),
            p(0.304, 0.148, -0.071),
            p(0.353, 0.069, 0.172),
        )
        limb("thigh", "hips", hip, knee)
        limb("shin", n("thigh"), knee, ankle)
        bone(n("foot"), n("shin"), ankle, ball)
        bone(n("toes"), n("foot"), ball, p(0.38, 0.051, 0.328))
        for i, (x, z, tx, tz) in enumerate(
            [(0.282, 0.193, 0.287, 0.353), (0.354, 0.181, 0.384, 0.344), (0.425, 0.159, 0.47, 0.301)], 1
        ):
            bone(n(f"toe_{i:02}"), n("toes"), p(x, 0.062, z), p(tx, 0.047, tz))
        socket(n("hip"), "hips", p(0.259, 1.327, -0.044), (s, 0, 0), (0, 1, 0))

    return {
        "version": 1,
        "units": "meters",
        "up": "+Y",
        "forward": "+Z",
        "left": "+X",
        "height": 2.42,
        "restPose": "Relaxed A-pose, palms inward, thumbs forward, knees soft, feet turned out. Sole Y=0. Crown excludes hair.",
        "space": "All points and socket basis vectors are absolute in rest model space. Suffixes are anatomical. Blender (x,-z,y), EditBone.roll in radians after conversion. Parent without connecting. Bone local +Y runs head to tail.",
        "socketSpace": "Bind to socket.bone at position in rest model space, then follow its rest-relative transform. Hand sockets follow weapon pivots. Forward is the long axis out of the grip.",
        "twist": "Parallel half-length children. Drive local Y with a share of axial rotation. They never carry the next joint.",
        "fixed": "Tusks follow head. No independent tusk joints.",
        "proportions": dict(
            height=2.42,
            shoulderJointSpan=0.648,
            hipJointSpan=0.31,
            ankleSpan=0.608,
            hipHeight=1.237,
            shoulderHeight=1.922,
            headBaseForwardOfHips=0.245,
            handLength=0.409,
            footLength=0.54,
            fingersPerHand=3,
            thumbsPerHand=1,
            toesPerFoot=3,
            segmentsPerFinger=3,
            **{
                label + "Length": round(math.dist(b["head"], b["tail"]), 5)
                for label in ["upper_arm", "forearm", "thigh", "shin"]
                for b in bones
                if b["name"] == label + "_l"
            },
        ),
        "sockets": sockets,
        "bones": bones,
    }


def publish(path):
    spec = specification()
    seen = set()
    for b in spec["bones"]:
        assert b["name"] not in seen and (b["parent"] in seen or b["name"] == "root")
        assert math.dist(b["head"], b["tail"]) > 0.01
        seen.add(b["name"])
    assert all(v["bone"] in seen for v in spec["sockets"].values())
    if not path.exists():
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(spec, indent=2) + "\n")
        path.hardlink_to(tmp)
        tmp.unlink()
    assert json.loads(path.read_text()) == spec, "Frozen skeleton mismatch"
    return spec
