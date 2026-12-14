import json
import sys
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

here = Path(__file__).resolve().parent
folder = here / sys.argv[1]
passes = [here / name for name in sys.argv[2:]] or [folder]
sources = [x for x in ("proxy", "body") if (passes[0] / x / "pages.json").exists()]
pages = {}
folders = {}
for stage in passes:
    rows = json.loads((stage / sources[0] / "pages.json").read_text())
    for model in sources:
        assert rows == json.loads((stage / model / "pages.json").read_text())
    pages.update(rows)
    folders.update({name: stage for name in rows})
footage = here.parents[2] / "gauntlet/bar/motion/game_fight_1.mp4"
raw = subprocess.check_output(
    [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(footage),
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
w, h = 216, 180


def film(f):
    return Image.frombytes("RGB", (w, h), raw[f * w * h * 3 : (f + 1) * w * h * 3])


def font(size, bold=False):
    return ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial" + (" Bold" if bold else "") + ".ttf", size)


def match(name, frames, beat):
    if name.startswith("idle"):
        return [410, 416, 421, 426, 431, 436, 441, 446, 451], "Moving guard"
    if name == "whirlwind":
        return [385, 387, 389, 390, 391, 392, 393, 394, 395, 396, 398, 400, 401], "Whirlwind"
    if name in [
        "battle_shout",
        "berserker_rage",
        "recklessness",
        "bloodrage",
        "death_wish",
        "berserking",
        "reckless_swings",
    ]:
        return [267, 268, 270, 272, 274, 278, 284, 292, 299], "Raised arms"
    if name in ["battle_stance", "berserker_stance", "potion"]:
        return [355, 358, 360, 363, 365, 367, 369, 371, 374], "Return to guard"
    if name in ["hamstring", "bloodthirst", "attack_mh_3", "attack_oh_3"]:
        return [385, 387, 389, 390, 391, 393, 394, 397, 401], "Low sweep"
    if name in ["execute", "heroic_strike", "overpower", "dynamite"]:
        return [236, 242, 250, 251, 252, 254, 256, 259, 262], "Overhead"
    return [485, 489, 492, 493, 494, 496, 498, 500, 504], "White swing"


def paste(im, cell, x, y):
    im.paste(cell.resize((w, h), Image.Resampling.LANCZOS), (x, y))


ink, soft, gold = "#eceeef", "#b0bac1", "#ffc373"
sheets = folder / "sheets"
sheets.mkdir(exist_ok=True, parents=True)
mini = []
for name, row in pages.items():
    fs, beat = row["frames"], row["beat"]
    refs, desc = match(name, fs, beat)
    width = 124 + (w + 3) * len(fs)
    board = Image.new("RGB", (width, 90 + (h + 25) * (1 + len(sources) * 2)), "#11191f")
    d = ImageDraw.Draw(board)
    d.text((18, 14), name, ink, font(25, True))
    d.text(
        (width - 18, 18),
        f"30 fps    /    {fs[-1] / 30:.3f} s    /    {'accent' if row['beat'] not in fs or name.startswith('idle') else 'contact'}   f{beat}   {beat / 30:.3f} s",
        gold,
        font(18, True),
        anchor="ra",
    )
    d.text(
        (18, 49),
        "Live Arms footage compared by motion phase     /     "
        + desc
        + "     /     Main hand in amber, off hand in blue",
        soft,
        font(15),
    )

    def strip(index, labels, cells, times):
        y = 81 + index * (h + 25)
        for j, label in enumerate(labels):
            d.text((14, y + 76 + j * 22), label, ink if j == 0 else soft, font(15, j == 0))
        for i, (a, frame) in enumerate(zip(cells, times)):
            x = 116 + i * (w + 3)
            paste(board, a, x, y)
            highlight = index > 0 and frame == beat
            if highlight:
                d.rectangle((x, y, x + w - 1, y + h - 1), outline=gold, width=3)
            d.text(
                (x + w // 2, y + h + 3), "f" + str(frame), gold if highlight else soft, font(14, highlight), anchor="ma"
            )

    strip(0, ["LIVE", "Fight 1"], [film(r) for r in refs], refs)
    for j, model in enumerate(sources):
        for k, kind in enumerate(["play", "side"]):

            def picture(f):
                key = "ready" if f in [0, fs[-1]] else f"{name}-{f:03}"
                return Image.open(folders[name] / model / f"{key}-{kind}.png").convert("RGB")

            strip(1 + j * 2 + k, [model.upper(), kind.title()], [picture(f) for f in fs], fs)
    board.save(sheets / (name + ".jpg"), quality=94, subsampling=0)
    thumb = Image.new("RGB", (178 + 6 * 150, 2 * 125 + 3), "#11191f")
    ImageDraw.Draw(thumb).text((9, 108), name, gold, font(16, True))
    for ci, i in enumerate([0, 1, 3, 5, 6, len(fs) - 2]):
        x = 116 + i * (w + 3)
        y = 81 + (h + 25) * (len(sources) * 2 - 1)
        for k in range(2):
            yy = y + (h + 25) * k
            thumb.paste(board.crop((x, yy, x + w, yy + h)).resize((149, 124)), (178 + ci * 150, k * 125))
    mini.append(thumb)
for index in range(0, len(mini), 6):
    part = mini[index : index + 6]
    im = Image.new("RGB", (part[0].width, part[0].height * len(part)))
    for i, a in enumerate(part):
        im.paste(a, (0, i * a.height))
    im.save(folder / f"overview{index // 6 + 1}.jpg", quality=94)
