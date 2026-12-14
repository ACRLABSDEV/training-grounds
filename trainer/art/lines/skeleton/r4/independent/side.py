from json import dumps
from math import cos, dist, hypot
from statistics import median

from survey import bar, call, font, here

movie = bar / "motion" / "game_fight_2.mp4"
observed = {
    224: [(885, 580), (885, 598), (855, 601), (833, 604)],
    236: [(887, 583), (888, 602), (852, 598), (832, 600)],
    248: [(884, 581), (884, 599), (855, 602), (834, 606)],
    260: [(887, 581), (886, 601), (852, 600), (833, 603)],
    272: [(883, 580), (884, 599), (856, 602), (834, 603)],
    284: [(888, 583), (888, 602), (854, 600), (834, 600)],
}


def calibrated(crop, frame):
    a = [
        "magick",
        crop,
        "-sample",
        "744x624!",
        "-bordercolor",
        "#141b22",
        "-border",
        "40x36",
        "-font",
        font,
        "-pointsize",
        "12",
        "-fill",
        "#ffffff",
    ]
    paths = []
    for x in range(0, 124, 5):
        u = 40 + x * 6
        paths.append(f"line {u},36 {u},660")
        a.extend(["-annotate", f"+{u - 12}+26", str(x + 800)])
    for y in range(2, 104, 5):
        v = 36 + y * 6
        paths.append(f"line 40,{v} 784,{v}")
        a.extend(["-annotate", f"+5+{v + 4}", str(y + 528)])
    call(
        *a,
        "-stroke",
        "#cceeef55",
        "-draw",
        " ".join(paths),
        "-stroke",
        "none",
        "-annotate",
        "+40+680",
        f"f{frame}",
        here / f"side{frame}.png",
    )


def measure(knee, ankle):
    px = dist(knee, ankle)
    example = hypot(knee[0] - ankle[0], (knee[1] - ankle[1]) / cos(0.3855))
    return {
        "knee": knee,
        "ankle": ankle,
        "lengthPx": round(px, 2),
        "readLimitsPx": [round(px - 4, 2), round(px + 4, 2)],
        "planarExamplePx": round(example, 2),
    }


def render(data):
    cmd = ["magick", "-size", "1280x1032", "xc:#101922"]
    aqua, gold = "#76f6f3", "#ffe27a"

    def label(x, y, message, color="#edf6ff", size=18, weight=""):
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

    label(32, 46, "Owner captures    /    Side run", size=30, weight=" Bold")
    label(
        32,
        80,
        "Fight 2    /    Six successive split strides at 12-frame intervals, enlarged 4×. All lengths are native pixels.",
        "#abc0d4",
        20,
    )
    for i, r in enumerate(data):
        left, top = 32 + 416 * (i % 3), 149 + 413 * (i // 3)
        label(left, top - 14, f"f{r['frame']}", size=21, weight=" Bold")
        cmd.extend(
            [
                "(",
                here / r["crop"],
                "-crop",
                "96x88+14+4",
                "+repage",
                "-sample",
                "384x352!",
                ")",
                "-geometry",
                f"+{left}+{top}",
                "-composite",
            ]
        )
        for tag, shade, offset in [("trailing", gold, 76), ("leading", aqua, 238)]:
            a = r[tag]
            label(left + offset, top - 14, "{} {:.1f} px".format(tag, a["lengthPx"]), shade, 17, " Bold")
            x, y = a["knee"]
            z, w = a["ankle"]
            u, v, m, n = left + 4 * (x - 814), top + 4 * (y - 532), left + 4 * (z - 814), top + 4 * (w - 532)
            lines = f"line {u},{v} {m},{n} circle {u},{v} {u + 8},{v} circle {m},{n} {m + 8},{n}"
            for color, thickness in [("#080d16af", "3.5"), (shade, "1.5")]:
                cmd.extend(["-fill", "none", "-stroke", color, "-strokewidth", thickness, "-draw", lines])
    label(
        32,
        965,
        "Rings show the estimated knee and ankle bends, each with a 2 px reading radius. Allow ±4 px per projected distance.",
        "#abc0d4",
        18,
    )
    label(
        32,
        998,
        "Armor obscures the joints. The actual hip, thigh length, off-axis angle and depth remain uncertain.",
        "#abc0d4",
        18,
    )
    call(*cmd, "-depth", "8", here / "side_landmarks.png")


if __name__ == "__main__":
    selection = "+".join(f"eq(n\\,{frame})" for frame in observed)
    call(
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-i",
        movie,
        "-vf",
        f"select={selection},crop=124:104:800:528",
        "-fps_mode",
        "passthrough",
        "-start_number",
        "0",
        here / "stride%02d_native.png",
    )
    data = []
    for i, (frame, positions) in enumerate(observed.items()):
        crop = here / f"stride{i:02d}_native.png"
        calibrated(crop, frame)
        data.append(
            {
                "frame": frame,
                "crop": crop.name,
                "grid": f"side{frame}.png",
                "leading": measure(*positions[:2]),
                "trailing": measure(*positions[2:]),
            }
        )
    for phase in ("leading", "trailing"):
        for field in ("lengthPx", "planarExamplePx"):
            values = [record[phase][field] for record in data]
            print(phase, field, "median", round(median(values), 2), "span", min(values), max(values))
    record = {
        "source": "gauntlet/bar/motion/game_fight_2.mp4",
        "origin": "Top-left edge. Native px at 1728x1118. Zero-based frames.",
        "planarExample": "Sensitivity at pitch 0.3855 rad and zero forward depth difference, in equivalent pixels.",
        "observations": data,
    }
    (here / "side_landmarks.json").write_text(dumps(record, indent=2) + "\n")
    render(data)
