from PIL import Image, ImageDraw
from pathlib import Path
import subprocess
from functools import cache


@cache
def video(n):
    path = Path(__file__).resolve().parents[4] / f"gauntlet/bar/motion/game_fight_{n}.mp4"
    return subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-vf",
            "crop=216:180:756:480",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ]
    )


for n, lo, hi, step, cols, zoom in [
    (1, 235, 265, 1, 6, 1.35),
    (1, 377, 407, 1, 6, 1.35),
    (1, 484, 508, 1, 6, 1.2),
    (1, 264, 375, 7, 4, 1.1),
    (2, 140, 165, 1, 5, 1.1),
    (2, 0, 640, 20, 8, 0.75),
]:
    raw = video(n)
    frames = range(lo, hi, step)
    w, h = 216, 180
    out = Image.new("RGB", (w * cols, h * ((len(frames) + cols - 1) // cols)))
    for i, f in enumerate(frames):
        a = Image.frombytes("RGB", (w, h), raw[f * w * h * 3 : (f + 1) * w * h * 3])
        ImageDraw.Draw(a).text((3, 3), str(f), fill="white", stroke_fill="black", stroke_width=1)
        out.paste(a, (i % cols * w, i // cols * h))
    out.resize(tuple(int(i * zoom) for i in out.size)).save(Path(__file__).with_name(f"bar{n}-{lo}.jpg"), quality=95)
