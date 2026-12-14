import itertools
from math import cos, pi, sin

import bmesh
import bpy
from mathutils import Vector as V


def blend(a, b, t):
    w = {}
    for x, k in [(a, 1 - t), (b, t)]:
        for key, f in ({x: 1} if isinstance(x, str) else x).items():
            w[key] = w.get(key, 0) + f * k
    return {key: f for key, f in w.items() if f > 0.00001}


def blender(v):
    return V((v[0], -v[2], v[1]))


class Cage:
    def __init__(self):
        self.verts = []
        self.weights = []
        self.faces = []
        self.regions = []
        self.zone = 0

    def add(self, v, w):
        self.verts.append(V(v))
        self.weights.append({w: 1} if isinstance(w, str) else dict(w))
        return len(self.verts) - 1

    def ring(self, n, c, u, v, w):
        return [self.add(V(c) + V(u) * cos(2 * pi * i / n) + V(v) * sin(2 * pi * i / n), w) for i in range(n)]

    def join(self, a, b, omit=()):
        assert len(a) == len(b)
        for j in range(len(a)):
            if j in omit:
                continue
            k = (j + 1) % len(a)
            self.faces.append((a[j], a[k], b[k], b[j]))
            self.regions.append(self.zone)
        return b

    def cap(self, ring, v, w):
        k = self.add(v, w)
        for i, p in enumerate(ring):
            self.faces.append((ring[i - 1], p, k))
            self.regions.append(self.zone)

    def align(self, a, b):
        def directions(ring):
            c = sum((self.verts[i] for i in ring), V()) / len(ring)
            return [(self.verts[i] - c).normalized() for i in ring]

        u, v = directions(a), directions(b)
        n = len(a)

        def score(pair):
            k, s = pair
            return sum(v[i].dot(u[(k + s * i) % n]) for i in range(n))

        k, s = max(((k, s) for k in range(n) for s in (1, -1)), key=score)
        return [a[(k + s * i) % n] for i in range(n)]

    def stack(self, rings, holes):
        for i, (a, b) in enumerate(itertools.pairwise(rings)):
            self.join(
                a, b, {j % len(a) for start, end, left, right in holes if start <= i < end for j in range(left, right)}
            )

        def edge(start, end, left, right):
            return (
                [rings[start][j % len(a)] for j in range(left, right)]
                + [rings[i][right % len(a)] for i in range(start, end)]
                + [rings[end][j % len(a)] for j in range(right, left, -1)]
                + [rings[i][left % len(a)] for i in range(end, start, -1)]
            )

        return [edge(*h) for h in holes]

    def divide(self, ring, a, b, count, offset):
        i, j = ring[a], ring[b]
        bridge = [
            self.add(
                self.verts[i].lerp(self.verts[j], t / count) + V(offset) * sin(pi * t / count),
                blend(self.weights[i], self.weights[j], t / count),
            )
            for t in range(1, count)
        ]
        return ring[a : b + 1] + bridge[::-1], ring[b:] + ring[: a + 1] + bridge

    def split_three(self, r, s, width):
        r = r[s:] + r[:s]
        first, rest = self.divide(r, 0, width, 2, (0, 0, 0))
        third, middle = self.divide(rest, 4, 4 + width, 2, (0, 0, 0))
        return first, middle, third

    def tube(self, opening, rows, end):
        a = opening
        for i, (c, u, v, w) in enumerate(rows):
            b = self.ring(len(a), c, u, v, w)
            if i == 0:
                a = self.align(a, b)
            a = self.join(a, b)
        self.cap(a, end, w)

    def object(self, name, arm):
        used = sorted({i for f in self.faces for i in f})
        ids = {i: k for k, i in enumerate(used)}
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([blender(self.verts[i]) for i in used], [], [tuple(ids[v] for v in f) for f in self.faces])
        for f, r in zip(mesh.polygons, self.regions):
            f.material_index = r
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
        assert len(bm.verts) - len(bm.edges) + len(bm.faces) == 2
        assert bm.calc_volume() > 0
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = arm
        groups = {b.name: obj.vertex_groups.new(name=b.name) for b in arm.data.bones}
        for i, k in ids.items():
            for key, f in self.weights[i].items():
                groups[key].add([k], f, "REPLACE")
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        return obj


def proxy(spec, revision):
    g = Cage()
    bones = {b["name"]: b for b in spec["bones"]}

    def torso():
        h = "hips"
        a, b, c, d = [f"spine_0{i}" for i in range(1, 5)]
        rows = [
            (1.191, -0.047, 0.299, 0.186, h),
            (1.231, -0.071, 0.295, 0.203, h),
            (1.313, -0.077, 0.277, 0.195, h),
            (1.395, -0.058, 0.236, 0.169, blend(h, a, 0.52)),
            (1.462, -0.032, 0.215, 0.149, blend(h, a, 0.88)),
            (1.541, -0.017, 0.219, 0.152, blend(a, b, 0.56)),
            (1.632, -0.009, 0.254, 0.175, blend(b, c, 0.18)),
            (1.711, 0.002, 0.288, 0.204, blend(b, c, 0.58)),
            (1.776, 0.01, 0.302, 0.216, blend(c, d, 0.22)),
            (1.831, 0.013, 0.303, 0.22, blend(c, d, 0.46)),
            (1.91, 0.025, 0.295, 0.204, blend(c, d, 0.79)),
            (1.977, 0.033, 0.268, 0.168, d),
            (2.012, 0.035, 0.202, 0.138, d),
            (2.044, 0.068, 0.139, 0.122, blend(d, "neck", 0.43)),
            (2.081, 0.111, 0.12, 0.13, blend(d, "neck", 0.8)),
            (2.12, 0.144, 0.112, 0.128, blend("neck", "head", 0.28)),
        ]
        rings = []
        for k, (y, z, x, r, w) in enumerate(rows):
            ring = []
            for j in range(32):
                u, v = cos(j * pi / 16), sin(j * pi / 16)
                side = "l" if u > 0 else "r"
                influence = (0, 0.08, 0.22, 0.52, 0.75, 0.54, 0.21)[k - 7] * abs(u) ** 2 if 7 <= k <= 13 else 0
                weight = blend(w, "clavicle_" + side, influence)
                if k < 3:
                    weight = blend(w, "thigh_" + side, [0.68, 0.36, 0.08][k] * abs(u) ** 0.72)
                arch = (0.088 if k == 0 else 0.03 if k == 1 else 0) * abs(v) ** 3
                flaring = 0 if revision == 1 else {6: 0.005, 7: 0.001, 8: -0.009, 9: 0.024, 10: 0.02}.get(k, 0)
                ring.append(g.add(((x + flaring) * u, y - arch, z + r * v), weight))
            rings.append(ring)
        left, right = g.stack(rings, [(8, 12, -4, 4), (8, 12, 12, 20)])
        leg_r, leg_l = g.divide(rings[0], 8, 24, 4, (0, -0.009, 0))
        return rings[-1], left, right, leg_l, leg_r

    def leg(opening, s):
        def n(label):
            return label + ("_l" if s == 1 else "_r")

        a, b, c, d, e, f = map(n, ("thigh", "thigh_twist", "shin", "shin_twist", "foot", "toes"))
        rows = [
            (0.162, 1.095, -0.046, 0.145, 0.175, blend("hips", a, 0.85)),
            (0.175, 1.051, -0.009, 0.152, 0.17, a),
            (0.189, 0.983, 0.017, 0.149, 0.166, blend(a, b, 0.12)),
            (0.207, 0.889, 0.052, 0.132, 0.151, blend(a, b, 0.36)),
            (0.229, 0.782, 0.098, 0.111, 0.124, blend(a, b, 0.6)),
            (0.235, 0.736, 0.108, 0.102, 0.117, blend(blend(a, b, 0.74), c, 0.16)),
            (0.24, 0.695, 0.115, 0.101, 0.12, blend(blend(a, b, 0.78), c, 0.5)),
            (0.247, 0.654, 0.102, 0.097, 0.108, blend(b, c, 0.85)),
            (0.255, 0.602, 0.069, 0.096, 0.109, c),
            (0.264, 0.532, 0.022, 0.11, 0.129, c),
            (0.275, 0.448, -0.015, 0.109, 0.126, blend(c, d, 0.18)),
            (0.284, 0.369, -0.04, 0.09, 0.103, blend(c, d, 0.41)),
            (0.294, 0.268, -0.063, 0.068, 0.082, blend(c, d, 0.74)),
            (0.299, 0.202, -0.067, 0.066, 0.081, blend(c, d, 0.87)),
            (0.304, 0.155, -0.055, 0.076, 0.109, blend(blend(c, d, 0.8), e, 0.47)),
        ]
        prev = opening
        for k, (x, y, z, w, h, weight) in enumerate(rows):
            if revision >= 2 and 8 <= k <= 11:
                w *= 1.10
            ring = g.ring(20, (s * x, y, z), (s * w, 0, 0), (0, 0.036 if k == 14 else 0, h), weight)
            if revision >= 3 and k < 3:
                for j, vertex in enumerate(ring):
                    g.verts[vertex].y -= [0.054, 0.042, 0.022][k] * max(0, -cos(j * pi / 10))
            if k == 0:
                prev = g.align(prev, ring)
            prev = g.join(prev, ring)
        for x, y, z, w, h, depth, t in [
            (0.307, 0.099, -0.029, 0.093, 0.087, 0.139, blend(d, e, 0.85)),
            (0.312, 0.083, 0.018, 0.1, 0.09, 0.105, e),
            (0.326, 0.077, 0.078, 0.106, 0.087, 0.06, e),
            (0.342, 0.067, 0.132, 0.124, 0.078, 0.022, blend(e, f, 0.09)),
            (0.35, 0.061, 0.164, 0.129, 0.068, 0, blend(e, f, 0.41)),
            (0.354, 0.055, 0.181, 0.128, 0.06, 0, blend(e, f, 0.82)),
        ]:
            ring = g.ring(20, (s * x, y, z), (s * w, 0, -0.19 * w), (0, h, depth), t)
            for j in ring:
                g.verts[j].y = max(0.0, g.verts[j].y)
            prev = g.join(prev, ring)
        holes = g.split_three(prev, 7, 6)
        for i, hole in enumerate(holes):
            joint = n(f"toe_{i + 1:02}")
            a = V(bones[joint]["head"])
            b = V(bones[joint]["tail"])
            rings = []
            for t, r, weight in [
                (0.29, 0.81, 0.34),
                (0.48, 0.93, 0.69),
                (0.66, 0.95, 0.96),
                (0.87, 0.93, 1),
                (1, 0.69, 1),
                (1.058, 0.38, 1),
            ]:
                u = [0.043, 0.04, 0.037][i] * r
                v = [0.05, 0.046, 0.041][i] * r
                pos = a.lerp(b, t)
                pos.y = v + 0.003 if t < 1 else 0.047
                rings.append((pos, (s * u, 0, -0.12 * u), (0, v, 0), blend(f, joint, weight)))
            g.tube(hole, rings, b + (b - a) * 0.09)

    def digits(opening, s, digit, radius):
        suffix = "_l" if s == 1 else "_r"
        prev = "hand" + suffix
        rings = []
        if revision >= 3 and digit != "thumb":
            for v in opening:
                g.weights[v] = blend(g.weights[v], digit + "_01" + suffix, 0.39)
        for index in range(1, 4):
            name = f"{digit}_0{index}" + suffix
            a, b = [V(bones[name][k]) for k in ["head", "tail"]]
            v = (b - a).normalized()
            u = v.cross(V((0, 0, 1))).normalized()
            w = v.cross(u)
            for t, r, amount in [
                (0, 1, 0.46),
                (0.26, 1.01, 0.85),
                (0.57, 0.9, 1),
                (0.82, 0.89, 0.91 if index < 3 else 1),
            ]:
                if index == 1 and (t == 0 or (digit == "thumb" and t < 0.5)):
                    continue
                weight = blend(prev, name, amount) if t < 0.8 else name
                if revision >= 3:
                    if index != 3:
                        following = f"{digit}_0{index + 1}" + suffix
                        if t > 0.5:
                            weight = blend(name, following, 0.075 if t < 0.8 else 0.264)
                    if t == 0.26:
                        weight = blend(prev, name, 0.742)
                pos = a.lerp(b, t)
                width = radius * r * (1 - index * 0.047)
                rings.append((pos, u * width, w * width, weight))
            prev = name
        rings[-1] = (a.lerp(b, 0.81), u * width * 0.79, w * width * 0.79, name)
        rings.append((a.lerp(b, 0.986), u * width * 0.5, w * width * 0.5, name))
        g.tube(opening, rings, b + v * 0.006)

    def arm(opening, s):
        side = "_l" if s == 1 else "_r"
        a, b, c, d, e, k = [
            x + side for x in ("upper_arm", "upper_arm_twist", "forearm", "forearm_twist", "hand", "clavicle")
        ]
        rows = [
            (0.316, 1.901, 0.046, 0.126, 0.14, blend(k, a, 0.59)),
            (0.353, 1.88, 0.044, 0.136, 0.147, blend(k, a, 0.83)),
            (0.392, 1.821, 0.043, 0.133, 0.141, a),
            (0.423, 1.756, 0.042, 0.111, 0.127, blend(a, b, 0.06)),
            (0.465, 1.692, 0.048, 0.106, 0.127, blend(a, b, 0.25)),
            (0.501, 1.613, 0.036, 0.096, 0.116, blend(a, b, 0.53)),
            (0.526, 1.552, 0.02, 0.082, 0.093, blend(blend(a, b, 0.72), c, 0.1)),
            (0.546, 1.509, 0.018, 0.081, 0.092, blend(blend(a, b, 0.8), c, 0.49)),
            (0.562, 1.473, 0.034, 0.084, 0.091, blend(b, c, 0.85)),
            (0.587, 1.423, 0.051, 0.099, 0.111, c),
            (0.615, 1.367, 0.078, 0.106, 0.115, blend(c, d, 0.09)),
            (0.647, 1.301, 0.1, 0.094, 0.106, blend(c, d, 0.36)),
            (0.685, 1.215, 0.135, 0.073, 0.085, blend(c, d, 0.66)),
            (0.717, 1.143, 0.165, 0.059, 0.072, blend(c, d, 0.89)),
            (0.732, 1.108, 0.18, 0.056, 0.072, blend(blend(c, d, 0.88), e, 0.51)),
            (0.74, 1.077, 0.191, 0.055, 0.081, blend(d, e, 0.91)),
            (0.754, 1.041, 0.205, 0.058, 0.099, e),
            (0.769, 0.996, 0.215, 0.059, 0.109, e),
            (0.783, 0.958, 0.228, 0.055, 0.112, e),
            (0.797, 0.927, 0.236, 0.047, 0.107, e),
        ]
        rings = []
        for i, (x, y, z, r, q, w) in enumerate(rows):
            if revision >= 2 and i < 4:
                r += [0.011, 0.019, 0.012, 0.004][i]
            if revision >= 2 and 9 <= i < 13:
                r *= 1.09
            tilt = 0.52 if i < 8 else 0.418 if i < 14 else 0.33
            if revision >= 3:
                if 5 <= i <= 9:
                    w = blend(
                        blend(a, b, [0.53, 0.7, 0.75, 0.8, 0.82][i - 5]), c, [0.03, 0.26, 0.51, 0.745, 0.95][i - 5]
                    )
                if i < 3:
                    w = blend(k, a, [0.36, 0.665, 0.91][i])
            ring = g.ring(
                24, (s * x, y, z), (s * r * cos(tilt), r * sin(tilt), 0), (0, q * (0.28 if i > 7 else 0.02), q), w
            )
            if revision >= 2 and i <= 4:
                for j, vertex in enumerate(ring):
                    inner = max(0, -cos(j * pi / 12))
                    g.verts[vertex].x += s * inner * [0.119, 0.117, 0.091, 0.055, 0.019][i]
                    g.verts[vertex].y -= inner * [0.066, 0.073, 0.05, 0.031, 0.01][i]
            rings.append(ring)
        if revision >= 3:
            for j in range(24):
                digit = "middle" if j <= 2 or j >= 22 or 10 <= j <= 14 else "index" if j < 10 else "ring"
                g.weights[rings[-2][j]] = blend(e, digit + "_01" + side, 0.145)
        g.join(g.align(opening, rings[0]), rings[0])
        (thumb,) = g.stack(rings, [(15, 18, 7, 11)])
        digits(thumb, s, "thumb", 0.039)
        for hole, f in zip(g.split_three(rings[-1], 2, 8), ["index", "middle", "ring"]):
            digits(hole, s, f, 0.036)

    def skull(opening):
        head = "head"
        rows = [
            (2.126, 0.172, 0.121, 0.143, 2.06),
            (2.147, 0.201, 0.125, 0.179, 2.039),
            (2.161, 0.226, 0.132, 0.188, 2.075),
            (2.174, 0.228, 0.137, 0.184, 2.122),
            (2.193, 0.224, 0.146, 0.174, 2.16),
            (2.214, 0.212, 0.15, 0.168, 2.199),
            (2.236, 0.201, 0.146, 0.16, 2.217),
            (2.254, 0.201, 0.141, 0.146, 2.234),
            (2.282, 0.199, 0.149, 0.176, 2.264),
            (2.315, 0.196, 0.146, 0.17, 2.305),
            (2.352, 0.2, 0.135, 0.152, 2.352),
            (2.394, 0.203, 0.101, 0.109, 2.394),
            (2.417, 0.205, 0.055, 0.06, 2.417),
        ]
        rings = []
        for k, (y, z, w, r, front) in enumerate(rows):
            ring = []
            for j in range(32):
                u, v = cos(j * pi / 16), sin(j * pi / 16)
                jaw = max(0, v) * [0.62, 0.99, 0.98, 0.69, 0.12, 0, 0, 0, 0, 0, 0, 0, 0][k]
                weight = blend(blend("neck", head, [0.53, 0.77, 0.94][k] if k < 3 else 1), "jaw", jaw)
                nose = [0, 0, 0, 0, 0.016, 0.056, 0.043, 0.034, 0.014, 0, 0, 0, 0][k] if j == 8 else 0
                ring.append(g.add((w * u, y + (front - y) * max(0, v) ** 2, z + r * v + nose), weight))
            rings.append(ring)
        g.join(opening, rings[0])
        ear_l, ear_r, tusk_l, tusk_r, braid = g.stack(
            rings, [(5, 8, -2, 2), (5, 8, 14, 18), (3, 5, 4, 6), (3, 5, 10, 12), (8, 11, 22, 26)]
        )
        g.cap(rings[-1], (0, 2.4205, 0.206), head)
        for s, ear, tusk in [(1, ear_l, tusk_l), (-1, ear_r, tusk_r)]:
            g.tube(
                ear,
                [
                    ((s * x, y, z), (0, r, 0), (0, 0, r * 0.66), head)
                    for x, y, z, r in [
                        (0.155, 2.238, 0.18, 0.049),
                        (0.191, 2.267, 0.15, 0.043),
                        (0.23, 2.3, 0.112, 0.029),
                        (0.261, 2.331, 0.078, 0.012),
                    ]
                ],
                (s * 0.289, 2.36, 0.058),
            )
            g.zone = 1
            g.tube(
                tusk,
                [
                    ((s * x, y, z), (r * s, 0, 0), (0, r * dy, r * dz), head)
                    for x, y, z, r, dy, dz in [
                        (0.095, 2.16, 0.394, 0.026, 1, 0),
                        (0.11, 2.163, 0.418, 0.031, 1, -0.4),
                        (0.132, 2.18, 0.436, 0.024, 0.46, -1),
                        (0.154, 2.224, 0.45, 0.016, 0.05, -1),
                        (0.168, 2.26, 0.45, 0.008, -0.14, -1),
                    ]
                ],
                (s * 0.177, 2.303, 0.437),
            )
            g.zone = 0
        g.zone = 2
        rings = []
        prev = head
        for i in range(1, 5):
            key = f"braid_0{i}"
            a, b = [V(bones[key][k]) for k in ["head", "tail"]]
            v = (b - a).normalized().cross(V((1, 0, 0)))
            for t, f in [(0, 0.82), (0.2, 1), (0.42, 0.91), (0.66, 1), (0.89, 0.82)]:
                if i == 1 and t < 0.66:
                    continue
                r = (0.065 - 0.006 * i) * f
                rings.append((a.lerp(b, t), (r, 0, 0), v * r, blend(prev, key, min(1, 0.5 + 2 * t))))
            prev = key
        g.tube(braid, rings, b)
        g.zone = 0

    neck, left, right, leg_l, leg_r = torso()
    leg(leg_l, 1)
    leg(leg_r, -1)
    arm(left, 1)
    arm(right, -1)
    skull(neck)
    if revision >= 3:
        soften(g)
    return g


def soften(g):
    def clamp(f):
        return min(1, max(0, f))

    for v, weights in zip(g.verts, g.weights):
        side = "_l" if v.x > 0 else "_r"
        x, y, z = abs(v.x), v.y, v.z

        def limb(a, b, d, w, weights=weights, side=side):
            if w > 0:
                frac = clamp(0.5 - d)
                first = weights.get(a + side, 0) + weights.get(a + "_twist" + side, 0)
                second = weights.get(b + side, 0) + weights.get(b + "_twist" + side, 0)
                if first + second < 0.999:
                    return
                u = weights.get(a + "_twist" + side, 0) / first if first else 0.81
                f = weights.get(b + "_twist" + side, 0) / second if second else 0
                target = blend(blend(a + side, a + "_twist" + side, u), blend(b + side, b + "_twist" + side, f), frac)
                mixed = blend(weights, target, w)
                weights.clear()
                weights.update(mixed)

        if 0.32 < x < 0.75 and 1.22 < y < 1.79:
            d = (y - 1.508) * 0.88 - (x - 0.545) * 0.466 - (z - 0.02) * 0.13
            limb("upper_arm", "forearm", d / 0.47, clamp((z + 0.019) / 0.075))
        elif 0.04 < x < 0.43 and 0.37 < y < 1.04:
            limb("thigh", "shin", (y - 0.697) / 0.45, clamp((0.116 - z) / 0.087))
        if x < 0.39 and 0.945 < y < 1.48:
            amt = max(clamp((z + 0.09) / 0.151), clamp(1.45 - x / 0.11))
            t = clamp(0.5 - (y - 1.237) / 0.56)
            if t > 0:
                target = blend("hips", blend("thigh_r", "thigh_l", clamp(0.5 + v.x / 0.14)), t)
                mixed = blend(weights, target, amt)
                weights.clear()
                weights.update(mixed)
