import itertools
from math import hypot
from subprocess import run

from boards import (
    Sheet,
    amber,
    bg,
    bold,
    faint,
    jade,
    mono,
    panel,
    rule,
    stone,
    white,
)

from balance import guard
from frame import CHECKS, CLIPS, HERE, IMAGES, NEXT, STUDIES, read
from rigio import Rig

CYAN = "#76c5ef"
GOLD = "#ffbd72"
INK = "#0b1219"
DIM = "#263b46"
RED = "#ff9f94"
OLIVE = "#ceb693"
CLOUD = "#bdccd4"
TINT = "#2e2228"


class Page(Sheet):
    def __init__(self, w, h, id, title, detail):
        super().__init__(
            w,
            h,
            "WARRIOR     /     SKELETON                                      R04     +     " + id,
            title,
            detail,
        )
        self.width = w
        self.height = h
        self.box(w - 172, 47, w - 48, 54, jade)
        self.box(w - 172, 65, w - 93, 68, rule)

    def draw(self, shape, color, stroke="none", width=1):
        self.args.extend(
            [
                "-fill",
                color,
                "-stroke",
                stroke,
                "-strokewidth",
                str(width),
                "-draw",
                shape,
                "-stroke",
                "none",
                "-strokewidth",
                "1",
            ]
        )

    def dot(self, x, y, r, color, outline="none", width=1):
        self.draw(f"circle {x},{y} {x + r},{y}", color, outline, width)

    def line(self, x, y, u, v, color, width=1):
        self.draw(f"line {x},{y} {u},{v}", "none", color, width)

    def dashed(self, x, y, u, v, color, width=1):
        dx, dy = u - x, v - y
        length = hypot(dx, dy)
        for i in range(0, int(length), 11):
            a, b = i / length, min(1, (i + 6) / length)
            self.line(x + dx * a, y + dy * a, x + dx * b, y + dy * b, color, width)

    def center(self, x, y, label, size=24, color=white):
        self.text(int(x - len(label) * size * 0.3008), y, label, size, color, mono)

    def foot(self, a, b):
        y = self.height - 74
        self.box(48, y, self.width - 48, y + 1, rule)
        self.text(48, y + 44, a, 23, CLOUD)
        self.text(self.width - 48 - round(len(b) * 12.1), y + 44, b, 20, jade, mono)

    def finish(self, name):
        STUDIES.mkdir(exist_ok=True)
        self.save(STUDIES / (name + ".png"))


def stature():
    spec = read(NEXT / "skeleton.json")
    p = spec["proportions"]
    page = Page(
        2952,
        1586,
        "01    /    BIND",
        "Longer limbs and a smaller crown",
        "All views share a floor and scale.    360 px / m     •     Orthographic     •     Relaxed A-pose     •     Bare practice meshes",
    )
    ground = 242 + 522 + round(1.38 * 360)
    for h, text in [
        (spec["height"], "2.687"),
        (2.42, "2.420"),
        (p["shoulderHeight"], "2.225"),
        (1.80, "1.800"),
        (p["hipHeight"], "1.487"),
        (0.82327, "0.823"),
        (0.148, "0.148"),
        (0, "0.000"),
    ]:
        y = ground - round(h * 360)
        color = jade if text in ["2.687", "2.225", "1.487", "0.823"] else faint
        page.box(146, y, 2904, y + 1, rule if h else faint)
        page.text(45, y + 7, text, 22, color, mono)
    for x, w, file, desc, col in [
        (156, 432, "human-front", "HUMAN    1.80 m", stone),
        (584, 748, "old-front", "R03    /    2.42 m", OLIVE),
        (1334, 748, "next-front", "R04    /    2.687 m", jade),
        (2043, 424, "next-side", "R04    /    SIDE", jade),
        (2470, 424, "old-side", "R03    /    SIDE", OLIVE),
    ]:
        page.image(IMAGES / (file + ".png"), x, 242)
        page.center(x + w / 2, 1322, desc, 23, col)
    for x, text, detail in [
        (86, "+23%  LONG BONES", "Arm and leg segments"),
        (750, "55.4%  HIP HEIGHT", "Up from 51.1% of stature"),
        (1460, "304 mm  HEAD BUDGET", "Chin to crown on the planned body"),
        (2203, "43 mm  HELM BUDGET", "Maximum rise above the crown"),
    ]:
        page.text(x, 1410, text, 31, white, bold)
        page.text(x, 1456, detail, 25, faint)
    page.foot(
        "Horizontal guides show metres from the floor. The cyan levels mark R04 crown, shoulder, hip and knee.",
        "REST    /    01",
    )
    page.finish("proportions")

    ground = 298 + 522 + round(1.38 * 360)
    groups = [(47, 432, 748, "front", "FRONT"), (1250, 308, 424, "side", "SIDE"), (2005, 432, 748, "back", "BACK")]
    page = Page(
        3250,
        1674,
        "02    /    ORTHOGRAPHIC",
        "The frame from three sides",
        "360 px / m    •    Human reference 1.80 m     •     Staged proxy 2.687 m     •     Relaxed hands     •     Braid and tusks included",
    )
    for x, u, v, angle, label in groups:
        page.box(x, 229, x + u + v, 1375, panel)
        page.text(x + 30, 275, label, 28, white, mono)
        for h in [spec["height"], p["shoulderHeight"], 1.8, p["hipHeight"], 0.82327, 0.148, 0]:
            y = ground - round(h * 360)
            page.box(x, y, x + u + v, y + 1, rule if h else faint)
        page.image(IMAGES / f"human-{angle}.png", x, 298)
        page.image(IMAGES / f"next-{angle}.png", x + u, 298)
        page.center(x + u / 2, 1351, "HUMAN", 21, stone)
        page.center(x + u + v / 2, 1351, "WARRIOR", 21, jade)
    for x, number, label in [
        (51, "559 mm", "Shoulder joint span"),
        (831, "261 mm", "Hip joint span"),
        (1611, "267 mm", "Head base ahead of pelvis"),
        (2412, "628 mm", "Ankle span in the bind pose"),
    ]:
        page.text(x, 1478, number, 50, jade, bold)
        page.text(x, 1539, label, 29, CLOUD)
    page.foot(
        "All three pairs use the same scale. The pelvis offset and arm angles for the guard are separate pose keys.",
        "ORTHOGRAPHIC    /    02",
    )
    page.finish("orthographic")


def contacts(key, preview=False):
    from visuals import RET_CENTER as center
    from visuals import RET_H as h
    from visuals import RET_PPM as ppm
    from visuals import RET_W as w

    raw = read(CHECKS / key / "contacts.json")
    data = raw["markers"]
    ident = {"live": "LIVE INPUT", "r3": "R03 INPUT", "update": "LATER EXPORT"}[key]
    view = "Grounding the longer legs" if preview else "Contact frames on both skeletons"
    detail = (
        "Same upper body keys. The preview adds 250.47 mm at the hips and solves both legs to the earlier ankle targets."
        if preview
        else "Original clip keys, including absolute pelvis height. Every view shares a floor and scale. Red shading marks the space below ground."
    )
    gutter = 24
    W = 96 + 4 * w + 3 * gutter
    page = Page(W, 3314, ("06" if preview else "05") + "    /    " + ident, view, detail)
    page.text(48, 245, "R    MAIN", 25, GOLD, mono)
    page.text(282, 245, "L    OFF", 25, CYAN, mono)
    page.dot(548, 237, 7, white)
    page.text(569, 245, "Grip", 23, white)
    page.dot(696, 237, 8, bg, white, 2)
    page.text(719, 245, "Trail tip", 23, white)
    page.text(
        964,
        245,
        "Marker positions are projected onto the figure. The idle marker is a timing reference.",
        24,
        faint,
    )
    page.text(W - 510, 245, raw["clipHash"][:16] + "    /    30 FPS", 22, jade, mono)
    labels = (
        [("raw", "R04   UNCHANGED KEYS"), ("preview", "R04   LEG SOLVE")]
        if preview
        else [("old", "R03"), ("raw", "R04")]
    )
    top = 340
    for row, clip in enumerate(CLIPS):
        m = data[clip]
        y = top + row * 719
        page.text(48, y - 27, clip, 33, white, bold)
        page.text(389, y - 27, f"f{m['frame']:02}    {m['seconds']:.3f} s", 23, jade, mono)
        right, left = [m[s]["grip"]["previewDistance" if preview else "rawDistance"] * 1000 for s in "rl"]
        page.text(788, y - 27, "Grip travel from R03", 24, CLOUD)
        page.text(1080, y - 27, f"R   {right:.1f} mm", 23, GOLD, mono)
        page.text(1345, y - 27, f"L   {left:.1f} mm", 23, CYAN, mono)
        depth = min(m["r"]["soleY"][1], m["l"]["soleY"][1])
        page.text(W - 572, y - 27, f"R04 raw low sole   {1000 * depth:+.0f} mm", 23, RED, mono)
        for col in range(4):
            suffix = "side" if col < 2 else "rear"
            tag, text = labels[col % 2]
            ox = 48 + col * (w + gutter)
            floor = y + h * 0.5 + center[1] * ppm
            page.box(ox, y, ox + w, y + h, panel)
            page.box(ox, round(floor) + 1, ox + w, y + h, TINT)
            page.line(ox, round(floor), ox + w, round(floor), faint, 1)
            for height in [1, 2]:
                page.line(ox, round(floor - height * ppm), ox + w, round(floor - height * ppm), DIM)
            page.text(
                ox + 22, y + 35, suffix.upper() + "    /    " + text, 20, jade if tag != "old" else stone, mono
            )
            page.image(IMAGES / key / f"{clip}-{tag}-{suffix}.png", ox, y)
            for side, tone in [("l", CYAN), ("r", GOLD)]:

                def xy(k, tracks=m[side], which=tag, suffix=suffix, ox=ox, floor=floor):
                    px, py, pz = tracks[k][which]
                    u = pz - center[2] if suffix == "side" else center[0] - px
                    return round(ox + w / 2 + ppm * u), round(floor - ppm * py)

                x1, y1 = xy("grip")
                x2, y2 = xy("tip")
                page.dashed(x1, y1, x2, y2, tone, 2)
                page.dot(x1, y1, 7, tone, INK, 2)
                page.dot(x2, y2, 8, INK, tone, 3)
    page.foot(
        "Model space   /   Forward is right in the side view   /   Rear view looks along +Z   /   180 px per metre",
        "PROXY    /    " + ident,
    )
    page.finish(("grounded-" if preview else "retarget-") + key)


def posture():
    page = Page(
        2790,
        2022,
        "03    /    CARRIAGE",
        "The head stays level through the bow",
        "Right-side orthographic view    •    258 px / m    •    The dots follow the pelvis, four spinal links, neck and head.    •    The armature stays in the A-pose at rest.",
    )
    rig = Rig(NEXT)
    for j, (name, u, angle, detail) in enumerate(
        [
            ("next-base", 0, "00°", "BIND"),
            ("bend1", 0.25, "11.5°", "LOAD"),
            ("bend2", 0.5, "23°", "SHIFT"),
            ("bend3", 0.75, "34.5°", "SETTLE"),
            ("bend4", 1.0, "46°", "DEEP TEST"),
            ("suggested", 1.0, "35°", "GUARD"),
        ]
    ):
        x = 48 + 453 * j
        y = 314
        page.box(x, 223, x + 428, 1088, panel)
        page.text(x + 20, 280, angle, 38, jade, bold)
        page.text(x + 185, 277, detail, 24, CLOUD, mono)
        page.line(x, y + 720, x + 427, y + 720, rule, 1)
        page.image(IMAGES / f"{name}-profile.png", x + 2, y)
        world = guard(rig, 7, name != "suggested", u)

        def xy(n, world=world, x=x, y=y):
            _, v, w = world[n][:3, 3]
            return (round(x + 214 + (w - 0.14) * 258), round(y + 369 + (1.36 - v) * 258))

        labels = ["hips", "spine_01", "spine_02", "spine_03", "spine_04", "neck", "head"]
        for a, b in itertools.pairwise(labels):
            page.line(*xy(a), *xy(b), INK, 5)
            page.line(*xy(a), *xy(b), amber, 2)
        for label in labels:
            page.dot(*xy(label), 5, white if label in ["head", "neck"] else amber, INK, 2)
        u, v = xy("head")
        page.dashed(u + 4, v - 24, x + 400, v - 24, jade, 2)
        page.text(x + 23, 1061, "NECK  " + ["0°", "-6.5°", "-13°", "-19.5°", "-26°", "-20°"][j], 21, faint, mono)
        page.text(x + 231, 1061, "HEAD  " + ["0°", "-5°", "-10°", "-15°", "-20°", "-15°"][j], 21, faint, mono)
    for x, title, col in [(48, "35°    /    STARTING GUARD", jade), (1400, "46°    /    RANGE TEST", amber)]:
        page.text(x, 1156, title, 30, col, mono)
        for j, key in enumerate(["neck", "shoulder", "pelvis"]):
            u = x + j * 447
            page.box(u, 1188, u + 440, 1560, panel)
            p = "suggested" if x == 48 else "bend4"
            page.image(IMAGES / f"{p}-{key}.png", u, 1188)
            page.center(u + 220, 1606, ["THROAT", "SHOULDER", "HIP FOLD"][j], 23, white)
    page.box(48, 1651, 2742, 1652, rule)
    for x, text, detail, extra in [
        (48, "0   intersections", "26 samples on two paths from rest", "All non-adjacent triangle pairs tested"),
        (970, "0°   head pitch", "Counter-rotation at neck and skull", "Upper chest yaw is cancelled at the neck"),
        (
            1871,
            "250.47 mm   hip rise",
            "Difference in ankle-to-hip height at rest",
            "Solve planted feet after lifting the hips",
        ),
    ]:
        page.text(x, 1742, text, 42, white, bold)
        page.text(x, 1809, detail, 28, CLOUD)
        page.text(x, 1857, extra, 27, faint)
    page.foot(
        "The last panel is an independent guard proposal. The deeper test also lowers and shifts the hips farther back.",
        "FLEXION    /    03",
    )
    page.finish("guard")


def bends():
    from pose import cases

    page = Page(
        2738,
        2485,
        "04    /    BENDING",
        "Skin at the working limits",
        "Start sample at 20%    /    End sample at 100%     •     16 motions, 5 increments each, both sides     •     160 poses with no non-adjacent triangle intersections",
    )
    for i, (key, name, label, hint, *_) in enumerate(cases):
        x = 48 + 666 * (i % 4)
        y = 234 + 536 * (i // 4)
        page.box(x, y, x + 644, y + 513, panel)
        page.text(x + 20, y + 49, name, 30, white, bold)
        page.text(x + 20, y + 91, label, 22, jade, mono)
        for j in range(2):
            u = x + 8 + j * 317
            page.box(u, y + 120, u + 312, y + 432, INK)
            page.image(IMAGES / "deformation" / f"{key}-{j}.png", u, y + 120)
        page.text(x + 17, y + 485, hint, 23, CLOUD)
    page.foot(
        "Isolated exercises on the exported skin. The images follow each joint. Angles refer to the movement beyond the relaxed bind pose.",
        "DEFORMATION    /    04",
    )
    page.finish("deformation")


def write_all():
    stature()
    posture()
    bends()
    comparison()
    weights()
    stance()
    passes()
    for label in ["r3", "live"]:
        contacts(label)
        contacts(label, True)


def comparison():
    root = HERE.parents[3]
    bar = root / "gauntlet" / "bar" / "screens"
    old = root / "gauntlet/rounds/r3/verdicts/warrior/work/play/play2x_idle_combat_050.png"
    for src, stem in [
        (bar / "live_out_of_combat.jpg", "owner"),
        (bar / "live_combat_c.jpg", "combat-c"),
        (old, "critic-r3"),
    ]:
        run(["magick", src, "-crop", "288x288+1584+1000", "+repage", IMAGES / (stem + ".png")], check=True)
    page = Page(
        2250,
        1560,
        "07    /    PLAY CAMERA",
        "What changes at play distance",
        "Native crops from 3456 × 2234 views. Game and R03 are equipped. The practice figures have no gear. The hand and foot positions come from the indicated poses.",
    )
    groups = [
        ("owner", "GAME   /   CLEAR", "149 × 84", "1.77", "Plate width", amber),
        ("combat-c", "GAME   /   FIGHT", "141 × 81", "1.74", "Plates  •  ~92 incl. hands", amber),
        ("critic-r3", "R03   /   EQUIPPED", "~175 × 125", "1.40", "Critic estimate", amber),
        ("old-at15-play", "R03   /   IDLE", "178 × 116", "1.54", "Bare  •  0.50 s", stone),
        ("next-at15-play", "R04   /   IDLE", "176 × 112", "1.57", "Same keys  •  0.50 s", jade),
        ("oblique-play", "R04   /   GUARD", "176 × 95", "1.85", "Player camera", jade),
        ("oblique-rear", "R04   /   REAR", "173 × 106", "1.64", "Straight behind", jade),
    ]
    for j, (file, label, size, ratio, sub, col) in enumerate(groups):
        x = 48 + j * 311
        page.center(x + 144, 257, label, 20, col)
        page.box(x, 285, x + 288, 573, panel)
        page.image(IMAGES / (file + ".png"), x, 285)
        page.center(x + 144, 624, size, 25, white)
        page.center(x + 144, 671, "H/W   " + ratio, 22, col)
        page.center(x + 144, 709, sub, 17, CLOUD)
    page.box(48, 757, 2202, 758, rule)
    page.text(48, 820, "Same pixels enlarged 2×", 34, white, bold)
    page.text(
        698, 820, "Crops retain the relative sizes. The game camera shows an almost straight rear view.", 25, faint
    )
    large = [
        ("owner", "OWNER STILL"),
        ("critic-r3", "R03  EQUIPPED"),
        ("next-at15-play", "R04  OLD IDLE"),
        ("oblique-play", "R04  NEW GUARD"),
        ("oblique-rear", "R04  REAR"),
    ]
    for j, (name, label) in enumerate(large):
        x = 48 + 435 * j
        page.box(x, 861, x + 411, 1325, panel)
        page.image(IMAGES / (name + ".png"), x, 861, "-crop", "206x232+41+56", "+repage", "-sample", "200%")
        page.center(x + 206, 1371, label, 23, jade if j >= 2 else stone)
    page.text(
        48,
        1446,
        "Width includes the fingers on the bare rigs. The game’s median across the plates is 1.77 and across the visible arms is 1.70.",
        24,
        CLOUD,
    )
    page.foot(
        "54° vertical • 22.1° down • 23.8° off rear for player views • 0° for straight rear • H × W in native pixels",
        "PLAY    /    07",
    )
    page.finish("play-distance")


def passes():
    page = Page(
        2610,
        1854,
        "08    /    ITERATION",
        "Making space for the hands",
        "The same player camera, scaled by stature, at each pass. Side views share a scale. The owner crop is a fixed reference for every pass.",
    )
    columns = [
        (1, "01", "Conservative reach"),
        (2, "02", "Longer and narrower"),
        (3, "03", "Open the elbows"),
        (4, "04", "Stagger the arms"),
        (7, "05–07", "Refine the skin"),
        (8, "GUARD", "Turn the hips 13°"),
    ]
    for i, (idx, seq, label) in enumerate(columns):
        x = 48 + 421 * i
        folder = HERE / "trials" / str(idx)
        final = idx == 8
        data = (
            read(CHECKS / "oblique-summary.json")["oblique"]["play"]
            if final
            else read(folder / "trial.json")["guard"]["play"]
        )
        page.box(x, 234, x + 402, 1671, panel)
        page.text(x + 18, 289, seq, 30, jade if final else stone, mono)
        page.text(x + 18, 343, label, 29, white, bold)
        page.image(IMAGES / "owner.png", x + 57, 380)
        page.text(x + 18, 720, "PLAYER   /   BARE", 19, faint, mono)
        page.image(IMAGES / "oblique-play.png" if final else folder / "guard-play.png", x + 57, 741)
        page.text(
            x + 18,
            1063,
            "H/W   "
            + format(data["HW"], ".2f")
            + "     HAND   "
            + format(data["handDepthFromCrown"] * 100, ".0f")
            + "%",
            21,
            jade,
            mono,
        )
        page.line(x + 18, 1096, x + 381, 1096, rule, 2)
        if final:
            page.image(IMAGES / "oblique-side-large.png", x + 28, 1115, "-flop", "-resize", "346x514")
        else:
            page.image(folder / "guard-side-ortho.png", x + 57, 1112, "-resize", "284x519!")
    page.text(
        48,
        1732,
        "Hand depth is the crown-to-lowest-finger distance as a share of projected height. The owner’s shorter poses have a median of 71%.",
        26,
        CLOUD,
    )
    page.foot(
        "The repeated reference is the out-of-combat still. All play crops keep native pixels. The last profile is mirrored for alignment.",
        "TRIALS    /    08",
    )
    page.finish("passes")


def weights():
    page = Page(
        2350,
        1612,
        "09    /    WEIGHTS",
        "Where to carry the bend",
        "Staged skin    •    Upper row shows one twist joint at a time at rest. Lower row shows the surface under the 46° bend.",
    )
    page.text(48, 258, "Twist influence", 34, white, bold)
    page.text(553, 258, "Blue grey    /    no weight", 23, faint, mono)
    page.text(1136, 258, "Gold    /    fully weighted", 23, amber, mono)
    for i, (n, label) in enumerate(
        [("upper_arm", "Upper arm"), ("forearm", "Forearm"), ("thigh", "Thigh"), ("shin", "Shin")]
    ):
        x = 48 + 568 * i
        page.box(x, 304, x + 548, 741, INK)
        page.image(IMAGES / f"twist-{n}.png", x, 304)
        page.center(x + 274, 791, label.upper(), 25, CLOUD)
    page.box(48, 837, 2302, 838, rule)
    page.text(48, 903, "Area change", 34, white, bold)
    page.text(553, 903, "Orange    /    compressed", 23, amber, mono)
    page.text(1136, 903, "Grey    /    unchanged", 23, faint, mono)
    page.text(1700, 903, "Cyan    /    stretched", 23, jade, mono)
    for i, (n, label) in enumerate(
        [("cervical", "Neck"), ("delt", "Shoulder fold"), ("core", "Spine"), ("hip", "Hip crease")]
    ):
        x = 48 + 568 * i
        page.box(x, 945, x + 548, 1382, INK)
        page.image(IMAGES / f"area-{n}.png", x, 945)
        page.center(x + 274, 1435, label.upper(), 25, CLOUD)
    page.foot(
        "The color compares incident triangle area with rest area at each vertex. The analysis tables use individual triangles.",
        "SKIN    /    09",
    )
    page.finish("weights")


def stance():
    page = Page(
        2698,
        1530,
        "10    /    GUARD",
        "A low, forward carry for the player camera",
        "35° forward pitch    •    13° turn from the hips    •    Level head    •    Left foot leads by 430 mm    •    Hands unarmed for the posture test",
    )
    for i, (label, desc) in enumerate(
        [("front", "FRONT"), ("side", "SIDE"), ("back", "REAR"), ("three", "THREE QUARTER")]
    ):
        x = 48 + 656 * i
        page.box(x, 231, x + 632, 1206, panel)
        page.image(IMAGES / f"oblique-{label}-large.png", x, 222)
        page.center(x + 316, 1181, desc, 23, jade)
    page.text(48, 1285, "At play size", 34, white, bold)
    page.text(
        48,
        1343,
        "Both hands clear the legs in the player view. The smaller gap measures 3.8 px at 3456 wide. Check again after fitting gloves.",
        26,
        CLOUD,
    )
    page.foot(
        "The shoulders carry the arms forward. The leg solve fixes the ankles and leaves the root at the origin.",
        "POSE ONLY    /    10",
    )
    page.finish("stance")
