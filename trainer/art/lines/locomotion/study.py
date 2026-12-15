from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

folder = Path(__file__).resolve().parents[3] / "gauntlet/rounds/r5/locomotion/bar"
for take, start, count in [(1, 175, 56), (2, 220, 56), (2, 123, 32), (2, 486, 88), (1, 283, 40)]:
    strip = Image.new("RGB", (180*8, 150*count//8))
    for i in range(count):
        tile = Image.open(folder / f"f{take}-{start+i:03}.jpg")
        ImageDraw.Draw(tile).text((2, 2), str(start+i), fill="white", stroke_width=1, stroke_fill="black")
        strip.paste(tile, (180*(i%8), 150*(i//8)))
    strip.save(folder / f"pass{take}-{start}.jpg", quality=95)
for take, a, b in [(1, 52, 174), (2, 5, 81), (2, 121, 197), (2, 217, 298), (2, 351, 486)]:
    stack = []
    for i in range(a, b):
        x = np.asarray(Image.open(folder / f"f{take}-{i:03}.jpg").convert("RGB"), dtype=float)
        stack.append((x[40:138,46:138,0]-x[40:138,46:138,2])<53)
    stack = np.array(stack)
    print(take, a, b, sorted((round(np.mean(stack[d:]!=stack[:-d]),4).item(),d) for d in range(6,31))[:6])
