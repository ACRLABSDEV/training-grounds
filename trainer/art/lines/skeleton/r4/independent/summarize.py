from json import dumps
from pathlib import Path
from statistics import median
from subprocess import run

from survey import movie_frames

here = Path(__file__).resolve().parent
observations = [
    ("Out of combat", "out_of_combat", "compact", 1683, 1767, 1085, 1234, 1099, 1080, 1190, 1724, 5, 5, 4, 5),
    ("Combat C", "combat_c", "compact", 1687, 1768, 1103, 1244, 1115, 1097, None, 1728, 6, 6, 5, None),
    ("Fight 1   f0", "g1_f0", "compact", 843, 883, 546, 616, 552, 544, 596, 861, 3, 3, 2, 3),
    ("Fight 1   f60", "g1_f60", "compact", 848, 888, 546, 618, 553, 544, 592, 867, 4, 3, 2, 3),
    ("Fight 2   f15", "g2_f15", "compact", 842, 882, 546, 617, 552, 544, 597, 860, 3, 3, 2, 3),
    ("Fight 2   f120", "g2_f120", "compact", 848, 888, 544, 615, 551, 542, 595, 866, 3, 3, 2, 3),
    ("Fight 1   f90", "g1_f90", "stride", 844, 884, 542, 629, 549, 540, 591, 865, 4, 3, 2, 3),
    ("Fight 2   f45", "g2_f45", "stride", 845, 884, 541, 629, 548, 539, 590, 862, 4, 3, 2, 3),
    ("Fight 2   f495", "g2_f495", "stride", 843, 883, 545, 626, 551, 543, 592, 861, 4, 3, 2, 3),
]
outer = {
    "out_of_combat": (1683, 1767, 5),
    "combat_c": (1681, 1773, 10),
    "g1_f0": (841, 883, 4),
    "g1_f60": (847, 888, 4),
    "g2_f15": (841, 882, 4),
    "g2_f120": (845, 888, 4),
    "g1_f90": (844, 885, 4),
    "g2_f45": (844, 884, 4),
    "g2_f495": (843, 884, 4),
}


def ratio(a, b, da, db):
    return [round(v, 4) for v in [a / b, (a - da) / (b + db), (a + da) / (b - db)]]


def analyze(row):
    name, grid, group, x0, x1, top, bottom, collar, point, hand, center, dh, dw, db, dg = row
    if grid.startswith("g"):
        path = f"motion/game_fight_{grid[1]}.mp4"
        frame = int(grid.split("_f")[1])
        crop = f"g{grid[1]}_{movie_frames[int(grid[1])].index(frame):02d}_native.png"
        canvas = [1728, 1118]
    else:
        path = f"screens/live_{grid}.jpg"
        frame = None
        crop = f"{grid}_native.png"
        canvas = [3456, 2234]
    h, w = bottom - top, x1 - x0
    xl, xr, dx = outer[grid]
    return {
        "label": name,
        "group": group,
        "path": "gauntlet/bar/" + path,
        "grid": grid + ".png",
        "crop": crop,
        "frame": frame,
        "canvas": canvas,
        "pauldronX": [x0, x1],
        "headCenterX": center,
        "crownY": top,
        "bootY": bottom,
        "collarY": collar,
        "headPointY": point,
        "gloveY": hand,
        "heightPx": h,
        "pauldronWidthPx": w,
        "heightWidth": ratio(h, w, dh, dw),
        "envelopeX": [xl, xr],
        "envelopePx": xr - xl,
        "heightEnvelope": ratio(h, xr - xl, dh, dx),
        "windowFraction": ratio(h, canvas[1], dh, 0),
        "crownBand": ratio(collar - top, h, db, dh),
        "pointBand": ratio(collar - point, bottom - point, db, dh),
        "gloveDepth": ratio(hand - top, h, dg, dh) if hand else None,
        "readErrorPx": {"height": dh, "pauldronWidth": dw, "envelope": dx, "headBand": db, "gloveDepth": dg},
    }


def sheet(rows):
    navy = "#101922"
    ink = "#edf6ff"
    dim = "#abc0d4"
    aqua = "#76f6f3"
    amber = "#ffe27a"
    pink = "#ff99ea"
    cmd = ["magick", "-size", "1152x1864", "xc:" + navy]

    def label(x, y, message, color=ink, size=18, weight=""):
        face = f"/System/Library/Fonts/Supplemental/Arial{weight}.ttf"
        cmd.extend(
            [
                "-stroke",
                "none",
                "-fill",
                color,
                "-font",
                face,
                "-pointsize",
                str(size),
                "-annotate",
                f"+{x}+{y}",
                message,
            ]
        )

    def lines(paths, color):
        for shade, width in [("#080d16af", "3.5"), (color, "1.5")]:
            cmd.extend(["-fill", "none", "-stroke", shade, "-strokewidth", width, "-draw", paths])

    label(32, 46, "Owner captures    /    Rear silhouette", size=30, weight=" Bold")
    label(
        32,
        79,
        "Native pixels. Stills at 2× and video at 4× for inspection. Zero-based frame indices at 30 fps.",
        dim,
        19,
    )
    label(32, 112, "Height and plate span", aqua, 19, " Bold")
    label(298, 112, "Head points, crown, collar", amber, 19, " Bold")
    label(603, 112, "Low glove", pink, 19, " Bold")
    label(770, 112, "W = plate span     A = with arms", dim, 18)
    for i, a in enumerate(rows):
        left = 32 + 378 * (i % 3)
        upper = 171 + 539 * (i // 3)
        unit = 2 if a["frame"] is None else 4
        s = 4 // unit
        crop = here / a["crop"]
        g = f"+{left}+{upper}"
        cmd.extend(
            [
                "(",
                str(crop),
                "-crop",
                f"{80 * s}x{105 * s}+0+{13 * s}",
                "+repage",
                "-sample",
                "320x420!",
                ")",
                "-geometry",
                g,
                "-composite",
            ]
        )

        def x(p, base=left, mul=unit, offset=824 * s):
            return base + mul * (p - offset)

        def y(p, base=upper, mul=unit, offset=533 * s):
            return base + mul * (p - offset)

        l, r = map(x, a["pauldronX"])
        t, b = y(a["crownY"]), y(a["bootY"])
        c, point, n = x(a["headCenterX"]), y(a["headPointY"]), y(a["collarY"])
        p, q = upper + 12, left + 294
        label(left, upper - 14, a["label"], size=21, weight=" Bold")
        label(left + 164, upper - 14, "H/W %.2f" % (a["heightWidth"][0] + 0.000001), aqua, 17, " Bold")
        label(left + 254, upper - 14, "H/A %.2f" % (a["heightEnvelope"][0] + 0.000001), dim, 17, " Bold")
        lines(f"line {l},{p} {r},{p} line {l},{p - 4} {l},{t + 39} line {r},{p - 4} {r},{t + 39}", aqua)
        lines(f"line {q},{t} {q},{b} line {r + 8},{t} {q + 5},{t} line {c - 23},{b} {q + 5},{b}", aqua)
        lines(
            f"line {c - 49},{point} {c - 25},{point} line {c - 18},{t} {c + 18},{t} line {c - 18},{n} {c + 18},{n}",
            amber,
        )
        if a["gloveY"] is not None:
            h = y(a["gloveY"])
            xh = l + 8 if i in (0, 2, 3, 4, 6) else r - 14
            lines(f"line {xh - 17},{h} {xh + 17},{h}", pink)
        label(
            left,
            upper + 447,
            f"H {a['heightPx']}    W {a['pauldronWidthPx']}    A {a['envelopePx']}",
            ink,
            17,
            " Bold",
        )
        label(left + 198, upper + 447, f"{100 * a['windowFraction'][0]:.1f}% of window", dim, 17)
        label(
            left,
            upper + 472,
            "Head band  {:.1f}%    with points  {:.1f}%".format(100 * a["crownBand"][0], 100 * a["pointBand"][0]),
            amber,
            17,
        )
    label(
        32,
        1798,
        "Height runs from the central crown to the lowest visible boot. Width spans the outer shoulder plates.",
        dim,
        18,
    )
    label(
        32,
        1828,
        "The head band ends at the collar. The last row shows longer strides. Read limits and coordinates accompany this sheet.",
        dim,
        18,
    )
    run(cmd + ["-depth", "8", str(here / "landmarks.png")], check=True)


if __name__ == "__main__":
    data = [analyze(row) for row in observations]
    meta = {
        "origin": "Upper left at 0,0. Native pixel edge estimates. Frame indices start at zero.",
        "bounds": "Ratio arrays contain nominal, lower, upper. Limits reflect edge choices only.",
        "observations": data,
    }
    (here / "landmarks.json").write_text(dumps(meta, indent=2) + "\n")
    for group in ("compact", "stride"):
        for metric in ("heightWidth", "heightEnvelope", "windowFraction", "crownBand", "pointBand", "gloveDepth"):
            records = [row[metric] for row in data if row["group"] == group and row[metric] is not None]
            values, lower, upper = zip(*records)
            print(
                group,
                metric,
                "median",
                round(median(values), 4),
                "span",
                min(values),
                max(values),
                "bounds",
                min(lower),
                max(upper),
            )
    sheet(data)
