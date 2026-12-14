from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from boards import Sheet, bold, faint, jade, mono, panel, rule, stone, white
from surface import blender

from balance import grounded
from contract_check import sha
from folios import CLOUD, CYAN, DIM, GOLD, INK, RED, TINT, Page
from frame import CHECKS, CLIPS, HERE, NEXT, SOURCE, STUDIES, put, read
from rigio import Binary, Rig, turn
from studio import collision, render, skin_mesh, start, update

SCALE = 148
W, H, TOP = 1920, 1120, 256
BASE = 1.40
COLS = [340, 960, 1580]
ROWS = [280, 840]
TAGS = ["old", "raw", "preview"]
TITLES = ["R03    /    PUBLISHED", "R04    /    SAME KEYS", "R04    /    LEG SOLVE"]
COLOURS = [stone, jade, jade]


def frames(clip, count, marker):
    if clip == "idle_combat":
        return range(marker - 15, marker + 16)
    return range(count)


def screen(side, col, row):
    axis = turn("y", 90 if row == 0 else 180)
    dx = (COLS[col] - W * 0.5) / SCALE - (0.21 if row == 0 else -0.06)
    dy = (H * 0.5 - ROWS[row]) / SCALE - BASE
    return side @ axis.T + np.array([dx, dy, 0])


def xy(p):
    return round(W / 2 + p[0] * SCALE), round(TOP + H / 2 - p[1] * SCALE)


def background(path, clip, index, info):
    s = Sheet(
        W,
        TOP + H + 92,
        "WARRIOR    /    R04       +       MOTION CHECK            " + str(index + 1) + "   OF   4",
        clip,
        "Side above, rear below     /     The red band is below ground     /     Raw tracks in the middle, hip lift and leg solve on the right",
    )
    s.text(1275, 54, info["clipHash"][:16], 21, faint, mono)
    s.text(1643, 54, "30 FPS    /    ½×", 21, faint, mono)
    s.text(1360, 118, "R   MAIN", 24, GOLD, mono)
    s.text(1580, 118, "L   OFF", 24, CYAN, mono)
    for col, x in enumerate(COLS):
        for row, y in enumerate(ROWS):
            y += TOP
            f = round(y + SCALE * BASE)
            s.box(x - 300, y - 275, x + 300, y + 275, panel)
            s.box(x - 300, f + 1, x + 300, y + 275, TINT)
            s.box(x - 300, f, x + 300, f, faint)
            for j in [1, 2, 3]:
                s.box(x - 300, f - j * SCALE, x + 300, f - j * SCALE, DIM)
            if not row:
                s.text(x - 278, TOP - 14, TITLES[col], 22, COLOURS[col], mono)
    y = TOP + H + 52
    s.text(43, y, "GRIP SHIFT FROM R03", 21, CLOUD, mono)
    s.box(328, y - 11, 589, y - 7, rule)
    s.save(path)


def panel_frame(path, base, cg, record, t, marker):
    p = object.__new__(Page)
    p.args = ["magick", str(base)]
    p.image(cg, 0, TOP)
    p.text(610, 116, f"f{record['frame']:03}     {record['frame'] / 30:.3f} s", 30, white, mono)
    if marker == record["frame"]:
        p.text(1020, 116, "IDLE MARKER" if record["clip"] == CLIPS[0] else "CONTACT", 30, GOLD, bold)
    for col, key in enumerate(TAGS):
        for i, hue in enumerate([GOLD, CYAN]):
            pt = np.array(record[key]["grips"][i])
            for row in [0, 1]:
                u, v = xy(screen(pt, col, row))
                p.dot(u, v, 6, hue, INK, 2)
            if col:
                drift = np.linalg.norm(pt - record["old"]["grips"][i])
                p.text(
                    COLS[col] - 265 + 262 * i, TOP + H + 52, f"{'RL'[i]}  {1000 * drift:5.1f} mm", 26, hue, mono
                )
        if col == 1:
            floor = record[key]["minY"]
            p.text(COLS[col] - 273, TOP + H - 14, f"Low sole   {1000 * floor:+.0f} mm", 22, RED, mono)
    p.box(328, TOP + H + 40, round(328 + 261 * t), TOP + H + 44, jade)
    p.save(path)


def stage_light():
    start()
    for obj in bpy.context.scene.objects:
        if obj.type != "LIGHT" or obj.hide_render:
            continue
        centre = blender((0, 1.28, 0))
        obj.location = 2.7 * (obj.location - centre)
        obj.data.energy *= 7.29
        obj.data.size *= 2.7


def draw(material, sample=False):
    base = CHECKS / "live"
    info = read(base / "contacts.json")
    stats = read(base / "ik-keys.json")
    path = HERE / "tested" / "warrior_clips.glb"
    assert sha(path) == info["clipHash"]
    old, new = Rig(SOURCE), Rig(NEXT)
    stage_light()
    old.colors *= [1.76, 0.86, 0.785]
    library = Binary(path)
    rigs = [old, new, new]
    objects = [[skin_mesh(r, r.xyz, material) for _ in ROWS] for r in rigs]
    sequence, measurements = [], []
    with TemporaryDirectory(dir=CHECKS) as wd:
        tmp = Path(wd)
        bg, image = tmp / "matte.png", tmp / "cg.png"
        for ci, clip in enumerate(CLIPS):
            background(bg, clip, ci, info)
            contact = info["markers"][clip]
            marker = contact["frame"]
            selected = frames(clip, stats[clip]["samples"], marker)
            assert min(selected) >= 0 and max(selected) < stats[clip]["samples"]
            for j, f in enumerate(selected):
                if sample and f != marker:
                    continue
                keys = library.keys(clip, f)
                a, b = old.fk(keys), new.fk(keys)
                c, lift = grounded(old, new, a, b)
                log = {"clip": clip, "frame": f, "lift": lift}
                for col, (r, w, tag) in enumerate(zip(rigs, [a, b, c], TAGS)):
                    pts = r.deform(w)
                    grips = [r.socket(w, "hand_" + k)[:3, 3].tolist() for k in "rl"]
                    log[tag] = {"minY": float(pts[:, 1].min()), "grips": grips, "crossings": collision(r, pts)}
                    if f == marker:
                        for grip, s in zip(grips, "rl"):
                            assert np.linalg.norm(np.array(grip) - contact[s]["grip"][tag]) < 1e-6
                    for row in (0, 1):
                        view = screen(pts, col, row)
                        lo, hi = xy(view.min(0)), xy(view.max(0))
                        assert lo[0] > COLS[col] - 298 and hi[0] < COLS[col] + 298, (clip, f, tag, row, lo, hi)
                        assert hi[1] > TOP + ROWS[row] - 274 and lo[1] < TOP + ROWS[row] + 274, (
                            clip,
                            f,
                            tag,
                            row,
                            lo,
                            hi,
                        )
                        update(objects[col][row], view)
                render(image, W, H, [0, 0, 0], 0, 0, H / SCALE, samples=7)
                idx = len(measurements)
                output = CHECKS / f"still-{clip}.png" if sample else tmp / f"plate{idx:04}.png"
                panel_frame(output, bg, image, log, j / (len(selected) - 1), marker)
                repeats = 27 if f == marker else 2
                sequence += [idx] * repeats
                measurements.append(log)
                print("Motion", idx, clip, f, [sum(log[key]["crossings"].values()) for key in TAGS], flush=True)
        if sample:
            return
        for i, k in enumerate(sequence):
            (tmp / f"view{i:04}.png").hardlink_to(tmp / f"plate{k:04}.png")
        dest = STUDIES / "retarget-motion.mp4"
        run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-y",
                "-framerate",
                "30",
                "-i",
                str(tmp / "view%04d.png"),
                "-c:v",
                "libx264",
                "-threads",
                "4",
                "-preset",
                "medium",
                "-crf",
                "15",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(dest),
            ],
            check=True,
        )
        put(
            base / "motion.json",
            {
                "clipHash": info["clipHash"],
                "fps": 30,
                "frames": len(sequence),
                "map": sequence,
                "samples": measurements,
            },
        )
        print("Retarget motion", len(sequence), len(measurements), dest, flush=True)
