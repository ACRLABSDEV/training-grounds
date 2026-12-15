import json
import math
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys


name = sys.argv[1]
if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
    raise SystemExit("Use a private candidate name")
rounds = Path(__file__).resolve().parents[4] / "gauntlet/rounds"
source = rounds / "r3/verdicts/warrior/work"
out = rounds / "r5/skeleton" / name
out.mkdir(parents=True, exist_ok=True)
files = {"idle": out / "idle.png", "attack_mh": out / "main.png"}
if name.startswith("trial"):
    shared = rounds / "r5/stage" / name
    files = {"idle": shared / "play2x_idle_combat_050.png", "attack_mh": shared / "play2x_attack_mh_025.png"}
boxes = json.loads((source / "boxes.json").read_text())
boxes = {key: value for key, value in boxes.items() if key.startswith("game_") or key.endswith("_3456")}
for pose, path in files.items():
    boxes[name + "_" + pose] = dict(boxes["ours_" + pose + "_play_3456"], path=str(path.resolve(strict=True)))
(out / "boxes.json").write_text(json.dumps(boxes, indent=2) + "\n")
os.environ["MAGICK_THREAD_LIMIT"] = "2"
sys.path.insert(0, str(source))
if "--masks" not in sys.argv:
    sys.argv = [str(source / "boxmetrics.py"), str(out)]
    runpy.run_path(sys.argv[0], run_name="__main__")

from measure import load, mean, pct, pixels


def paint(args, raw=None):
    return subprocess.check_output(["magick", "-limit", "thread", "2", *args], input=raw)


def threshold(item):
    path, fig = item["path"], item["fig"]
    sample = pixels(load(path, *item["ground"]))
    center = [mean([pixel[j] for pixel in sample]) for j in range(3)]
    threshold = max(pct([math.dist(pixel[:3], center) for pixel in sample], .99), 10)
    field = pixels(load(path, *fig))
    mask = bytes(255 if math.dist(pixel[:3], center) > threshold else 0 for pixel in field)
    args = ["-size", f"{fig[2]}x{fig[3]}", "-depth", "8", "gray:-", "-gravity", "center", "-background", "black",
            "-extent", "232x255", "gray:-"]
    return dict(threshold=threshold, selected=sum(mask) // 255, fig=fig), paint(args, mask)


def rows(table, w, h, channels):
    assert all(len(tile) == w*h*channels for row in table for tile in row)
    return b"".join(tile[y*w*channels:(y+1)*w*channels] for row in table for y in range(h) for tile in row)


mask_spec = json.loads((source / "measure_sil.json").read_text())
mask_spec.extend([dict(item, name=name + "_" + pose, path=str(files[pose])) for item, pose in zip(mask_spec[2:], files)])
samples = {}
tiles = []
for item in mask_spec:
    samples[item["name"]], tile = threshold(item)
    tiles.append(tile)
(out / "thresholds.json").write_text(json.dumps(samples, indent=2) + "\n")
paint(["-size", "696x510", "-depth", "8", "gray:-", out / "noise-masks.png"],
      rows([tiles[::2], tiles[1::2]], 232, 255, 1))


def matched(path, x, crown, height):
    edge = round(height*2)
    raw = load(str(path), round(x-height), round(crown-height/2), edge, edge)
    return paint(["-size", f"{edge}x{edge}", "-depth", "8", "rgb:-", "-resize", "288x288", "rgb:-"], raw)


observed = json.loads((rounds.parents[1] / "art/lines/skeleton/r4/independent/landmarks.json").read_text())["observations"]
matched_rows = []
for i, pose in enumerate(files):
    game = observed[i]
    old = boxes["ours_" + pose + "_play_3456"]["path"]
    matched_rows.append([matched(rounds.parents[1] / game["path"], game["headCenterX"], game["crownY"], game["heightPx"]),
                         matched(old, 1728, 1058 if i == 0 else 1065, 175),
                         matched(files[pose], 1728, 1064 if i == 0 else 1067, 171 if i == 0 else 167)])
chart = rows(matched_rows, 288, 288, 3)
paint(["-size", "864x576", "-depth", "8", "rgb:-", out / "matched.png"], chart)
lightness = bytes(round(2.55*px[0]) for px in pixels(chart))
paint(["-size", "864x576", "-depth", "8", "gray:-", out / "lightness.png"], lightness)
