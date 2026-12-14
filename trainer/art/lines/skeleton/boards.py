import json
from subprocess import check_output, run

bg = "#111a22"
panel = "#192630"
rule = "#34505c"
faint = "#94abb7"
white = "#f0f5f2"
jade = "#7bd9c4"
amber = "#f3b37c"
stone = "#d6c0a5"
mono = "/System/Library/Fonts/Menlo.ttc"
bold = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
plain = "/System/Library/Fonts/Supplemental/Arial.ttf"


class Sheet:
    def __init__(self, w, h, kicker, title, caption):
        self.args = ["magick", "-size", f"{w}x{h}", "xc:" + bg]
        self.text(48, 54, kicker, 21, jade, mono)
        self.text(46, 122, title, 55, white, bold)
        self.text(48, 166, caption, 25, faint)
        self.box(48, 194, w - 48, 196, rule)

    def text(self, x, y, value, size, color=white, font=plain):
        self.args.extend(["-fill", color, "-font", font, "-pointsize", str(size), "-annotate", f"+{x}+{y}", value])

    def box(self, x, y, r, b, color):
        self.args.extend(["-fill", color, "-draw", f"rectangle {x},{y} {r},{b}"])

    def image(self, path, x, y, *ops):
        self.args.extend(["(", str(path), *ops, ")", "-geometry", f"+{x}+{y}", "-compose", "Over", "-composite"])

    def save(self, path):
        run(self.args + ["-depth", "8", "-strip", str(path)], check=True)


def proportions(here):
    f = here / "pass3"
    s = Sheet(
        2992,
        1414,
        "01    /    WARRIOR     +     BIND POSE",
        "Proportions at rest",
        "Orthographic    /    360 px per metre    /    Shared ground plane    /    Relaxed A-pose",
    )
    s.text(2182, 102, "HUMAN    1.80 m", 29, stone, mono)
    s.text(2600, 102, "TROLL    2.42 m", 29, jade, mono)
    origin = 270
    ground = origin + 468 + round(1.21 * 360)
    for height in [2.42, 1.922, 1.8, 1.237, 0.697, 0.148, 0]:
        y = ground - round(height * 360)
        s.box(155, y, 2944, y + 1, rule if height else faint)
        s.text(49, y + 7, f"{height:.3f}", 22, white if height in (2.42, 0) else faint, mono)
    for i, (name, x, w) in enumerate([("front", 160, 416), ("side", 1270, 200), ("back", 1852, 416)]):
        s.text(x + 15, 253, ["A     FRONT", "B     SIDE", "C     BACK"][i], 24, white, bold)
        s.image(f / f"human-{name}.png", x, origin)
        s.image(f / f"{name}.png", x + w, origin)
        if i < 2:
            r = [1255, 1828][i]
            s.box(r, 226, r + 1, ground, rule)
    for i, (label, big, sub) in enumerate(
        [
            ("SHOULDER SPAN", "648 mm", "Joint centre to centre"),
            ("ARM REACH", "940 mm", "Shoulder to wrist along links"),
            ("HAND LENGTH", "409 mm", "Wrist to middle fingertip"),
            ("LEG LENGTH", "1,157 mm", "Hip to ankle along links"),
            ("STANCE WIDTH", "608 mm", "Ankle centre to centre"),
            ("HEAD LEAD", "245 mm", "Head base ahead of hips"),
        ]
    ):
        x = 49 + 485 * i
        s.text(x, 1242, label, 21, faint, mono)
        s.text(x, 1303, big, 43, jade, bold)
        s.text(x, 1350, sub, 24, white)
    s.save(here / "proportions.png")


def deformation(here, cases):
    f = here / "pass3"
    s = Sheet(
        2116,
        3268,
        "02    /    WARRIOR     +     SKINNING",
        "Joint range and weight transfer",
        "Each strip runs from start to midpoint to limit. Amber shows the selected influence. The dark stripe tracks axial roll.",
    )
    for i, (key, title, extent, note, center, az, height, groups) in enumerate(cases):
        x = 48 + (i // 8) * 1040
        y = 242 + (i % 8) * 374
        s.text(x, y, f"{i + 1:02}", 23, jade, mono)
        s.text(x + 57, y, title, 31, white, bold)
        s.text(x + 536, y, extent, 23, amber, mono)
        for j in range(3):
            x0 = x + 324 * j
            s.box(x0, y + 20, x0 + 313, y + 264, panel)
            s.image(f / f"{key}-{j}.png", x0 + 2, y + 20)
        s.text(x, y + 301, note, 24, white)
        s.box(x, y + 329, x + 967, y + 330, rule)
    s.text(
        48,
        3225,
        "Left limbs shown    /    Linear skinning    /    Four influences per vertex    /    Angles are test inputs relative to the bind pose.",
        23,
        faint,
    )
    s.save(here / "deformation.png")


def trim(path):
    return check_output(
        ["magick", str(path), "-alpha", "extract", "-threshold", "50%", "-format", "%@", "info:"], text=True
    ).strip()


def compare(here):
    live = here.parents[2] / "gauntlet/bar/screens/live_out_of_combat.jpg"
    f = here / "pass3"
    bounds = {}
    for i in (1, 2, 3):
        p = here / f"pass{i}"
        bounds[f"pass{i}"] = trim(p / "play.png")
        run(
            [
                "magick",
                "(",
                str(live),
                "-resize",
                "1728x1117",
                "-crop",
                "210x160+759+496",
                "+repage",
                ")",
                "(",
                str(p / "play.png"),
                "-crop",
                "210x160+759+478",
                "+repage",
                "-background",
                "#623626",
                "-alpha",
                "remove",
                ")",
                "+append",
                "-sample",
                "300%",
                str(p / "comparison.png"),
            ],
            check=True,
        )
    bounds["stage"] = trim(f / "stage.png")
    print("Half-alpha camera boxes", bounds, flush=True)
    (f / "bounds.json").write_text(json.dumps(bounds, indent=2) + "\n")
    sheet = Sheet(
        2092,
        1600,
        "03    /    WARRIOR     +     PLAY DISTANCE",
        "Reading the guard",
        "1728 × 1117 window    /    Identical crop size    /    Original pixels above, fourfold enlargement below",
    )
    for i, (label, path, cy) in enumerate(
        [
            ("LIVE    /    ARMS", live, 576),
            ("01    /    A-POSE", here / "pass1/play.png", 558),
            ("02    /    LOW GUARD", here / "pass2/play.png", 558),
            ("03    /    SPLIT GUARD", f / "play.png", 558),
        ]
    ):
        x = 50 + 501 * i
        sheet.text(x, 247, label, 25, amber if not i else jade, mono)
        ops = [
            "-resize",
            "1728x1117",
            "-crop",
            f"120x130+804+{cy - 65}",
            "+repage",
            "-background",
            "#5a3526",
            "-alpha",
            "remove",
        ]
        sheet.box(x, 270, x + 479, 427, panel)
        sheet.image(path, x + 180, 283, *ops)
        sheet.image(path, x, 442, *ops, "-sample", "400%")
    sheet.box(50, 997, 2041, 999, rule)
    sheet.text(50, 1054, "03    /    CONTACT AND BALANCE", 24, jade, mono)
    sheet.text(50, 1114, "The trailing fist clears the ribs.", 32, white, bold)
    sheet.text(50, 1164, "The forward hand frames the head.", 30, white)
    sheet.text(50, 1212, "A wider base separates the legs.", 30, white)
    sheet.text(50, 1310, "The live crop includes armor and gear.", 23, faint)
    sheet.text(50, 1349, "The proxy shows the bare silhouette.", 23, faint)
    sheet.text(50, 1441, "Source    /    live_out_of_combat.jpg", 21, faint, mono)
    sheet.text(50, 1481, "Proxy     /    Cycles CPU, 29.22° pitch", 21, faint, mono)
    sheet.image(f / "guard.png", 648, 1011, "-resize", "510x550")
    sheet.image(f / "profile.png", 1122, 1011, "-resize", "510x550")
    sheet.text(1646, 1054, "STAGE    /    12.5 m", 23, amber, mono)
    sheet.image(
        f / "stage.png",
        1646,
        1094,
        "-crop",
        "132x144+798+498",
        "+repage",
        "-background",
        panel,
        "-alpha",
        "remove",
        "-sample",
        "300%",
    )
    sheet.save(here / "play-distance.png")


def skeleton(here, spec):
    f = here / "pass3"
    s = Sheet(
        2140,
        1278,
        "04    /    WARRIOR     +     RIG",
        "Rest joints and sockets",
        "Front and side    /    Local +Y follows each link    /    Magenta diamonds mark the six attachment points",
    )

    def line(a, b, tint, width):
        return f"stroke '{tint}' stroke-width {width} fill none line {a[0]},{a[1]} {b[0]},{b[1]}"

    def dot(p, tint, r):
        return f"stroke '{bg}' stroke-width 1.3 fill '{tint}' circle {p[0]},{p[1]} {p[0] + r},{p[1]}"

    pink = "#ff92bd"
    blue = "#8fbcff"
    for profile in (False, True):
        x = 980 if profile else 115
        width = 344 if profile else 666
        s.image(
            f / ("side.png" if profile else "front.png"),
            x,
            245,
            "-channel",
            "A",
            "-evaluate",
            "multiply",
            "0.56",
            "+channel",
        )

        def project(point, profile=profile, x=x, width=width):
            a, b, c = point
            return (round(x + width / 2 + (0.07 - c if profile else a) * 360), round(245 + 468 + (1.21 - b) * 360))

        scene = []
        joints = []
        for bone in spec["bones"]:
            if profile and bone["name"].endswith("_r"):
                continue
            a, b = map(project, (bone["head"], bone["tail"]))
            role = bone["role"]
            tint = {"body": white, "secondary": amber, "twist": jade, "motion": blue}[role]
            w = 6 if role == "twist" else 3.6
            scene.extend([line(a, b, bg, w + 2.5), line(a, b, tint, w)])
            joints.append(dot(a, tint, 4 if role == "twist" else 3.4))
        for name, attachment in spec["sockets"].items():
            if profile and name not in ("back", "head_top"):
                continue
            if not profile and name in ("back", "head_top"):
                continue
            u, v = project(attachment["position"])
            joints.append(
                f"stroke '{bg}' stroke-width 2 fill '{pink}' polygon {u - 10},{v} {u},{v - 10} {u + 10},{v} {u},{v + 10}"
            )
            label_x = u + 23 if u > x + width / 2 else u - 110
            if profile:
                label_x = u + 44 if name == "back" else u + 23
            elif name.startswith("hand"):
                label_x = u + 55 if name == "hand_l" else u - 154
            s.text(label_x, v + 5, name, 19, pink, mono)
        s.args.extend(["-draw", " ".join(scene + joints), "-stroke", "none"])
    s.box(1420, 249, 1421, 1180, rule)
    for j, (title, caption, tint) in enumerate(
        [
            ("Anatomy", "Four spine links and articulated digits", white),
            ("Twist", "Distal half of each long limb segment", jade),
            ("Secondary motion", "Braid, tabard, plates and grip pivots", amber),
            ("Root", "Origin on the ground between the feet", blue),
        ]
    ):
        v = 290 + j * 116
        s.box(1480, v - 12, 1520, v - 6, tint)
        s.text(1550, v, title, 27, tint, bold)
        s.text(1550, v + 39, caption, 23, faint)
    s.text(1480, 801, "SOCKET", 22, pink, mono)
    s.text(1774, 801, "PARENT", 22, pink, mono)
    for j, (name, d) in enumerate(spec["sockets"].items()):
        y = 859 + j * 57
        s.box(1480, y - 37, 2064, y - 36, rule)
        s.text(1480, y, name, 23, white, mono)
        s.text(1774, y, d["bone"], 23, white, mono)
    s.save(here / "joints.png")
