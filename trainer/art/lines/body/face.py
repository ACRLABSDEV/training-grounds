from math import sin, cos, pi, sqrt, exp, copysign
from loops import blend


def bell(d):
    return exp(-d * d)


def jaw(t):
    return blend("head", "jaw", t)


def skull(g, neck):
    rows = [
        (2126, 171, 121, 143, 2057, 320, 0.54),
        (2144, 196, 131, 170, 2031, 375, 0.95),
        (2151, 218, 139, 182, 2045, 408, 1),
        (2159, 224, 141, 186, 2067, 424, 1),
        (2166, 227, 141, 188, 2092, 418, 1),
        (2171, 229, 140, 188, 2103, 410, 1),
        (2175, 229, 139, 189, 2109, 416, 0.94),
        (2179, 228, 138, 190, 2131, 422, 0.46),
        (2184, 227, 139, 190, 2153, 414, 0),
        (2189, 223, 142, 190, 2164, 415, 0),
        (2195, 217, 149, 184, 2174, 410, 0),
        (2201, 212, 153, 181, 2180, 405, 0),
        (2208, 208, 154, 179, 2192, 398, 0),
        (2216, 207, 154, 178, 2204, 390, 0),
        (2229, 206, 151, 176, 2221, 376, 0),
        (2244, 204, 148, 176, 2240, 371, 0),
        (2259, 203, 148, 175, 2258, 374, 0),
        (2276, 201, 150, 175, 2279, 391, 0),
        (2297, 199, 155, 178, 2296, 391, 0),
        (2311, 198, 154, 177, 2311, 379, 0),
        (2320, 198, 149, 173, 2321, 367, 0),
        (2344, 199, 141, 162, 2346, 359, 0),
        (2370, 201, 129, 142, 2371, 346, 0),
        (2392, 204, 102, 111, 2392, 315, 0),
        (2411, 205, 67, 74, 2411, 279, 0),
        (2419, 206, 32, 34, 2419, 240, 0),
    ]
    nose = {
        9: [1, 2, 0, -3, -6, -5, -6],
        10: [18, 19, 6, 8, 11, 6, -4],
        11: [55, 47, 27, 4, 18, 15, -3],
        12: [71, 69, 56, 32, 26, 16, -3],
        13: [73, 70, 51, 28, 17, 6, -2],
        14: [71, 67, 47, 14, 3, 1, 0],
        15: [57, 54, 32, 4],
        16: [45, 41, 22, -1],
        17: [19, 16, 8, 0],
        18: [6, 7, 6, 4],
    }
    rings = []
    frac = [0, 0.06, 0.12, 0.18, 0.24, 0.30, 0.365, 0.43, 0.495, 0.56, 0.63, 0.70, 0.78, 0.863, 0.94, 0.984, 1]
    for k, (cy, cz, width, r, fy, fz, jo) in enumerate(rows):
        ring = []
        for i in range(48):
            a = (i - 32) * pi / 16 + pi
            if i <= 32:
                j = abs(i - 16)
                f = frac[j]
                v = sqrt(1 - f * f)
                x = copysign(width * f, 16 - i)
                y = cy + (fy - cy) * v ** (2.6 if k < 6 else 3.3)
                z = cz + (fz - cz) * v
                if 1 <= k <= 9:
                    z += (9 * bell((j - 6) / 3.7) - 10 * bell((j - 10) / 2.5)) * bell((k - 6) / 4.6)
                    y -= bell((k - 7) / 2.8) * 15 * bell((j - 10) / 4)
                    if 3 <= k <= 5:
                        z += 6 * bell((j - 3) / 2)
                if 8 <= k <= 16:
                    z += 19 * bell((j - 10) / 2.8) * bell((k - 12.6) / 2.1) - 10 * bell((j - 7.1) / 3.1) * bell(
                        (k - 15) / 1.65
                    )
                    z -= 7 * bell((j - (7 - (k - 10) * 0.51)) / 1.36) * bell((k - 9) / 2.8)
                if k in nose and j < len(nose[k]):
                    z += nose[k][j]
                if 13 <= k <= 21:
                    y += (j - 6) * 1.9 * bell((j - 7) / 7) * bell((k - 17) / 3)
                    z += 14 * bell((j - 7) / 5.4) * bell((k - 17.8) / 1.14) - 6 * bell((j - 13) / 2.2) * bell(
                        (k - 16) / 2.5
                    )
                    z -= 5 * bell(j / 1.1) * bell((k - 19) / 2.1)
                    if i < 16:
                        y += 3 * bell((j - 8) / 4) * bell((k - 17) / 2.1)
                w = blend(
                    blend("neck", "head", [0.57, 0.77, 0.94][k] if k < 3 else 1), "jaw", jo * min(1, v * 1.24)
                )
            else:
                x, y, z = width * cos(a), cy, cz + r * sin(a)
                w = blend("neck", "head", [0.53, 0.74, 0.91][k] if k < 3 else 1)
            ring.append(g.add((0.001 * x, 0.001 * y, 0.001 * z), w))
        rings.append(ring)
    for i in range(32):
        a = 2 * i if i < 16 else i + 16
        r = rings[0]
        g.faces.append(
            (neck[i], neck[(i + 1) % 32], r[(a + 1 + (i < 16)) % 48], r[a + 1], r[a])
            if i < 16
            else (neck[i], neck[(i + 1) % 32], r[(a + 1) % 48], r[a])
        )
        g.regions.append(0)
    mouth, left, right, ear_l, ear_r = g.stack(
        rings, [(6, 8, 7, 25), (13, 17, 5, 13), (13, 17, 19, 27), (11, 18, -2, 2), (11, 18, 30, 34)]
    )
    g.cap(rings[-1], (0, 2.4204, 0.206), "head")
    for side, orb, ear in [(1, left, ear_l), (-1, right, ear_r)]:
        socket(g, orb, side)
        pinna(g, ear, side)
    lips(g, mouth)


def socket(g, opening, s):
    prev = opening
    for k, (w, h, depth) in enumerate(
        [(40, 25, 355), (37, 19, 360), (34, 16, 365), (31, 12, 369), (30, 9.2, 367), (29, 9, 356), (25, 8, 329)]
    ):
        ring = []
        for j in range(len(opening)):
            a = j * pi * 2 / len(opening)
            u, v = cos(a), sin(a)
            dx = w * u
            dy = h * v * (1 if v < 0 else 0.90) + 0.238 * dx + (1 if s > 0 else -1) * max(0, v) * 1.35
            z = depth - 0.32 * dx
            if 1 <= k <= 5:
                z = 340 + sqrt(max(0, 39**2 - dx * dx - dy * dy)) + [0, 6, 5.2, 3.4, 2, -3][k]
                z += max(0, -u) * max(0, 3 - k) * 4
            ring.append(g.add((s * (66 + dx) * 0.001, 2.244 + dy * 0.001, z * 0.001), "head"))
        if k == 0:
            prev = g.align(prev, ring)
        prev = g.join(prev, ring)
    g.cap(prev, (s * 0.066, 2.244, 0.319), "head")


def lips(g, opening):
    prev = opening
    for k, (w, h, depth) in enumerate(
        [(73, 15, 422), (70, 12, 428), (69, 8, 427), (67, 6.5, 421), (64, 9, 407), (61, 16, 386), (56, 21, 367)]
    ):
        ring = []
        for j in range(len(opening)):
            a = j * pi * 2 / len(opening)
            u, v = cos(a), sin(a)
            y = 2135 + h * v - 3 * u * u + 2 * u + max(0, v) * bell((abs(u) - 0.24) / 0.16) * 2
            z = depth - 22 * u * u + max(0, -v) * 2
            ring.append(g.add((w * u * 0.001, y * 0.001, z * 0.001), jaw(max(0, min(1, 0.5 - (y - 2133) / 33)))))
        if not k:
            prev = g.align(prev, ring)
        prev = g.join(prev, ring)
    g.cap(prev, (0, 2.131, 0.35), jaw(0.5))


def pinna(g, opening, s):
    prev = opening
    for i, (x, y, z, h, d) in enumerate(
        [
            (163, 2244, 211, 43, 34),
            (174, 2250, 201, 58, 29),
            (189, 2263, 189, 67, 25),
            (208, 2274, 171, 57, 24),
            (230, 2295, 149, 44, 18),
            (259, 2320, 128, 29, 14),
            (287, 2343, 105, 16, 9),
            (309, 2358, 89, 7, 5),
        ]
    ):
        ring = []
        for j in range(len(opening)):
            a = j * 2 * pi / len(opening)
            u, v = cos(a), sin(a)
            fold = 0
            if v > 0:
                fold = (
                    9 * bell((u - 0.84) / 0.22) - d * 1.12 * bell((u - 0.17) / 0.52) + 8 * bell((u + 0.53) / 0.23)
                ) * min(1, i * 0.9, (8 - i) * 0.36)
            xx = x - 0.16 * h * u + 0.25 * d * v
            yy = y + u * h
            zz = z + v * d + fold - 0.15 * h * u
            if s < 0 and 4 <= i <= 5:
                yy -= 10 * bell((i - 4) / 0.59) * max(0, u) ** 5
            ring.append(g.add((s * xx * 0.001, yy * 0.001, zz * 0.001), "head"))
        if not i:
            prev = g.align(prev, ring)
        prev = g.join(prev, ring)
    g.cap(prev, (s * 0.332, 2.372, 0.073), "head")
