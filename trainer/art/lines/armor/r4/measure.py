from argparse import ArgumentParser
from collections import Counter
from contextlib import redirect_stdout
from pathlib import Path
import hashlib
import json
import os
import re
import runpy
import struct
import subprocess
import sys

sys.dont_write_bytecode = True
os.environ.setdefault("MAGICK_THREAD_LIMIT", "2")
here = Path(__file__).resolve().parent
root = here.parents[3]
critic = root / "gauntlet/rounds/r3/verdicts/warrior/work"
results = root / ".eyes/results"
runs = here / "runs"
before = "armor-r4-before"
poses = ("idle_combat", "attack_mh")
keys = ("ours_idle_play_3456", "ours_attack_mh_play_3456")
frames = ("play2x_idle_combat_050.png", "play2x_attack_mh_025.png")
sys.path.insert(0, str(here.parents[1] / "skeleton"))
from boards import Sheet, amber, faint, jade, mono, panel, white


def read(path):
    return json.loads(path.read_bytes())


def write(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def magick(*args):
    return subprocess.check_output(["magick", *map(str, args)])


def gray(path):
    return magick(path, "-depth", 8, "gray:-")


def normalize(entry, directory):
    path = Path(entry["path"])
    if not path.is_file():
        path = directory / path.name
    if not path.is_file():
        raise FileNotFoundError(path)
    entry["path"] = str(path)


def slug(value):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", value):
        raise ValueError(f"Invalid run name {value!r}")
    return value


def directory(name):
    return runs / slug(name) / "metrics"


def inputs(src):
    for frame in frames:
        path = src / frame
        with path.open("rb") as file:
            hdr = file.read(24)
        if not hdr.startswith(b"\x89PNG\r\n\x1a\n") or struct.unpack(">II", hdr[16:]) != (3456, 2234):
            raise ValueError(f"{frame} must be a 3456 by 2234 PNG")
    if (src / "done.json").is_file() and not read(src / "done.json")["ok"]:
        raise ValueError(f"Capture service failed in {src}")
    return {frame: sha(src / frame) for frame in frames}


def prepare_boxes(src, dest, original):
    boxes = read(critic / "boxes.json")
    for key, frame in zip(keys, frames):
        boxes[key]["path"] = str(src / frame)
    for key in ("game_ooc_still", "game_combat_b_still", "game_combat_c_still"):
        normalize(boxes[key], root / "gauntlet/bar/screens")
    normalize(boxes["game_recording_1x"], critic)
    down = "ours_idle_play_1728_downsampled"
    if original:
        normalize(boxes[down], critic / "play")
    else:
        out = dest / "play1x_idle_from2x.png"
        magick(src / frames[0], "-resize", "1728x1117", "-depth", 8, "-strip", out)
        boxes[down]["path"] = str(out)
    write(dest / "boxes.json", boxes)
    return boxes


def score(dest):
    script = critic / "boxmetrics.py"
    old_argv, old_path = sys.argv, sys.path.copy()
    try:
        sys.path.insert(0, str(critic))
        sys.argv = [str(script), str(dest)]
        with (dest / "boxmetrics.log").open("w") as log, redirect_stdout(log):
            funcs = runpy.run_path(str(script))
        threshold = sys.modules["measure"]
        if Path(threshold.__file__).resolve() != critic / "measure.py":
            raise RuntimeError("Expected the critic's threshold script")
        return funcs["stats"], funcs["pair"], threshold.run
    finally:
        sys.argv = old_argv
        sys.path[:] = old_path


def measurements(dest, boxes, stats, pair):
    exact = read(dest / "contrast_measurements.json")
    summary = {}
    upper = {}
    for pose, key, frame in zip(poses, keys, frames):
        item = exact[key]
        b = boxes[key]
        fig = stats(b["path"], b["fig"])
        patch = stats(b["path"], b["fig_upper"])
        upper[pose] = patch
        values = dict(ground=item["figure_vs_ground"]["separability"],
                      target=item["figure_vs_target"]["separability"],
                      fine=item["figure_internal_gradient_L_per_px"],
                      Lab=item["figure_Lab"],
                      spread=item["figure_internal_rms_dE"],
                      upper_fine=round(patch["grad"], 2))
        for ref, parent in (("snap10", critic / "play"), ("before", results / before)):
            other = parent / frame
            if other.exists():
                for region in ("target", "ground"):
                    comparison = pair(fig, stats(str(other), b[region]))["separability"]
                    values[f"{region}_{ref}"] = comparison
        summary[pose] = values
    write(dest / "upper.json", upper)
    write(dest / "summary.json", summary)
    print(json.dumps(summary), flush=True)
    return summary


def thresholds(src, dest, run):
    spec = read(critic / "measure_sil.json")
    masks = []
    for i, entry in enumerate(spec):
        if i < 2:
            normalize(entry, root / "gauntlet/bar/screens")
        else:
            entry["path"] = str(src / frames[i - 2])
        path = dest / Path(entry["out"]).name
        masks.append(path)
        entry["out"] = str(path)
    write(dest / "measure_sil.json", spec)
    with (dest / "silhouettes.log").open("w") as log, redirect_stdout(log):
        values = [run(**entry) for entry in spec]
    write(dest / "threshold_measurements.json", values)
    magick(*masks, "-background", "#252d34", "-gravity", "center", "+append",
           "-strip", dest / "masks_native.png")
    magick(dest / "masks_native.png", "-sample", "300%", "-strip", dest / "masks_3x.png")
    magick(*masks, "-resize", "300x330!", "+append", "-sample", "200%", "-depth", 8,
           "-strip", dest / "sheet_silhouette_masks.png")
    return masks


def connectivity(path, silhouette, boxes):
    x, y, width, height = silhouette["fig"]
    img = gray(path)
    if len(img) != width*height or set(img) - {0, 255}:
        raise ValueError("Expected a native binary mask")
    labels = [0]*len(img)
    label = 0
    for seed, active in enumerate(img):
        if not active or labels[seed]:
            continue
        label += 1
        stack = [seed]
        labels[seed] = label
        while stack:
            k = stack.pop()
            for n in (k-width, k+width, k-1 if k % width else -1, k+1 if (k+1) % width else -1):
                if 0 <= n < len(img) and img[n] and not labels[n]:
                    labels[n] = label
                    stack.append(n)

    def counts(box):
        bx, by, w, h = box
        covered = Counter(labels[(j-y)*width+i-x] for j in range(max(by, y), min(by+h, y+height))
                          for i in range(max(bx, x), min(bx+w, x+width)))
        covered.pop(0, None)
        return covered

    target, figure = counts(boxes["target"]), counts(boxes["fig"])
    if not target or not figure:
        return dict(dominant_component_shared=None)
    dominant = target.most_common(1)[0][0]
    return dict(dominant_component_shared=dominant == figure.most_common(1)[0][0],
                figure_white_pixels=sum(figure.values()),
                figure_pixels_in_dominant_target_component=figure[dominant],
                target_white_pixels=sum(target.values()),
                target_pixels_in_dominant_target_component=target[dominant])


def check_reference(dest, masks):
    measured = read(dest / "contrast_measurements.json")
    expected = read(critic / "contrast_measurements.json")
    if measured != expected:
        raise ValueError(f"Different box measurements for {[k for k in measured if measured[k] != expected.get(k)]}")
    diff = {}
    for path in [*masks, dest / "sheet_silhouette_masks.png"]:
        original = critic / "crops" / path.name
        existing, generated = gray(original), gray(path)
        if len(existing) != len(generated):
            raise ValueError(f"Mask size mismatch for {path.name}")
        diff[path.name] = sum(a != b for a, b in zip(existing, generated))
    if any(diff.values()):
        raise ValueError(f"Reference mask mismatch {diff}")
    differences = []
    for index, (x, y) in enumerate(((3, 3), (921, 3), (3, 309), (309, 309))):
        ref = magick(critic / "side_by_side_play_1x.png", "-crop", f"300x275+{x}+{y+25}", "+repage", "-depth", 8, "rgb:-")
        own = magick(dest / "matched_height.png", "-crop", f"300x275+{300*index}+25", "+repage", "-depth", 8, "rgb:-")
        if len(ref) != len(own):
            raise ValueError("Color crop size mismatch")
        differences.append(sum(a != b for a, b in zip(ref, own)))
    if any(differences):
        raise ValueError(f"Reference color mismatch {differences}")
    report = dict(matching_measurement_sets=len(measured), differing_gray_pixels=diff,
                  differing_matched_height_rgb_bytes_below_title=differences)
    print(json.dumps(report), flush=True)
    write(dest / "reference_check.json", report)


def rect(box):
    x, y, w, h = box
    return f"rectangle {x},{y} {x+w-1},{y+h-1}"


def annotate(src, dest, boxes, summary):
    board = Sheet(1804, 1156, "04    /    ARMOR     +     SAMPLE BOXES", "Where the contrast is measured",
                  "3456 × 2234 Chrome captures    /    Fixed critic coordinates    /    Identical 2× enlargement")
    colors = dict(fig="#a6f7bf", ground="#f9b455", target="#ff89cf", fig_upper="#85c7ff")
    labels = ["Figure", "Ground", "Target", "Upper region · diagnostic"]
    for i, (label, key) in enumerate(zip(labels, colors)):
        board.text(48 + 375*i, 252, label, 24, colors[key], mono)
    for i, (key, frame, pose) in enumerate(zip(keys, frames, poses)):
        x, y = 48 + i*866, 340
        values = summary[pose]
        board.text(x, 313, ("Idle at 0.50 s", "Main hand at 0.25 s")[i], 28, white)
        ops = ["-crop", "420x340+1510+975", "+repage", "-sample", "200%", "-fill", "none", "-strokewidth", "2"]
        for name, color in colors.items():
            cx, cy, w, h = boxes[key][name]
            ops.extend(["-stroke", color, "-draw", rect(((cx-1510)*2, (cy-975)*2, w*2, h*2))])
        board.image(src / frame, x, y, *ops, "-stroke", "none")
        board.text(x, 1084, f"Ground {values['ground']:.2f}    Target {values['target']:.2f}    Detail {values['fine']:.2f}", 23, white, mono)
    board.save(dest / "boxes.png")


def comparison(src, dest):
    colors = []
    bounds = ((1574, 1005), (1568, 1030), (1556, 976), (1556, 976))
    paths = [root / "gauntlet/bar/screens/live_out_of_combat.jpg", root / "gauntlet/bar/screens/live_combat_b.jpg", *(src / f for f in frames)]
    for i, (path, (left, top)) in enumerate(zip(paths, bounds)):
        w = 300 if i < 2 else 348
        out = dest / ("live_idle.png", "live_attack.png", "idle.png", "attack.png")[i]
        magick(path, "-crop", f"{w}x{w}+{left}+{top}", "+repage", "-strip", out)
        colors.append(out)
    magick(*colors, "-resize", "300x300", "+append", "-depth", 8, "-strip", dest / "matched_height.png")
    magick(dest / "matched_height.png", "-sample", "200%", "-strip", dest / "matched_height_2x.png")
    board = Sheet(2040, 1430, "04    /    ARMOR     +     PLAY VIEW", "At the same character height",
                  "Game 1.00×    /    Trainer 0.862×    /    Both displayed at 1.6×    /    White includes target and shadows")
    for i, (label, view, silhouette) in enumerate(zip(
            ("Game  ·  Out of combat", "Game  ·  Attack", "Trainer  ·  Idle", "Trainer  ·  Main hand"),
            colors, ("sil_game_ooc.png", "sil_game_b.png", "sil_ours_idle.png", "sil_ours_mh.png"))):
        x = 48 + i*488
        board.text(x, 253, label, 25, amber if i < 2 else jade, mono)
        board.image(view, x, 284, "-resize", "300x300", "-sample", "160%")
        board.image(dest / silhouette, x, 788, "-resize", "300x330!", "-sample", "160%")
    board.text(48, 1376, "The lower row uses the critic’s smaller silhouette windows. Each mask is relative to its own ground sample.", 24, faint)
    board.save(dest / "comparison.png")


def history(names):
    dest = directory(names[-1])
    board = Sheet(2016, 277 + 440*len(names), "04    /    ARMOR     +     ITERATIONS", "What changed at play distance",
                  "Chrome    /    Fixed play camera    /    Same 348 px crop and 1.2× display scale    /    Masks include the target and shadows")
    for x, label in ((48, "Run"), (586, "Idle  ·  0.50 s"), (1010, "Mask"), (1284, "Main hand  ·  0.25 s"), (1708, "Mask")):
        board.text(x, 246, label, 22, jade, mono)
    table = {}
    for i, name in enumerate(names):
        src = directory(name)
        info = read(src / "summary.json")
        table[name] = info
        y = 269 + i*440
        board.box(48, y, 562, y+417, panel)
        board.text(70, y+56, name, min(24, 760 // len(name)), white, mono)
        board.text(70, y+133, "Separation       Idle   Swing", 22, faint, mono)
        for j, (label, key) in enumerate((("Ground", "ground"), ("Target", "target"), ("Detail", "fine"))):
            board.text(70, y+191+55*j, f"{label:<14} {info[poses[0]][key]:6.2f} {info[poses[1]][key]:7.2f}", 22, white, mono)
        board.text(70, y+378, "Detail in L per pixel", 20, faint)
        for j, (color, mask) in enumerate((("idle.png", "sil_ours_idle.png"), ("attack.png", "sil_ours_mh.png"))):
            x = 586 + j*698
            board.image(src / color, x, y, "-sample", "418x418!")
            board.image(src / mask, x+424, y+67, "-sample", "259x285!")
    write(dest / "history.json", table)
    board.save(dest / "history.png")


def main():
    parser = ArgumentParser()
    parser.add_argument("run", type=slug, nargs="?")
    parser.add_argument("--original", action="store_true")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--compare", type=slug, nargs="+")
    opts = parser.parse_args()
    if opts.compare:
        if opts.run or opts.original or opts.source:
            parser.error("Use --compare followed by existing run names, last run receives history.png")
        history(opts.compare)
        return
    if not opts.run:
        parser.error("Give a run name or use --compare")
    src = (opts.source or (critic / "play" if opts.original else results / opts.run)).resolve()
    hashes = inputs(src)
    dest = directory(opts.run)
    dest.mkdir(parents=True, exist_ok=True)
    methods = ("measure.py", "boxmetrics.py", "measure_sil.json", "boxes.json")
    write(dest / "inputs.json", dict(source=str(src), frames=hashes, critic={f:sha(critic/f) for f in methods}))
    boxes = prepare_boxes(src, dest, opts.original)
    stats, pair, run = score(dest)
    summary = measurements(dest, boxes, stats, pair)
    masks = thresholds(src, dest, run)
    specs = read(dest / "measure_sil.json")
    shared = {pose:connectivity(path, entry, boxes[key])
              for pose, key, path, entry in zip(poses, keys, masks[2:], specs[2:])}
    write(dest / "mask_connectivity.json", shared)
    annotate(src, dest, boxes, summary)
    comparison(src, dest)
    if opts.original:
        check_reference(dest, masks)
    print(dest, flush=True)


if __name__ == "__main__":
    main()
