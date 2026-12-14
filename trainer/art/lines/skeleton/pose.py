from math import radians, sqrt

import bpy
from mathutils import Matrix
from mathutils import Quaternion as Q
from surface import blender


def rotation(axis, angle):
    return Q(blender(axis), radians(angle))


def x(t):
    return rotation((1, 0, 0), t)


def y(t):
    return rotation((0, 1, 0), t)


def z(t):
    return rotation((0, 0, 1), t)


def neutral(rig):
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


def turn(rig, bone, q):
    pb = rig.pose.bones[bone]
    frame = pb.bone.matrix_local.to_quaternion()
    pb.rotation_quaternion = frame.inverted() @ q @ frame


def absolute(rig, bone, q):
    pb = rig.pose.bones[bone]
    parent = pb.parent
    parent_rotation = parent.matrix.to_quaternion() @ parent.bone.matrix_local.to_quaternion().inverted()
    turn(rig, bone, parent_rotation.inverted() @ q)
    bpy.context.view_layer.update()


def solve(rig, chain, target, pole, orient):
    upper, lower, end = [rig.pose.bones[k] for k in chain]
    origin = upper.head.copy()
    axis = target - origin
    length = axis.length
    axis.normalize()
    tangent = (pole - axis * axis.dot(pole)).normalized()
    a, b = upper.bone.length, lower.bone.length
    assert abs(a - b) < length < a + b, (upper.name, length, a + b)
    fraction = (a * a - b * b + length * length) / (2 * length)
    knee = origin + axis * fraction + tangent * sqrt(a * a - fraction * fraction)

    def point(b, delta):
        v = b.bone.tail_local - b.bone.head_local
        absolute(rig, b.name, v.rotation_difference(delta))

    point(upper, knee - origin)
    point(lower, target - knee)
    absolute(rig, end.name, orient)
    assert (end.head - target).length < 1.0e-5


def fingers(rig, side, t):
    sign = 1 if side == "l" else -1
    for digit in ["index", "middle", "ring"]:
        for i, angle in enumerate([69, 71, 45], 1):
            turn(rig, f"{digit}_0{i}_{side}", rotation((0, 0.28, 0.96), -sign * angle * t))
    for i, angle in enumerate([-19, 4, 8], 1):
        turn(rig, f"thumb_0{i}_{side}", z(-sign * t * [17, 1, -12][i - 1]) @ x(t * angle))


def guard(rig, rev):
    neutral(rig)
    if rev == 1:
        return
    wide = rev == 3
    hip = rig.pose.bones["hips"]
    hip.location = hip.bone.matrix_local.to_quaternion().inverted() @ blender(
        (-0.037 if wide else 0, -0.105 if wide else -0.074, -0.024)
    )
    turn(rig, "hips", y(-9 if wide else 0))
    for j in range(1, 5):
        turn(rig, f"spine_0{j}", x(3.7 if wide else 2.4) @ y(-3.4 if wide else 0) @ z(-1 if wide else 0))
    turn(rig, "neck", x(-6) @ y(12 if wide else 0))
    turn(rig, "head", x(-8) @ y(10 if wide else 0))
    for i in range(1, 5):
        turn(rig, f"braid_0{i}", z((-7 if wide else 0) * [1, 1, 0.5, -0.3][i - 1]) @ x(7 if i < 3 else 0))
    for s, side in [(1, "l"), (-1, "r")]:
        turn(rig, f"clavicle_{side}", z(7 * s) @ y(-6 * s))
        bpy.context.view_layer.update()
        plant = (0.406 * s, 0.148, 0.204 if s == 1 else -0.37) if wide else (0.36 * s, 0.148, -0.071)
        solve(
            rig,
            ["thigh_" + side, "shin_" + side, "foot_" + side],
            blender(plant),
            blender((s * 0.385, 0, 1)),
            y(-4 if s == 1 else -12) if wide else Q(),
        )
        wrist = (0.729, 1.596, 0.975) if s == 1 else (-0.737, 1.184, 0.333)
        if not wide:
            wrist = (s * 0.44, 1.186, 0.608)
        solve(
            rig,
            ["upper_arm_" + side, "forearm_" + side, "hand_" + side],
            blender(wrist),
            blender((s * 0.92, -0.94, -0.72)),
            y(-s * 23) @ z(-s * 29) @ x(-78 if wide and s == 1 else -46),
        )
        fingers(rig, side, 0.85)
    bpy.context.view_layer.update()


cases = [
    (
        "trunk",
        "Spine / four links",
        "32° bow  +  44° turn",
        "Distribute across lumbar and rib rings.",
        (0, 1.68, 0.095),
        137,
        1.32,
        ["spine_02", "spine_04"],
    ),
    (
        "head",
        "Neck and head",
        "55° turn  +  16° nod",
        "Keep the throat clear of the chin.",
        (0, 2.15, 0.155),
        78,
        0.77,
        ["neck"],
    ),
    (
        "jaw",
        "Jaw hinge",
        "22° opening",
        "Blend the cheek. Leave tusks on the skull.",
        (0.04, 2.185, 0.3),
        65,
        0.51,
        ["jaw"],
    ),
    (
        "reach",
        "Clavicle and shoulder",
        "20° lift  +  105° raise",
        "Fan the deltoid into the upper chest.",
        (0.333, 1.934, 0.05),
        15,
        1.07,
        ["upper_arm_l"],
    ),
    (
        "humerus",
        "Upper arm roll",
        "56° axial",
        "Fade in the twist below the deltoid.",
        (0.457, 1.655, 0.023),
        -12,
        0.78,
        ["upper_arm_twist_l"],
    ),
    (
        "elbow",
        "Elbow hinge",
        "98° additional flexion",
        "Spread compression across the inner fold.",
        (0.54, 1.526, 0.064),
        70,
        0.62,
        ["forearm_l"],
    ),
    (
        "radius",
        "Forearm roll",
        "80° axial",
        "Keep the elbow quiet. Follow the wrist.",
        (0.655, 1.262, 0.105),
        -28,
        0.79,
        ["forearm_twist_l"],
    ),
    (
        "wrist",
        "Wrist",
        "52° palm flexion",
        "Carry the palm across the wrist crease.",
        (0.73, 1.076, 0.202),
        8,
        0.47,
        ["hand_l"],
    ),
    (
        "digits",
        "Grip",
        "59° / 60° / 38° curl",
        "Blend the palm into each base knuckle.",
        (0.745, 0.918, 0.232),
        -29,
        0.524,
        ["middle_01_l", "index_02_l", "ring_02_l", "thumb_02_l"],
    ),
    (
        "hip",
        "Hip flexion",
        "92° forward",
        "Keep the gluteal arc out of the groin.",
        (0.164, 1.227, 0.04),
        97,
        0.84,
        ["thigh_l"],
    ),
    (
        "femur",
        "Thigh roll",
        "38° axial",
        "Protect the groin. Carry the knee.",
        (0.195, 0.956, 0.012),
        -10,
        0.867,
        ["thigh_twist_l"],
    ),
    (
        "knee",
        "Knee hinge",
        "92° additional flexion",
        "Hold the kneecap. Widen the rear fold.",
        (0.233, 0.7, 0.075),
        100,
        0.78,
        ["shin_l"],
    ),
    (
        "tibia",
        "Shin roll",
        "24° axial",
        "Taper through the calf to the ankle.",
        (0.266, 0.391, 0.012),
        13,
        0.786,
        ["shin_twist_l"],
    ),
    (
        "ankle",
        "Ankle",
        "24° up  to  36° down",
        "Support the instep with two extra rings.",
        (0.303, 0.135, 0.058),
        93,
        0.666,
        ["foot_l"],
    ),
    (
        "ball",
        "Ball and toes",
        "42° lift  +  12° fan",
        "Separate the three toe pads at the ball.",
        (0.366, 0.107, 0.168),
        55,
        0.465,
        ["toes_l", "toe_01_l", "toe_03_l"],
    ),
    (
        "braid",
        "Braid",
        "12° / 14° / 12° / 8°",
        "Feather the root. Clear the upper back.",
        (0.077, 2.017, -0.147),
        162,
        1.005,
        ["braid_01", "braid_03"],
    ),
]


def exercise(rig, key, t, mirror=False):
    neutral(rig)

    def move(label, q):
        if mirror:
            if label.endswith(("_l", "_r")):
                label = label[:-1] + ("r" if label[-1] == "l" else "l")
            q = Q((q.w, q.x, -q.y, -q.z))
        turn(rig, label, q)

    def roll(label, following, angle):
        b = rig.pose.bones[label + "_l"].bone
        move(label + "_twist_l", Q((b.tail_local - b.head_local).normalized(), radians(t * angle)))
        move(following + "_l", Q((b.tail_local - b.head_local).normalized(), radians(t * angle)))

    if key == "knee":
        move("upper_arm_r", z(-55))
    if key == "trunk":
        for j in range(1, 5):
            move(f"spine_0{j}", x(8 * t) @ y(11 * t))
    elif key == "head":
        move("neck", y(26 * t) @ x(8 * t))
        move("head", y(29 * t) @ x(8 * t))
    elif key == "jaw":
        move("jaw", x(22 * t))
    elif key == "reach":
        move("clavicle_l", z(20 * t))
        move("upper_arm_l", z(105 * t))
    elif key == "humerus":
        roll("upper_arm", "forearm", 56)
    elif key == "elbow":
        move("forearm_l", rotation((-0.874, -0.464, -0.128), 98 * t))
    elif key == "radius":
        roll("forearm", "hand", 80)
    elif key == "wrist":
        move("hand_l", rotation((0, 0.28, 0.96), -52 * t))
    elif key == "digits":
        fingers(rig, "r" if mirror else "l", 0.85 * t)
    elif key == "hip":
        move("upper_arm_r", x(62) @ z(-25))
        move("thigh_l", x(-92 * t))
        move("upper_arm_l", x(62) @ z(25))
    elif key == "femur":
        roll("thigh", "shin", 38)
    elif key == "knee":
        move("upper_arm_l", z(55))
        move("shin_l", x(92 * t))
    elif key == "tibia":
        roll("shin", "foot", 24)
    elif key == "ankle":
        move("foot_l", rotation((1, 0, -0.19), 60 * t - 24))
    elif key == "ball":
        move("toes_l", rotation((1, 0, -0.19), -42 * t))
        for j in range(1, 4):
            move(f"toe_0{j}_l", y((j - 2) * 12 * t))
    elif key == "braid":
        for j, angle in enumerate([12, 14, 12, 8], 1):
            move(f"braid_0{j}", z(angle * t))
    else:
        raise ValueError(key)
    bpy.context.view_layer.update()
