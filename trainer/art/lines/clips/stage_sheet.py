import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

here = Path(__file__).resolve().parent
trainer = here.parents[2]
src = trainer / ".eyes/results" / sys.argv[1]
out = here / "final"
ink, soft, gold = "#eef1f3", "#a7b6c0", "#ffbf6a"
raw = subprocess.check_output(
    [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(trainer / "gauntlet/bar/motion/game_fight_1.mp4"),
        "-vf",
        "crop=216:180:756:480",
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
    ]
)
board = Image.new("RGB", (1467, 988), "#11191f")
draw = ImageDraw.Draw(board)


def font(n, bold=False):
    return ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial" + (" Bold" if bold else "") + ".ttf", n)


def text(x, y, value, sz=15, color=ink, bold=False):
    draw.text((x, y), value, color, font(sz, bold))


def cell(im, x, y, f, contact):
    board.paste(im, (x, y))
    if contact:
        draw.rectangle((x, y, x + 215, y + 179), outline=gold, width=2)
    text(x + 5, y + 182, "f" + str(f), 15, gold if contact else soft, contact)


text(16, 10, "Play camera    /    30 fps", 24, ink, True)
text(849, 16, "One display pixel per source pixel     /     Gold marks the impact frame", 16, gold)
for j, (clip, title, indices, live) in enumerate(
    [
        ("attack_mh", "Main hand", [0, 3, 5, 6, 9, 16], [485, 489, 492, 493, 496, 502]),
        ("whirlwind", "Whirlwind", [2, 4, 5, 8, 10, 17], [385, 388, 390, 393, 395, 401]),
    ]
):
    y = 92 + j * 463
    text(16, y - 37, title, 20, ink, True)
    text(16, y + 65, "LIVE", 15, ink, True)
    text(16, y + 90, "Two-handed", 15, soft)
    text(16, y + 274, "TRAINER", 15, ink, True)
    text(16, y + 299, "Dual wield", 15, soft)
    for i, f in enumerate(indices):
        x = 130 + 220 * i
        ref = live[i]
        tile = Image.frombytes("RGB", (216, 180), raw[ref * 116640 : (ref + 1) * 116640])
        contact = f == (6 if j == 0 else 5)
        cell(tile, x, y, ref, contact)
        image = Image.open(src / f"{clip}{f}.png")
        assert image.size == (1728, 1117)
        cell(image.crop((756, 480, 972, 660)), x, y + 210, f, contact)
board.save(out / "stage.jpg", quality=97, subsampling=0)
for row, names in [
    ("contact", ["side-attack_mh", "side-attack_oh", "side-hamstring", "side-whirlwind"]),
    ("detail", ["back", "potion", "shout"]),
]:
    cols = 2 if row == "contact" else 3
    sheet = Image.new("RGB", (cols * 720, 496 * ((len(names) + cols - 1) // cols)), "#11191f")
    for j, name in enumerate(names):
        shot = Image.open(src / (name + ".png")).resize((720, 465), Image.Resampling.LANCZOS)
        x, y = j % cols * 720, j // cols * 496
        sheet.paste(shot, (x, y))
        ImageDraw.Draw(sheet).text((x + 10, y + 469), name, gold, font(16, True))
    sheet.save(out / (row + ".jpg"), quality=95, subsampling=0)
