import json
from copy import deepcopy
from dataclasses import dataclass
from math import dist
from pathlib import Path

HERE = Path(__file__).resolve().parent
ART = HERE.parents[2]
SOURCE = HERE / "source"
OUT = ART / "out"
NEXT = ART / "next"
CHECKS = HERE / "checks"
STUDIES = HERE / "studies"
IMAGES = HERE / "frames"
CLIPS = ("idle_combat", "attack_mh", "whirlwind", "execute")


def put(path, doc):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(doc, indent=2, allow_nan=False) + "\n")


def read(path):
    return json.loads(path.read_text())


def bones(spec):
    return {b["name"]: b for b in spec["bones"]}


@dataclass(frozen=True)
class Design:
    leg: float
    trunk: float
    neck: float
    skull: float
    arm: float
    chest: float
    pelvis: float
    shoulder: float
    thigh: float
    biceps: float
    waist: float
    depth: float


TRIALS = {
    1: Design(1.14, 1.04, 1.03, 0.88, 1.14, 0.93, 0.91, 0.939, 0.95, 0.96, 0.94, 0.945),
    2: Design(1.22, 1.075, 1.11, 0.78, 1.24, 0.84, 0.826, 0.849, 0.861, 0.89, 0.84, 0.86),
    3: Design(1.23, 1.08, 1.10, 0.795, 1.23, 0.88, 0.842, 0.863, 0.90, 0.927, 0.835, 0.90),
}

TRIALS[7] = TRIALS[6] = TRIALS[5] = TRIALS[4] = TRIALS[3]


def moved(p, a, b, k=1):
    return [round(y + k * (v - x), 10) for v, x, y in zip(p, a, b)]


def reshape(src, revision):
    d = TRIALS[revision]
    spec = deepcopy(src)
    before, after = bones(src), bones(spec)
    visited = set()

    def setbone(n, start=None, scale=1, offset=1):
        b = after[n]
        parent = b["parent"]
        assert parent in visited or not parent
        if start is None:
            start = moved(before[n]["head"], before[parent]["head"], after[parent]["head"], offset)
        if start == "connect":
            start = after[parent]["tail"]
        b["head"] = [round(v, 10) for v in start]
        b["tail"] = moved(before[n]["tail"], before[n]["head"], start, scale)
        visited.add(n)

    setbone("root", [0, 0, 0])
    setbone("hips", [0, 0.156 + 1.089 * d.leg, -0.077 + 0.012 * d.leg], d.trunk)
    for j in range(1, 5):
        setbone("spine_0" + str(j), "connect", d.trunk)
    setbone("neck", "connect", d.neck)
    setbone("head", "connect", d.skull)
    setbone("jaw", scale=d.skull, offset=d.skull)
    for i, f in enumerate((1.045, 1.065, 1.02, 1.02), start=1):
        setbone("braid_0" + str(i), "connect" if i > 1 else None, f, d.skull)
    h = after["hips"]["head"]
    v = after["spine_04"]["head"]
    setbone("tabard_01", [0, h[1] + 0.129 * d.trunk, h[2] + 0.201 * d.depth], 1.1)
    for n in ["tabard_02", "tabard_03"]:
        setbone(n, "connect", 1.1)
    sockets = spec["sockets"]
    sockets["head_top"]["position"] = after["head"]["tail"]
    sockets["back"]["position"] = [
        0,
        round(v[1] - 0.034 * d.trunk, 8),
        round(v[2] - 0.209 * d.depth + (0.007 if revision >= 7 else 0), 8),
    ]
    for s, sign in [("_l", 1), ("_r", -1)]:
        clav = [sign * 0.041 * d.shoulder, v[1] + 0.067 * d.trunk, v[2] + 0.130 * d.depth]
        setbone("clavicle" + s, clav, d.shoulder)
        setbone("upper_arm" + s, "connect", d.arm)
        setbone("forearm" + s, "connect", d.arm)
        setbone("hand" + s, "connect")
        setbone("pauldron" + s, scale=d.shoulder, offset=d.shoulder)
        setbone("weapon" + s)
        for digit in ["thumb", "index", "middle", "ring"]:
            for i in range(1, 4):
                setbone(f"{digit}_0{i}" + s, "connect" if i > 1 else None)
        setbone("thigh" + s, [sign * 0.155 * d.pelvis, h[1] - 0.008, h[2] + 0.006], d.leg)
        setbone("shin" + s, "connect", d.leg)
        setbone("foot" + s, "connect")
        setbone("toes" + s, "connect")
        for i in range(1, 4):
            setbone(f"toe_0{i}" + s)
        for n, k in [("upper_arm", d.arm), ("forearm", d.arm), ("thigh", d.leg), ("shin", d.leg)]:
            setbone(n + "_twist" + s, scale=k, offset=k)
        sockets["hand" + s]["position"] = after["weapon" + s]["head"]
        sockets["hip" + s]["position"] = [
            round(sign * (0.259 * d.pelvis + (0.004 if revision >= 7 else 0)), 8),
            round(h[1] + 0.082 * d.trunk, 8),
            round(h[2] + 0.021 * d.depth, 8),
        ]
    assert len(visited) == len(after) == 74
    spec["height"] = after["head"]["tail"][1]
    p = spec["proportions"]
    p.update(
        height=spec["height"],
        shoulderJointSpan=2 * after["upper_arm_l"]["head"][0],
        hipJointSpan=2 * after["thigh_l"]["head"][0],
        ankleSpan=2 * after["foot_l"]["head"][0],
        hipHeight=after["thigh_l"]["head"][1],
        shoulderHeight=after["upper_arm_l"]["head"][1],
        headBaseForwardOfHips=round(after["head"]["head"][2] - h[2], 8),
    )
    for n in ["upper_arm", "forearm", "thigh", "shin"]:
        b = after[n + "_l"]
        p[n + "Length"] = round(dist(b["head"], b["tail"]), 7)
    p.update(
        headScaleFromR3=d.skull,
        chestWidthScaleFromR3=d.chest,
        pelvisWidthScaleFromR3=d.pelvis,
        waistWidthScaleFromR3=d.waist,
        trunkDepthScaleFromR3=d.depth,
        spineScaleFromR3=d.trunk,
        armLengthScaleFromR3=d.arm,
        legLengthScaleFromR3=d.leg,
        chinToCrownTarget=round(0.3825 * d.skull, 5),
        helmetRiseBudget=round(0.016 * spec["height"], 5),
    )
    if revision >= 6:
        spec["ranges"] = guard_ranges()
    return spec


def guard_ranges():
    joints = {}
    for n, start, end, tip in [
        (
            "hips",
            7,
            10,
            "Pitch from the pelvis. Shift it back 170 to 223 mm and down 71 to 118 mm. Solve the legs to fixed ankle goals.",
        ),
        ("spine_01", 6, 8, "Keep the belt line coupled to the pelvis."),
        ("spine_02", 7, 9, "Share the bend with both adjacent lumbar rings."),
        ("spine_03", 8, 10, "Carry the whole rib cage. Keep the armpit fold free."),
        ("spine_04", 7, 9, "Finish the arc here. Add 5 degrees of negative Y after pitch for the left lead."),
        (
            "neck",
            -20,
            -26,
            "Undo the chest yaw with positive Y of 5 degrees before extension. Keep the throat open.",
        ),
        ("head", -15, -20, "Complete the counter-pitch to hold the gaze level. The tusks are rigid to this joint."),
    ]:
        joints[n] = {"guardX": start, "deepX": end, "note": tip}
    for side, clavicle, upper, thigh, shin in [
        ("l", [-16, -1], [-43, -54, 5], [-25.37, -34.13], [5.68, 11.39]),
        ("r", [11, 5], [-36, -47, -6], [-10.59, -20.08], [13.78, 21.88]),
    ]:
        joints["clavicle_" + side] = {
            "guardAndDeepYZ": clavicle,
            "isolatedLiftZ": 20 if side == "l" else -20,
            "note": "Protract before moving the humerus. The plate follows the clavicle.",
        }
        joints["upper_arm_" + side] = {
            "guardX": upper[0],
            "deepX": upper[1],
            "guardAndDeepZ": upper[2],
            "isolatedRaiseZ": 105 if side == "l" else -105,
            "note": "Cancel the trunk pitch to hang the arm forward. Keep the elbow away from the ribs.",
        }
        joints["thigh_" + side] = {
            "guardX": thigh[0],
            "deepX": thigh[1],
            "isolatedFlexionX": -92,
            "note": "IK hip flexion, including pelvic compensation. Keep the opposite adductor free.",
        }
        joints["shin_" + side] = {
            "guardX": shin[0],
            "deepX": shin[1],
            "isolatedFlexionX": 92,
            "note": "IK knee rotation beyond the soft bend in the bind pose.",
        }
    return {
        "units": "degrees",
        "space": "Rest model axes. Use right-handed rotations on column vectors. Append the listed rotations to the parent deformation. X tips the trunk forward. For legs X is the X term in Rz Ry Rx after the ankle solve.",
        "scope": "Tested examples from rest on the bare proxy. Guard and deep poses lean 35 and 46 degrees. Isolated excursions were tested separately. These are neither hard limits nor an animation.",
        "joints": joints,
        "secondary": "Carry the braid at 53%, 16%, -25% and -10% of the trunk pitch in sequence from the root. Recheck clearance with armor.",
    }
