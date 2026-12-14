import csv
import json
from pathlib import Path
import re
import sys

DIR = Path(__file__).resolve().parent / "r4"
ZONES = ("numbers_zone", "cue_flanks", "above_action_bars", "unit_frame_surrounds")


def compare(folder, view):
    data = json.loads((folder / (view + ".json")).read_text())
    rows = []
    for width in (1728, 3456):
        for zone in ZONES:
            samples = [data[f"{width}|bar_combat_{key}|{zone}"] for key in "abc"]
            for metric, value in data[f"{width}|ours_play|{zone}"].items():
                limit = max(sample[metric] for sample in samples)
                rows.append((width, zone, metric, value, limit, int(value > limit)))
    lines = (folder / (view + "-hot.txt")).read_text().splitlines()[1:5]
    percentages = [[float(x) for x in re.findall(r"([0-9.]+)%", line)] for line in lines]
    assert len(percentages) == 4 and all(len(row) == 5 for row in percentages)
    for zone, (value, *live) in zip((*ZONES, "pooled"), zip(*percentages)):
        rows.append((3456, zone, "over_20_pct", value, max(live), int(value > max(live))))
    assert len(rows) == 85
    with (folder / (view + "-limits.csv")).open("w", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(("width", "probe", "metric", "yard", "live_max", "over"))
        writer.writerows(rows)
    print(folder.name, view, sum(row[-1] for row in rows), "over limit in", len(rows))


for run in sys.argv[1:]:
    for camera in ("play", "middle", "far", "near"):
        if (DIR / run / (camera + ".json")).exists():
            compare(DIR / run, camera)
