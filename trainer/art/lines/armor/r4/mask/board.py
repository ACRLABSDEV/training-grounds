from pathlib import Path
import hashlib, json, os, subprocess, sys

sys.dont_write_bytecode = True
os.environ.setdefault("MAGICK_THREAD_LIMIT", "2")
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parents[2] / "skeleton"))
from boards import Sheet, amber, bold, faint, jade, mono, panel, rule, white

pieces = [
    ("head", "Head", "#ffe165"),
    ("shoulder_l", "L shoulder", "#67db96"),
    ("shoulder_r", "R shoulder", "#be9aff"),
    ("mace", "Mace  ·  main", "#ff8050"),
    ("axe", "Axe  ·  off", "#48d5ff"),
]
poses = [("idle_combat_050", "Combat idle", "0.50"), ("attack_mh_025", "Main swing", "0.25")]
window = [1614, 1010, 232, 255]
x, y, w, h = window
color = {part: hue for part, _, hue in pieces}
color.update(background="#080e14", target="#3f4751", actor="#97acbf")
ink = {k: bytes.fromhex(v[1:]) for k, v in color.items()}


def read(path):
    return json.loads(path.read_bytes())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check(condition, message):
    if not condition:
        raise ValueError(message)


def magick(*args, data=None):
    return subprocess.check_output(["magick", *map(str, args)], input=data)


def rgb(path, geometry):
    return magick(path, "-crop", geometry, "+repage", "-depth", "8", "rgb:-")


def visible(projection, pose, stats, output):
    ids = (projection / f"{pose}-ids.bin").read_bytes()
    table = read(projection / f"{pose}-labels.json")
    width, height = table["w"], table["h"]
    x0, y0 = x - table["cx"], y - table["cy"]
    check(len(ids) == width * height and 0 <= x0 <= width - w and 0 <= y0 <= height - h, "Projection bounds differ")
    groups = {"left":"shoulder_l", "right":"shoulder_r", "mace":"mace", "axe":"axe", "background":"background", "target":"target"}
    pixels = bytearray()
    counts = dict.fromkeys(color, 0)
    for j in range(h):
        start = (y0 + j) * width + x0
        for k in ids[start:start + w]:
            key = table["labels"][k]
            label = "head" if key in ("head", "helm") and j + y < 1082 else groups.get(key, "actor")
            counts[label] += 1
            pixels.extend(ink[label])
    for key, _, _ in pieces:
        check(counts[key] == (stats[key] or {}).get("in_mask_window", 0), f"{pose} stale outlines for {key}")
    magick("-size", f"{w}x{h}", "-depth", 8, "rgb:-", "-strip", output, data=pixels)
    return pixels


def outer(r):
    dummy, yard = [(r or {}).get(key) or {} for key in ("target_contacts", "scene_contacts")]
    a, b = dummy.get("count", 0), yard.get("count", 0)
    d, g = dummy.get("mask_changes", 0), yard.get("mask_changes", 0)
    return dict(dummy=a, yard=b, total=a+b, dummy_kept=d, yard_kept=g, kept=d+g)


def ledger(sheet, top, rows, summary):
    left = 1494
    sheet.box(left, top, 2124, top + 509, panel)
    for offset, label in [(26, "PART"), (227, "DUMMY"), (338, "YARD"), (452, "MASK EDGES")]:
        sheet.text(left + offset, top + 43, label, 21, faint, mono)
    sheet.box(left + 26, top + 63, 2098, top + 64, rule)
    for i, (key, title, hue) in enumerate(pieces):
        r = rows[key]
        base = top + 109 + 65 * i
        sheet.box(left + 26, base - 19, left + 44, base - 1, hue)
        sheet.text(left + 59, base, title, 24, white, bold)
        sheet.text(left + 246, base, f"{r['dummy']:3}", 25, white, mono)
        sheet.text(left + 345, base, f"{r['yard']:3}", 25, white, mono)
        label = f"{r['kept']:3} / {r['total']:<3}" if r["total"] else "      —"
        sheet.text(left + 451, base, label, 25, hue, mono)
        if r["total"]:
            sheet.box(left + 453, base + 13, left + 583, base + 17, rule)
            if r["kept"]:
                sheet.box(left + 453, base + 13, left + 452 + round(131 * r["kept"] / r["total"]), base + 17, hue)
    sheet.box(left + 26, top + 410, 2098, top + 411, rule)
    if summary["dominant_component_shared"] is None:
        sheet.text(left + 26, top + 459, "One sample box contains no white pixels.", 24, white, bold)
        return
    n, d = summary["figure_pixels_in_dominant_target_component"], summary["figure_white_pixels"]
    sheet.text(left + 26, top + 451, f"{n:,} of {d:,} white pixels in the figure box", 24, jade, bold)
    sheet.text(left + 26, top + 483, "join the largest white patch in the target box.", 24, white)


def native(board, left, top, original):
    sample = rgb(board, f"{2*w}x{2*h}+{left}+{top}")
    row = w * 6
    doubled = b"".join(original[i:i+3]*2 for i in range(0, len(original), 3))
    check(sample == b"".join(doubled[i:i+row]*2 for i in range(0, len(doubled), row)), f"Proof changed pixels at {left},{top}")


def main(name):
    check(name.isascii() and name.replace("-", "").replace("_", "").isalnum(), "Expected a capture ID")
    run = here.parent / "runs" / name
    projection = here.parent / "projection" / name
    metrics = run / "metrics"
    observed = read(run / "observed.json")
    inputs = read(metrics / "inputs.json")
    assets = read(projection / "sha256.json")
    check(len(assets) >= 6 and observed["id"] == name and assets.items() <= observed["served"].items(), "Capture and projection assets differ")
    specs = read(metrics / "measure_sil.json")[2:]
    outlines = read(metrics / "outlines.json")
    connectivity = read(metrics / "mask_connectivity.json")
    centers = read(projection / "centers.json")
    dst = here / name
    dst.mkdir(exist_ok=True)
    sheet = Sheet(2172, 1560, "04    /    ARMOR     +     SILHOUETTE", "Which edges survive the ground mask?",
                  "White marks a color difference from the sampled ground. The warrior, dummy and shadows can all turn white.")
    sheet.text(1460, 54, name, 21, jade, mono)
    proof = []
    log = {}
    for i, (pose, title, seconds) in enumerate(poses):
        spec = specs[i]
        frame = Path(spec["path"])
        mask = Path(spec["out"])
        check(frame.name == f"play2x_{pose}.png" and spec["fig"] == window, "Unexpected critic frame or crop")
        check(observed["shots"][frame.name]["sha256"] == inputs["frames"][frame.name] == sha(frame), "Capture bytes differ")
        offset = {k: v["offset"] for k, v in centers[pose]["pixels"]["alignment"].items()}
        check(offset["actor"] == offset["target"] == [0, 0], f"Check projection alignment before comparing {offset}")
        overlay = dst / f"{pose}.png"
        top = 278 + i * 593
        key = pose.rsplit("_", 1)[0]
        clip = f"{w}x{h}+{x}+{y}"
        proof.extend([(48, top, rgb(frame, clip)), (530, top, rgb(mask, f"{w}x{h}+0+0")),
                      (1012, top, visible(projection, pose, outlines[pose], overlay))])
        sheet.text(48, top - 26, f"{title}    /    {seconds} s", 30, white, bold)
        sheet.text(530, top - 26, "Critic’s mask", 30, white, bold)
        sheet.text(1012, top - 26, "Projected parts", 30, jade, bold)
        sheet.text(1494, top - 26, "Outer edges in the projection", 30, jade, bold)
        sheet.image(frame, 48, top, "-crop", clip, "+repage", "-sample", "200%")
        sheet.image(mask, 530, top, "-sample", "200%")
        sheet.image(overlay, 1012, top, "-sample", "200%")
        rows = {part: outer(outlines[pose][part]) for part, _, _ in pieces}
        ledger(sheet, top, rows, connectivity[key])
        log[pose] = dict(outer_edges=rows, offset=offset, mask_sha256=sha(mask), frame_sha256=sha(frame))
    sheet.box(48, 1417, 2124, 1419, rule)
    sheet.text(48, 1467, "Dummy and yard count pixel pairs across the outer edge of each part. The last column shows how many pairs turn opposite colors in the mask.", 25, white)
    sheet.text(48, 1514, "3456 × 2234 Chrome frame   /   Identical 232 × 255 px crops at 2×   /   Gray dummy, dark yard   /   Head above y = 1082   /   Shoulders include sleeves   /   Diagnostic projection", 24, faint)
    board = dst / "board.png"
    sheet.save(board)
    for left, top, original in proof:
        native(board, left, top, original)
    (dst / "edges.json").write_text(json.dumps(log, indent=2) + "\n")
    print(board)


if __name__ == "__main__":
    main(sys.argv[1])
