import subprocess
import sys
from pathlib import Path

proof = Path(__file__).resolve().parents[3] / "gauntlet/rounds/r5/body"
r3 = proof.parents[1] / "r3/verdicts/warrior/work"
preview = proof.parent / "armor/play3"
script = ["magick", "-limit", "thread", "2", "-background", "#323539", "-gravity", "center"]
name = sys.argv[1]


def tile(path, crop=False):
    assert path.is_file(), path
    script.extend(["(", str(path)])
    if crop:
        script.extend(["-gravity", "northwest", "-crop", "300x300+1578+1014", "+repage", "-gravity", "center"])
    script.extend(["-extent", "300x300", "-alpha", "remove", "-bordercolor", "#161921", "-border", "2", ")"])


if name == "live":
    sources = [preview]
elif name == "in-context" and sys.argv[2:]:
    sources = [Path(folder) for folder in sys.argv[2:]]
else:
    raise ValueError("Expected live or in-context followed by one or more capture folders")
for ref, clip in [("ooc", "idle_combat_050"), ("c", "attack_mh_025")]:
    script.append("(")
    tile(r3 / f"bar_{ref}_300.png")
    for folder in [r3 / "play", *sources]:
        tile(folder / ("play2x_" + clip + ".png"), crop=True)
    script.extend(["+append", ")"])
script.extend(["-append", str(proof / (name + ".png"))])
subprocess.run(script, check=True)
