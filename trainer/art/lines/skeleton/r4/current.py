import json
import subprocess
from math import dist, hypot

from contract_check import DIGESTS, sha
from frame import CHECKS, CLIPS, HERE, NEXT, OUT, read


def player_diff():
    for f, digest in DIGESTS.items():
        assert sha(OUT / f) == digest, "Published rest changed. Use the saved results from round four."
    before = read(CHECKS / "live" / "player.json")
    clips, items = OUT / "warrior_clips.glb", OUT / "weapons.glb"
    start = sha(clips), sha(items)
    current = json.loads(
        subprocess.check_output(
            ["node", str(HERE / "verify-player.mjs"), str(OUT), str(NEXT), str(clips), str(items)]
        )
    )
    assert start == (current["clipsSHA256"], sha(items)) == (sha(clips), sha(items))
    for label in ("old", "new"):
        for key in ("skeletonSHA256", "rigSHA256"):
            assert current[label][key] == before[label][key]
    return before, current, start


def delta(row, name, side, point="grip"):
    def pt(k):
        return row[k]["markers"][name][side][point]

    return [1000 * (a - b) for a, b in zip(pt("new"), pt("old"), strict=True)]


def number(value):
    return f"{value:+.1f}".replace("-", "−")


def compare(saved=False):
    if saved:
        before = read(CHECKS / "live/player.json")
        current = read(CHECKS / "update/player.json")
        inputs = read(HERE / "update/inputs.json")
        clips, items = inputs["clipGLB"], inputs["weapons"]
        assert current["clipsSHA256"] == clips
    else:
        before, current, (clips, items) = player_diff()
    print("# Contact check against the running asset folder")
    print()
    print(f"Compared `{clips}` with the report snapshot `{before['clipsSHA256']}`.")
    print(f"Item anchors came from `{items}`.")
    print(f"Both rigs bound {current['old']['tracksBound']:,} tracks across {current['old']['clips']} clips.")
    print()
    print(
        "All distances are in mm before grounding. The vector is staged minus published. The last column is the magnitude of the change in that vector since the recorded comparison."
    )
    print()
    print("| Clip | Frame | Hand | ΔX | ΔY | ΔZ | Distance | Change since sheet |")
    print("| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |")
    forward = []
    for n in CLIPS:
        marker = current["new"]["markers"][n]
        for s in "rl":
            raw = delta(current, n, s)
            assert dist(raw, delta(current, n, s, "tip")) < 0.005
            diff = dist(raw, delta(before, n, s))
            active = s in marker["active"]
            if active:
                forward.append(raw[2])
            tag = s.upper() + (" active" if active else "")
            values = " | ".join(map(number, raw))
            print(f"| `{n}` | {marker['frame']} | {tag} | {values} | {hypot(*raw):.1f} | {diff:.1f} |")
    print()
    print(
        f"The active depth shifts run from {number(min(forward))} to {number(max(forward))} mm. Recheck shoulder reach after lifting the pelvis before changing the spacing."
    )
    print()
    print(
        "R means main and L means off. Idle has a phase marker. Hands and matching trail tips share the same displacement. Use the exact file hashes above to identify this comparison."
    )


if __name__ == "__main__":
    compare()
