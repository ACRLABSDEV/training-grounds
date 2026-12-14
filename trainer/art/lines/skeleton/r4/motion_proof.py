from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import numpy as np
from boards import Sheet, amber, bold, faint, jade, mono, panel, rule, white

from balance import camera_plan, pose, staged_guard
from frame import CHECKS, NEXT, STUDIES, put
from rigio import Rig, turn
from studio import collision, render, skin_mesh, start, update


def smooth(x):
    return x * x * x * (10 + x * (-15 + 6 * x))


def motion(r, i):
    if i <= 42:
        t = smooth(i / 42)
        return staged_guard(r, t=t), 35 * t
    t = smooth((i - 42) / 30)
    a, h, legs = camera_plan(r)
    d, h2, _ = camera_plan(r, True)
    for n, ops in a.items():
        assert [u[0] for u in ops] == [u[0] for u in d[n]]
        a[n] = [(l, (1 - t) * v + t * end[1]) for (l, v), end in zip(ops, d[n])]
    return pose(r, a, (1 - t) * np.array(h) + t * np.array(h2), legs), 35 + 11 * t


def background(path):
    board = Sheet(
        1760,
        1116,
        "WARRIOR    /    R04       +       DEFORMATION STUDY",
        "From rest into guard",
        "Three orthographic views of the staged skin     /     30 fps     /     +Y up     /     metres",
    )
    board.box(48, 220, 1712, 1009, panel)
    for x in [648, 1110]:
        board.box(x, 221, x + 1, 1009, rule)
    for t in [0, 1.0, 2.0]:
        y = 226 + 388 + round((1.35 - t) * 255)
        board.box(48, y, 1712, y + 1, faint if t == 0 else rule)
    for x, word in [(76, "THREE QUARTER"), (676, "SIDE"), (1138, "BACK")]:
        board.text(x, 266, word, 22, jade, mono)
    board.text(48, 1081, "Head level", 26, white, bold)
    board.text(237, 1081, "Bend from the pelvis through four spine links", 24, faint)
    board.box(950, 1067, 1698, 1071, rule)
    for x, title in [(950, "0°"), (1519, "35°"), (1698, "46°")]:
        board.text(x - 17, 1050, title, 21, faint, mono)
    board.save(path)


def movie(material, folder=NEXT):
    r = Rig(folder)
    start()
    objs = []
    for angle, dx in [(-29, -2.16), (-90, -0.15), (180, 2.08)]:
        obj = skin_mesh(r, r.xyz, material)
        root = turn("y", -angle)
        objs.append((obj, root, np.array([dx, 0, 0])))
    n = 73
    checks = []
    with TemporaryDirectory(dir=CHECKS) as wd:
        tmp = Path(wd)
        backing = tmp / "matte.png"
        background(backing)
        for i in range(n):
            w, angle = motion(r, i)
            xyz = r.deform(w)
            pairs = collision(r, xyz)
            gaze = w["head"][:3, :3] @ np.linalg.inv(r.rest["head"][:3, :3]) @ np.array([0.0, 0.0, 1.0])
            checks.append(
                {
                    "index": i,
                    "pitch": angle,
                    "overlap": pairs,
                    "headForward": gaze.tolist(),
                    "floor": float(xyz[:, 1].min()),
                }
            )
            for ob, rot, offset in objs:
                local = xyz @ rot.T + offset
                update(ob, local)
                assert max(abs(local[:, 0])) < 3.43
            path = tmp / "cg.png"
            render(path, 1760, 776, [0, 1.35, 0], 0, 0, 776 / 255, samples=7)
            bar = round(950 + 748 * angle / 46)
            run(
                [
                    "magick",
                    str(backing),
                    str(path),
                    "-geometry",
                    "+0+226",
                    "-compose",
                    "Over",
                    "-composite",
                    "-fill",
                    jade,
                    "-draw",
                    f"rectangle 950,1066 {bar},1072",
                    "-fill",
                    amber,
                    "-draw",
                    f"circle {bar},1069 {bar + 7},1069",
                    "-font",
                    mono,
                    "-pointsize",
                    "33",
                    "-annotate",
                    "+1550+115",
                    f"{angle:04.1f}°",
                    "-strip",
                    "-depth",
                    "8",
                    str(tmp / f"view{i:03d}.png"),
                ],
                check=True,
            )
        for ob, _, _ in objs:
            ob.hide_render = True
        sequence = (
            [0] * 13
            + list(range(43))
            + [42] * 20
            + list(range(43, n))
            + [72] * 24
            + list(range(71, 41, -1))
            + [42] * 10
            + list(range(41, -1, -1))
            + [0] * 7
        )
        for idx, i in enumerate(sequence):
            (tmp / f"f{idx:04}.png").hardlink_to(tmp / f"view{i:03d}.png")
        dest = STUDIES / "guard-motion.mp4"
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
                str(tmp / "f%04d.png"),
                "-c:v",
                "libx264",
                "-threads",
                "4",
                "-preset",
                "medium",
                "-crf",
                "16",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(dest),
            ],
            check=True,
        )
        put(
            CHECKS / "motion.json", {"fps": 30, "totalFrames": len(sequence), "frameMap": sequence, "poses": checks}
        )
        assert not any(c["overlap"] for c in checks)
        print("Guard motion", len(sequence), len(checks), dest, flush=True)
