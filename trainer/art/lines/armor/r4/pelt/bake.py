import math
from pathlib import Path
import subprocess
import sys

import numpy as np


here = Path(__file__).resolve().parent
weave = here.parents[1] / "maps"
size = 4096
width = 3072
planes = ("base", "normal", "orm")


def smooth(v):
    t = np.clip(v, 0, 1)
    return t * t * (3 - 2 * t)


def mist(rng, nx, ny):
    a = rng.standard_normal((ny + 1, nx + 1), dtype="f")
    for n, resolution in ((nx, width), (ny, size)):
        t = np.arange(resolution, dtype="f") * (n / resolution)
        i = t.astype(np.int32)
        mix = smooth(t - i.astype("f"))
        a = (a[:, i] * (1 - mix) + a[:, i + 1] * mix).T
    return a


def stroke(rng, coord, step):
    p = coord / step + 1024
    i = p.astype(np.int32)
    mix = smooth(p - i.astype("f"))
    a = rng.standard_normal(2048, dtype="f")
    return a[i & 2047] * (1 - mix) + a[(i + 1) & 2047] * mix


def rake(rng, tone, height, center, root, length, radius, scale):
    tilt = rng.normal(0, .20)
    bend = rng.normal(0, radius * .43)
    curl = rng.normal(0, radius * .13)
    first = max(0, math.ceil(root))
    last = min(size, int(root + length * 1.19))
    if first >= last:
        return
    rows = np.arange(first, last, dtype="f")[:, None]
    t = (rows - root) / length
    arc = center + tilt * length * (t - .5) + bend * np.sin(math.pi * t) + curl * np.sin(2 * math.pi * t)
    lo = max(0, int(arc.min() - 1.45 * radius))
    hi = min(width, int(arc.max() + 1.45 * radius))
    if lo >= hi:
        return
    ratio = np.clip(1.08 - .62 * t ** 1.6, .35, 1.1)
    u = (np.arange(lo, hi, dtype="f")[None] - arc) / ratio
    v = u + 1.3 * np.sin(7.4 * t + .11 * u) + .9 * np.cos(16 * t + .06 * u)
    broader = stroke(rng, u, 20)
    groups = stroke(rng, v, 7)
    fibers = stroke(rng, v, 2.7)
    silk = stroke(rng, v + 1.4 * np.sin(.18 * u + 6.3 * t), 1.42)
    w = u / radius
    tip = 1.03 - .39 * w ** 2 + .035 * broader + .044 * groups + .036 * fibers + .026 * silk
    outside = np.abs(w) - .025 * fibers - .043 * groups - .022 * silk
    opacity = smooth((.98 - outside) * 6) * smooth((tip - t) * 20) * smooth((t - .04) * 3.2)
    mask = smooth(1.04 - w ** 2)
    strands = 3.7 * groups + 8.1 * fibers + 6.5 * silk
    field = mask * (14 + 6 * t) + rng.normal(0, 4.1) + 4 * broader + strands
    h = mask * (3.3 + 2.5 * t) + .85 * broader + .31 * groups + .24 * fibers + .11 * silk
    contact = smooth((.96 - outside) * 4) * smooth((tip + .052 - t) * 11) * smooth((t - .47) * 3.1)
    zone = np.s_[first:last, lo:hi]
    tone[zone] -= 12 * scale * contact
    tone[zone] += (field - 11 - tone[zone]) * opacity * scale
    height[zone] += (h - 3 - height[zone]) * opacity * scale


def flyaways(rng, tone, height, count, wide):
    rows = np.arange(364, dtype="f")[None, :]
    def strand(mean, spread):
        return mean + spread * rng.standard_normal((256, 1), dtype="f")
    for _ in range(count // 256):
        y = rows + rng.integers(-300, size, (256, 1), dtype=np.int32)
        duration = np.clip(strand(204, 72), 60, 364)
        t = np.minimum(1, rows / duration)
        x = strand(width * .5, width * .50) + strand(0, .26) * rows + strand(0, 23) * np.sin(math.pi * t)
        x += strand(0, 6.4) * np.sin(6.28 * t) + strand(0, 1.9) * np.sin(21.1 * t)
        gain = np.clip(strand(.75, .16), .45, 1.1)
        density = smooth(t * 2.4) * smooth((1 - t) * 3.8) * gain
        shade = np.clip(strand(14, 18), -27, 47)
        valid = (y >= 0) & (y < size) & (x >= 2) & (x < width - 3) & (t < 1)
        ix = x[valid].astype(np.int32)
        iy = y[valid].astype(np.int32)
        dx = x[valid] - ix.astype("f")
        amplification = (shade * density)[valid]
        strength = density[valid]
        for k in (-1, 0, 1, 2):
            alpha = np.exp(-((dx - k) / wide) ** 2)
            tone[iy, ix + k] += alpha * amplification
            height[iy, ix + k] += alpha * strength * .41


def fur():
    rng = np.random.default_rng(3400272414)
    foundation = mist(rng, 6, 5) * .55 + mist(rng, 18, 12) * .37 + mist(rng, 27, 29) * .20
    tone = mist(rng, 157, 56) * 5 + mist(rng, 472, 123) * 4
    height = tone * .1
    for length, radius, blend in [(528, 123, 1.), (266, 56, .79)]:
        roots = []
        for y in np.arange(-length, size, length * .47):
            offset = rng.random()
            for x in np.arange(-radius * 2, width + radius, radius * 1.12):
                root = y + rng.uniform(-.33, .33) * length
                center = x + (offset + rng.uniform(-.28, .28)) * radius
                roots.append((root, center, length * rng.uniform(.65, 1.39), radius * rng.uniform(.65, 1.43)))
        for y, x, l, r in sorted(roots, reverse=True):
            rake(rng, tone, height, x, y, l, r, blend)
    flyaways(rng, tone, height, 17920, .88)
    sway = 54 * mist(rng, 5, 7) + 21 * mist(rng, 13, 18) + 2.7 * mist(rng, 43, 52)
    for start in range(0, size, 256):
        chunk = np.s_[start:start + 256, :]
        q = np.arange(width, dtype="f")[None, :] + sway[chunk]
        a = np.floor(q).astype(np.int32)
        t = q - a.astype("f")
        x = a % width
        nx = (x + 1) % width
        iy = np.arange(start, start + 256)[:, None]
        for image in (height, tone):
            image[chunk] = (1 - t) * image[iy, x] + t * image[iy, nx]
    tone += foundation * 6 + rng.standard_normal(tone.shape, dtype="f") * 2
    tone -= tone.mean()
    smooth_height = height * .5
    for dim in (0, 1):
        for n in (-1, 1):
            smooth_height += .125 * np.roll(height, n, axis=dim)
    height = smooth_height * .74 + .20 * height
    return tone, height


def cloth(name):
    img = weave / f"cloth_{name}.jpg"
    raw = subprocess.check_output(["magick", str(img), "-crop", "1024x4096+1536+0", "+repage", "-depth", "8", "rgb:-"])
    return np.frombuffer(raw, np.uint8).reshape(size, size - width, 3)


def write(name, channels):
    rgb = np.empty((size, size, 3), np.uint8)
    rgb[:, width:] = cloth(name)
    for i, channel in enumerate(channels):
        rgb[::-1, :width, i] = np.clip(channel, 0, 255)
    path = here / f"cloth_{name}.jpg"
    temp = path.with_suffix(".partial.jpg")
    subprocess.run(["magick", "-size", "4096x4096", "-depth", "8", "rgb:-", "-sampling-factor", "4:4:4", "-quality", "93", "-strip", str(temp)], input=rgb.tobytes(), check=True)
    temp.replace(path)


def bake(force=False):
    if not force and all((here / f"cloth_{name}.jpg").exists() for name in planes):
        return here
    tone, height = fur()
    gray = 201 + tone * 1.04
    write("base", [gray] * 3)
    dy, dx = np.gradient(height)
    scale = 127 / np.sqrt(1 + dx * dx + dy * dy)
    write("normal", (128 - dx * scale, 128 - dy * scale, 128 + scale))
    occ = np.zeros_like(tone)
    for d in (3, 8, 27, 62):
        for axis in (0, 1):
            ridge = np.roll(height, d, axis=axis) + np.roll(height, -d, axis=axis) - 2 * height
            occ += np.maximum(0, ridge) / d ** .64
    write("orm", (251 - 12 * occ, np.clip(212 - .57 * tone - 1.2 * height, 161, 249), 0))
    return here


if __name__ == "__main__":
    print(bake("force" in sys.argv))
