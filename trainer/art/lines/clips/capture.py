from pathlib import Path
import time
import json
import sys

here = Path(__file__).resolve().parent
eyes = here.parents[2] / ".eyes"
request = sys.argv[1]
steps = [
    dict(do="open", query="?duration=60", quiet=True),
    dict(do="viewport", w=1728, h=1117, quiet=True),
    dict(do="eval", js='__trainer.freeze(true);__trainer.hud(false);__trainer.view("play");__trainer.stats()'),
]


def pose(name, frame, shot, view=None):
    cmd = "" if not view else f"__trainer.view({json.dumps(view)});"
    steps.extend(
        [
            dict(do="eval", js=cmd + f'__trainer.pose("warrior","{name}",{frame}/30);__trainer.stats().triangles'),
            dict(do="shot", path=shot + ".png", quiet=True),
        ]
    )


for clip, frames in [
    ("attack_mh", [0, 3, 5, 6, 7, 9, 12, 16]),
    ("whirlwind", [2, 4, 5, 6, 8, 10, 12, 14, 17]),
    ("execute", [3, 6, 10]),
    ("battle_shout", [6]),
]:
    for f in frames:
        pose(clip, f, clip + str(f))
side = dict(distance=6.2, yaw=1.57, pitch=0.08, fov=41, height=1.52, lookAt=[0, 0, 1.16])
for clip, beat in [("attack_mh", 6), ("attack_oh", 5), ("whirlwind", 5), ("hamstring", 5)]:
    pose(clip, beat, "side-" + clip, side)
pose("idle_combat", 0, "back", "warrior_back")
pose("potion", 8, "potion", "warrior_side")
pose("battle_shout", 5, "shout", "warrior_front")
file = eyes / "requests" / request
file.with_suffix(".tmp").write_text(json.dumps(dict(video=False, steps=steps)))
file.with_suffix(".tmp").rename(file.with_suffix(".json"))
done = eyes / "results" / request / "done.json"
for _ in range(60):
    if done.exists():
        print(done.read_text())
        break
    time.sleep(3)
