import statistics
import subprocess
import sys

PATCHES = {
    "8.0": {
        "pauldron": (762, 368, 40, 40),
        "greave L": (689, 576, 29, 22),
        "greave R": (751, 608, 31, 24),
        "hoop": (795, 215, 110, 12),
        "helmet": (830, 60, 60, 30),
        "shield": (1010, 220, 30, 30),
    },
    "8.8": {
        "pauldron": (783, 364, 36, 34),
        "greave L": (689, 576, 29, 22),
        "greave R": (751, 608, 31, 24),
        "hoop": (788, 221, 110, 12),
        "helmet": (814, 64, 60, 30),
        "shield": (987, 223, 30, 30),
    },
}


def measure(frame, patches):
    data = subprocess.check_output(["magick", frame, "-depth", "8", "rgb:-"])
    size = subprocess.check_output(["magick", "identify", "-format", "%wx%h", frame])
    if size != b"1600x900" or len(data) != 1600 * 900 * 3:
        raise ValueError(f"Expected a 1600x900 capture, got {size!r}")
    passed = True
    for name, (x, y, width, height) in patches.items():
        pixels = [data[i:i + 3] for row in range(y, y + height)
                  for i in range((1600 * row + x) * 3, (1600 * row + x + width) * 3, 3)]
        red, green, blue = map(statistics.fmean, zip(*pixels))
        luma = [r * .2126 + g * .7152 + b * .0722 for r, g, b in pixels]
        mean, spread = statistics.fmean(luma), statistics.pstdev(luma)
        plate = name == "pauldron" or name.startswith("greave")
        ok = mean >= 50 and spread >= 20 and (not plate or blue >= red)
        passed &= ok
        print(f"{name:9} {width}x{height}+{x}+{y}  RGB {red:5.1f} {green:5.1f} {blue:5.1f}  "
              f"luma {mean:5.1f}  spread {spread:5.1f}  {'PASS' if ok else 'FAIL'}")
    return passed


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Pass seed 5, 1600x900, no-HUD captures at 8.0 and 8.8 seconds, in order")
    results = []
    for (time, patches), path in zip(PATCHES.items(), sys.argv[1:]):
        print(f"{time}s  {path}")
        results.append(measure(path, patches))
    sys.exit(0 if all(results) else 1)
