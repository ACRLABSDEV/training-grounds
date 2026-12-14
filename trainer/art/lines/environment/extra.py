from pathlib import Path
import json
import runpy
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
TOOLS = runpy.run_path(str(ROOT / "gauntlet/rounds/r3/verdicts/environment/work/measure.py"))
BAR = ROOT / "gauntlet/bar/screens"
SAMPLES = {
    "high_numbers": [(590, 90, 1160, 345)],
    "actor_flanks": [(728, 452, 797, 575), (956, 452, 1025, 575)],
}
COLORS = {"yellow": (255, 209, 0), "white": (255, 255, 255), "pale": (172, 233, 255)}


def compose(files, path, width=None):
    args = ["magick"]
    for image in files:
        args.append(str(image))
        if width:
            args.extend(["-resize", f"{width}x"])
    subprocess.run([*args, "+append", "-quality", "93", str(path)], check=True)


for run in ("base", "clay"):
    output = HERE / "r4" / run
    source = ROOT / ".eyes/results" / ("tarn4-" + run)
    results = {"boxes": SAMPLES, "colors": COLORS}
    for view in ("play", "far", "near", "middle"):
        file = source / (view + "_nohud_3456.png")
        if not file.exists():
            continue
        scene = TOOLS["load"](file, 1728)
        results[view] = {key: TOOLS["stats"](scene, rects, 1, COLORS) for key, rects in SAMPLES.items()}
        print(run, view, *(results[view]["high_numbers"]["pct_bg_under_3to1_vs_"+k] for k in COLORS), results[view]["actor_flanks"]["tile_contrast"])
    (output / "expanded.json").write_text(json.dumps(results, indent=2)+"\n")
    compose((BAR / "live_combat_a.jpg", source / "play_nohud_3456.png", BAR / "live_out_of_combat.jpg"), output / "reference.jpg", 1728)
