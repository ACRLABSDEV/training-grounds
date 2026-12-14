from pathlib import Path
from subprocess import run

here = Path(__file__).resolve().parent
bar = here.parents[4] / "gauntlet" / "bar"
font = "/System/Library/Fonts/Menlo.ttc"
movie_frames = {1: [0, 60, 75, 90, 150, 300, 540, 550], 2: [15, 45, 120, 210, 240, 255, 315, 390, 495, 570, 630]}


def call(*cmd):
    run([str(c) for c in cmd], check=True)


def grid(crop, name, n):
    args = [
        "magick",
        crop,
        "-sample",
        "640x1056!",
        "-bordercolor",
        "#141b22",
        "-border",
        "42x36",
        "-font",
        font,
        "-pointsize",
        "14",
        "-fill",
        "#ddf3ff",
        "-strokewidth",
        "1",
    ]
    paths = []
    for xp in range(0, 80, 5):
        u = 42 + xp * 8
        paths.append(f"line {u},36 {u},1092")
        args.extend(["-annotate", f"+{u - 16}+26", str(n * (824 + xp))])
    for yp in range(0, 132, 5):
        v = 36 + yp * 8
        paths.append(f"line 42,{v} 682,{v}")
        args.extend(["-annotate", f"+1+{v + 5}", str(n * (520 + yp))])
    call(
        *args,
        "-stroke",
        "#aaeaff44",
        "-draw",
        " ".join(paths),
        "-stroke",
        "none",
        "-annotate",
        "+45+1120",
        name,
        here / f"{name}.png",
    )


def survey():
    screens = ["out_of_combat", "combat_a", "combat_b", "combat_c"]
    for screen in screens:
        crop = here / f"{screen}_native.png"
        call("magick", bar / "screens" / f"live_{screen}.jpg", "-crop", "160x264+1648+1040", "+repage", crop)
        grid(crop, screen, 2)
    for movie, frames in movie_frames.items():
        full = bar / "motion" / f"game_fight_{movie}.mp4"
        selection = "+".join([f"eq(n\\,{frame})" for frame in frames])
        call(
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            full,
            "-vf",
            f"select={selection},crop=80:132:824:520",
            "-fps_mode",
            "passthrough",
            "-start_number",
            "0",
            here / f"g{movie}_%02d_native.png",
        )
        for j, frame in enumerate(frames):
            grid(here / f"g{movie}_{j:02d}_native.png", f"g{movie}_f{frame}", 1)


if __name__ == "__main__":
    survey()
