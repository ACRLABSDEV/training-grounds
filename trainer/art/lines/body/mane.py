from math import cos, sin, tau
import random
import numpy as np
from detail import Form, V, color, mix, blend, spline


def hair(spec, rev):
    mass = Form("Reef_Crest", 0.61)
    flies = Form("Reef_Strands", 0.58)
    rng = random.Random(514)
    dark = color("411c31")
    mid = color("ac3028")
    light = color("f07c39")
    fire = color("ffba64")

    def lock(rows, ink, w="head", axis=(1, 0, 0), n=9, ribbons=1, steps=2):
        seed = rng.random()

        def dye(t, a, p):
            pigment = mix(dark, ink, min(1, t * 2.2))
            pigment = mix(pigment, light, 0.16 * t + 0.19 * max(0, sin(a * 2 + seed * 3)))
            return pigment * (0.86 + 0.07 * cos(4 * a + t * 2) + 0.09 * sin(7 * a + seed * 7))

        mass.path(rows, n, w, dye, axis, steps, flute=0.07)
        for k in range(ribbons):
            strand = []
            u = V(axis)
            phase = (k + seed) * tau / ribbons
            for j, r in enumerate(rows):
                p = V(r[:3])
                a = V(rows[max(0, j - 1)][:3])
                b = V(rows[min(j + 1, len(rows) - 1)][:3])
                tangent = (b - a).normalized()
                v = tangent.cross(u).normalized()
                u = v.cross(tangent).normalized()
                angle = phase + 0.5 * j / len(rows)
                offset = u * (cos(angle) * r[3]) + v * (sin(angle) * r[-1])
                p += offset * 1.04
                if j == len(rows) - 1:
                    p += tangent * rng.uniform(11, 33) + v * rng.uniform(-12, 12)
                strand.append((*p, max(1.8, r[3] * 0.57), 3.0))
                if j == 0:
                    across = offset.cross(tangent).normalized()
            flies.path(
                strand, 3, w, lambda t, a, p: mix(ink, fire, 0.22 + 0.25 * t), axis=across, steps=steps, card=True
            )

    for i in range(-5, 6):
        f = i / 5
        k = abs(f)
        x = 112 * f
        a = rng.uniform(-7, 7)
        rows = [
            (x * 0.80, 2332 - 19 * k, 322 - 38 * k, 19, 23),
            (x, 2370 - 38 * k + a, 332 - 34 * k, 26, 24),
            (x * 1.23 + 6, 2420 - 62 * k * k + a, 284, 28, 31),
            (x * 1.1 + 13, 2450 - 82 * k * k + a, 208, 28, 32),
            (x * 0.84 + 18, 2441 - 82 * k * k, 143, 26, 36),
            (x * 0.56 + 6, 2398 - 56 * k, 62, 18, 26),
            (x * 0.25, 2326 - 29 * k, 6, 13, 12),
        ]
        lock(rows, mix(mid, dark, 0.62 * k), n=12, ribbons=3)
    for s in (1, -1):
        for i in range(5):
            y = 2269 + 17 * i
            lock(
                [
                    (120 * s, y + 5, 268, 12),
                    (149 * s, y + 22, 242, 18),
                    (147 * s, y + 44, 179, 18),
                    (119 * s, y + 48, 94, 21),
                    (74 * s, y + 33, 49, 22),
                    (20 * s, y + 2, 7, 10),
                ],
                mix(dark, mid, 0.08 * i),
                axis=(0, 1, 0),
                ribbons=2,
            )
        for j in range(3):
            lock(
                [
                    (s * (118 - 7 * j), 2330 + 16 * j, 258, 12),
                    (s * (140 - j * 3), 2311 + 19 * j, 282, 11),
                    (s * (144 + j * 2), 2278 + 19 * j, 270, 10),
                    (s * (139 + 8 * j), 2230 + 18 * j, 281, 1),
                ],
                dark,
                axis=(1, 0, 0),
                ribbons=1,
            )
    for i in range(5):
        f = (i - 2) / 2
        rows = [
            (f * 44, 2351, 337, 12, 13),
            (f * 55 - 11, 2404, 340, 21, 27),
            (f * 68 - 9, 2468 - 14 * abs(f), 289, 26, 28),
            (f * 67 + 19, 2491 - 17 * abs(f), 219, 24, 28),
            (f * 59 + 32, 2483 - 17 * abs(f), 139, 20, 23),
            (f * 50 + 42, 2451, 58, 11, 17),
            (f * 33 + 39, 2433 + i * 6, 2 - i * 9, 1, 1),
        ]
        lock(rows, mix(mid, light, 0.26 + 0.13 * i), ribbons=4, n=12)
    bones = {b["name"]: b for b in spec["bones"]}
    keys = ["braid_0" + str(j) for j in range(1, 5)]
    knots = np.array([bones[k]["head"] for k in keys] + [bones[keys[-1]]["tail"]]) * 1000

    def attach(t, p):
        loc = float(np.interp(-p.y, [-v[1] for v in knots], [0, 1, 2, 3, 4]))
        k = min(3, int(loc))
        f = loc - k
        before = "head" if not k else keys[k - 1]
        if f < 0.36:
            return blend(before, keys[k], 0.5 + 0.5 * f / 0.36)
        return blend(keys[k], keys[min(3, k + 1)], max(0, (f - 0.64) * 0.5 / 0.36))

    def center(t):
        p = V(spline(knots, min(1, t)))
        v = V(spline(knots, min(1, t + 0.005)) - spline(knots, max(0, t - 0.005))).normalized()
        return p, v.cross(V((1, 0, 0))).normalized()

    for k in range(3):
        rows = []
        for i in range(41):
            t = 0.052 + 0.882 * i / 40
            p, v = center(t)
            f = (t - 0.052) * tau * 2.45 + k * tau / 3
            r = 1 - 0.47 * t
            p += V((48 * r * cos(f), 0, 0)) + v * 25 * r * sin(2 * f)
            rows.append((*p, 38 * r, 34 * r))
        lock(rows, [mid, mix(mid, light, 0.5), mix(mid, dark, 0.32)][k], n=10, ribbons=3, steps=1, w=attach)
    for j, t in enumerate([0.217, 0.23, 0.247, 0.838, 0.865, 0.89]):
        p, v = center(t)
        width = [79, 82, 80, 52, 53, 50][j]
        rows = []
        for u, scale in [(-0.011, 0.985), (-0.008, 1), (0.008, 1), (0.011, 0.985)]:
            p, _ = center(t + u)
            rows.append((*p, width * scale, width * 0.79 * scale))
        mass.path(rows, 18, attach, color("eead4f" if j in (0, 2, 3, 5) else "502437"))
    for i in range(8):
        a = i * tau / 8
        u, v = cos(a), sin(a)
        length = rng.randint(0, 65)
        lock(
            [
                (25 * u, 1817, -291 + 18 * v, 13),
                (29 * u, 1771, -300 + 23 * v, 15),
                (34 * u + 4, 1715, -296 + 26 * v, 15),
                (49 * u + 10, 1666 + length * 0.45, -286 + 38 * v, 10),
                (56 * u + 21, 1604 + length, -297 + 51 * v, 1),
            ],
            mix(mid, light, 0.15 * i),
            n=7,
            ribbons=1,
            w=attach,
        )
    return [mass, flies]
