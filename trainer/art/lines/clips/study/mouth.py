from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.dont_write_bytecode = True
from asset import spec, Glb, out, here, V

glb = Glb(here / "bake.glb" if "preview" in sys.argv else out / "warrior_clips.glb")
rest = glb.world()
hand = spec["sockets"]["hand_r"]
for clip, ts, tracks in glb.clips():
    if clip["name"] != "potion":
        continue
    for f in range(4, 16):
        w = glb.world({k: {p: v[f] for p, v in a.items()} for k, a in tracks.items()})
        jaw = w["head"] @ rest["head"].inverted() @ V((0, 2.123, 0.419))
        base = w["weapon_r"] @ rest["weapon_r"].inverted()
        tip = base @ (V(hand["position"]) - V(hand["forward"]) * 0.185)
        print(f, round((jaw - tip).length, 3), "jaw", jaw, "tip", tip, "offset", jaw - tip)
