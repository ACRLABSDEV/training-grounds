from math import pi, tau, cos, sin
from mathutils import Vector as V
import numpy as np
import bpy
from loops import blend, blender


def color(value):
    return np.array(list(bytes.fromhex(value)), dtype=float)


def unit(x):
    return min(1, max(0, x))


def mix(a, b, t):
    return a + (b - a) * unit(t)


def linear(c):
    return (*((np.maximum(1, c) / 255) ** 2.2), 1.0)


def spline(rows, t):
    u = t * (len(rows) - 1)
    j = min(len(rows) - 2, int(u))
    f = u - j
    p, a, b, q = rows[max(0, j - 1)], rows[j], rows[j + 1], rows[min(len(rows) - 1, j + 2)]
    return a + 0.5 * f * ((b - p) + f * ((2 * p - 5 * a + 4 * b - q) + f * (3 * (a - b) + q - p)))


class Form:
    def __init__(self, name, rough=0.5):
        self.name = name
        self.verts = []
        self.faces = []
        self.rgb = []
        self.skin = []
        self.st = []
        self.rough = rough

    def point(self, xyz, c, w, uv=(0.0, 0.0)):
        self.verts.append(blender(V(xyz) * 0.001))
        self.rgb.append(linear(c))
        self.skin.append({w: 1} if isinstance(w, str) else w)
        self.st.append(uv)
        return len(self.verts) - 1

    def link(self, r, q, cycle=True):
        for i in range(len(r) if cycle else len(r) - 1):
            j = (i + 1) % len(r)
            self.faces.append([r[i], r[j], q[j], q[i]])

    def path(self, rows, n, w, c, axis=(1, 0, 0), steps=1, card=False, phase=0.0, flute=0):
        rows = np.array([(*r, r[3]) if len(r) == 4 else r for r in rows], dtype=float)
        prior = V(axis)
        last = None
        count = (len(rows) - 1) * steps
        for i in range(count + 1):
            t = i / count
            p = spline(rows, t)
            center = V(p[:3])
            tangent = V((spline(rows, min(1, t + 0.001)) - spline(rows, max(0, t - 0.001)))[:3]).normalized()
            v = tangent.cross(prior).normalized()
            u = v.cross(tangent).normalized()
            prior = u
            weight = w(t, center) if callable(w) else w
            ring = []
            for j in range(n):
                a = tau * j / n + phase
                multip = 1 + flute * cos(4 * a + t * 4)
                px, py = cos(a) * multip, sin(a) * multip
                if card:
                    px = 2 * j / (n - 1) - 1
                    py = 0.32 * (1 - px * px)
                pos = center + u * (p[3] * px) + v * (p[4] * py)
                col = c(t, a, pos) if callable(c) else c
                ring.append(self.point(pos, col, weight, (j / (n - 1), t)))
            if last:
                self.link(last, ring, not card)
            elif not card:
                self.faces.append(ring[::-1])
            last = ring
        if not card:
            self.faces.append(last)

    def create(self, rig, material, bind):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata(self.verts, [], self.faces)
        data.update()
        attr = data.color_attributes.new(name="Pigment", domain="POINT", type="FLOAT_COLOR")
        attr.data.foreach_set("color", np.array(self.rgb, "f").ravel())
        data.color_attributes.active_color = attr
        data.polygons.foreach_set("use_smooth", [True] * len(data.polygons))
        st = np.array(self.st, "f")
        loops = np.empty(len(data.loops), np.int32)
        data.loops.foreach_get("vertex_index", loops)
        data.uv_layers.new(name="Fiber").data.foreach_set("uv", st[loops].ravel())
        mat = material(self.name, (1, 1, 1))
        tree = mat.node_tree
        shader = tree.nodes.get("Principled BSDF")
        shader.inputs["Roughness"].default_value = self.rough
        col = tree.nodes.new("ShaderNodeVertexColor")
        col.layer_name = "Pigment"
        tree.links.new(col.outputs["Color"], shader.inputs["Base Color"])
        data.materials.append(mat)
        obj = bpy.data.objects.new(self.name, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        groups = {b.name: obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
        for i, weights in enumerate(self.skin):
            for name, influence in weights.items():
                groups[name].add([i], influence, "REPLACE")
        bind(obj)
        print(self.name, len(data.loop_triangles))
        return obj


def eye(form, s):
    origin = V((66 * s, 2244, 340))
    n = 32
    last = None
    for k, (r, tint) in enumerate(
        [
            (0.1, "0c0813"),
            (4.6, "190e10"),
            (5.3, "ffa11d"),
            (8.5, "ffc639"),
            (11.1, "e88618"),
            (12.6, "6d3416"),
            (13, "281627"),
            (14.7, "110f1c"),
            (15.6, "cbc5a2"),
            (22, "968882"),
            (32, "564458"),
            (39, "372741"),
            (54, "372741"),
            (78, "221729"),
            (108, "221729"),
            (138, "221729"),
            (172, "221729"),
        ]
    ):
        theta = np.arcsin(r / 39) if k <= 11 else r * pi / 180
        ring = []
        for j in range(n):
            a = -j * tau / n
            d = V((cos(a) * sin(theta), sin(a) * sin(theta), cos(theta)))
            d.x -= s * 0.064 * d.z
            d.y -= 0.011 * d.z
            p = origin + d.normalized() * 38.85
            p.z -= 23 * unit((abs(p.y - 2244 - 0.22 * (p.x * s - 66)) - 10) / 13) + 13 * unit(
                (abs(p.x * s - 66) - 22) / 13
            )
            c = color(tint)
            if 2 <= k <= 5:
                c *= 0.93 - 0.23 * sin(a) + 0.11 * cos(15 * a + 0.7 * k)
            ring.append(form.point(p, c, "head"))
        if last:
            form.link(last, ring)
        else:
            form.faces.append(ring[::-1])
        last = ring
    form.faces.append(last)


def additions(spec, revision=3):
    gaze = Form("Reef_Gaze", 0.22)
    horn = Form("Reef_Ivory", 0.41)
    detail = Form("Reef_Features", 0.66)
    nails = Form("Reef_Nails", 0.42)
    claws = Form("Reef_Claws", 0.45)
    bones = {b["name"]: b for b in spec["bones"]}
    for s, side in [(1, "_l"), (-1, "_r")]:
        eye(gaze, s)

        def mirror(rows):
            return [(s * x, *r) for x, *r in rows]

        def horn_tint(t, a, p):
            c = mix(color("563435"), color("d09757"), t * 4.8)
            c = mix(c, color("fff4c7"), (t - 0.16) * 1.65)
            if revision >= 2:
                c = mix(color("612e36"), color("c78861"), (t - 0.065) * 4.9)
                c = mix(c, color("fff0ce"), (t - 0.19) * 2.1)
                scar = t + 0.004 * sin(7 * a) - 0.023 * cos(a)
                c *= 1 - 0.17 * np.exp(-((scar - 0.282) / 0.014) ** 2)
                c *= 1 - 0.105 * np.exp(-((scar - 0.315) / 0.011) ** 2)
            return c * (0.96 + 0.04 * cos(a * 9 + t * 3) + 0.04 * sin(t * 65) + 0.025 * cos(a * 3))

        tusk = [
            (79, 2156, 367, 21, 19),
            (86, 2150, 392, 28, 26),
            (96, 2145, 419, 29, 28),
            (112, 2147, 441, 27, 26),
            (132, 2164, 458, 23, 23),
            (147, 2187, 465, 19, 18),
            (159, 2217, 467, 15, 14),
            (168, 2247, 462, 11, 10),
            (175, 2276, 450, 6, 6),
            (177, 2302, 431, 1, 1),
        ]
        if s < 0:
            tusk = tusk[:-2] + [(173, 2265, 456, 7.5, 7), (174, 2269, 454, 6, 5)]
        if revision >= 2:
            tusk = [
                (76, 2152, 367, 22, 20),
                (86, 2148, 389, 28, 25),
                (98, 2138, 413, 32, 30),
                (124, 2134, 438, 34, 33),
                (161, 2144, 460, 34, 31),
                (200, 2168, 479, 32, 29),
                (234, 2200, 489, 29, 26),
                (259, 2242, 488, 24, 21),
                (276, 2287, 478, 17, 15),
                (286, 2335, 463, 10, 9),
                (287, 2387, 439, 1.8, 1.4),
            ]
            if s < 0:
                tusk = tusk[:-3] + [(273, 2283, 475, 19, 16), (278, 2311, 463, 13, 11), (275, 2321, 461, 11, 9)]
        horn.path(mirror(tusk), 20, "head", horn_tint, axis=(1, 0, 0), steps=4, flute=0.018)
        if revision >= 2 and s < 0:
            for tip in horn.verts[-20:]:
                tip.z += 0.005 * sin((tip.x + 0.275) * 475) + 0.43 * (tip.y + 0.461)
        for j in range(4):
            x = 8 + 15 * j
            z = 416 - x * x * 0.0049
            y = 2133 + 0.027 * x * s + j * 0.35
            crown = 17 if revision >= 4 and s < 0 and j in (1, 2, 3) else 12
            chip = 1.8 if revision >= 4 and s < 0 and j == 1 else 0
            horn.path(
                mirror(
                    [
                        (x, y + crown, z - 2, 7.8, 7),
                        (x, y + 6, z, 7.3, 6),
                        (x, y + 1 + chip, z, 6.5, 5),
                        (x + chip, y + chip - (6 if j == 3 else 0), z - 1, 4 if j < 3 else 1, 3),
                    ]
                ),
                10,
                "head",
                lambda t, a, p: mix(color("b78858"), color("ffefcd"), t),
                steps=2,
            )
            horn.path(
                mirror([(x, y - 12, z - 5, 7, 5), (x, y - 5, z - 4, 6.8, 6), (x, y - 1, z - 5, 5.5, 5)]),
                10,
                "jaw",
                color("ccb28c"),
            )
        detail.path(
            mirror([(20, 2185, 429, 1), (26, 2185, 430, 4, 6), (32, 2186, 427, 4.8, 6), (40, 2189, 420, 2)]),
            10,
            "head",
            color("271b2c"),
            axis=(0, 1, 0),
            steps=3,
        )
        brow = [
            (16, 2276, 391, 2, 2),
            (28, 2275, 397, 9, 6),
            (51, 2281, 396, 12, 7),
            (76, 2291, 382, 11, 6),
            (102, 2296, 358, 9, 5),
            (127, 2298, 321, 5, 3),
            (146, 2307, 300, 0.5, 0.5),
        ]
        if revision >= 2 and s > 0:
            brow = [(a, b + 7 * sin(pi * j / 7), c - 1.0, u, v) for j, (a,b,c,u,v) in enumerate(brow)]

        def brow_ink(t, a, p):
            return mix(color("24152a"), color("632838"), 0.6 * t + 0.14 * cos(4 * a))

        detail.path(mirror(brow), 10, "head", brow_ink, axis=(0, 1, 0), steps=3)
        for j in range(5):
            detail.path(
                mirror(
                    [
                        (25, 2269 + j * 3, 399, 1),
                        (49, 2273 + j * 4, 401, 2.2),
                        (88, 2286 + j * 3, 378, 2.2),
                        (121, 2296 + j * 3, 343, 1.4),
                        (143 + j * 2, 2305 + j * 3, 306, 0.28),
                    ]
                ),
                5,
                "head",
                color("482031" if j < 3 else "783342"),
                axis=(0, 1, 0),
                steps=2,
            )
        for digit in ("index", "middle", "ring", "thumb"):
            joint = digit + "_03" + side
            prev = digit + "_02" + side
            a, b = [V(bones[joint][k]) * 1000 for k in ("head", "tail")]
            tangent = (b - a).normalized()
            outward = V((s if digit != "thumb" else -s, 0, 0.34 if digit == "thumb" else 0))
            radial = (outward - tangent * tangent.dot(outward)).normalized()

            def plate(t, d, r, h):
                return (*(a.lerp(b, t) + d * radial), r, h)

            def keratin(t, a, p):
                return mix(color("224150"), color("acb693"), t * t) * (0.91 + 0.09 * cos(a * 6))

            nails.path(
                [
                    plate(0.2, 23, 12, 3),
                    plate(0.38, 24, 17, 5),
                    plate(0.67, 23, 16, 5),
                    plate(0.93, 18, 12, 4),
                    plate(1.16, 8, 3, 1),
                ],
                10,
                lambda t, p: blend(prev, joint, 0.81 + 0.19 * unit(t * 1.8)),
                keratin,
                axis=tangent.cross(radial),
                steps=2,
            )
        for i in (1, 2, 3):
            joint = f"toe_0{i}" + side
            a, b = [V(bones[joint][k]) * 1000 for k in ("head", "tail")]
            r = [0, 45, 41, 37][i]
            rows = [
                (*[p.x, 46 + r * offset, p.z], w * r, h)
                for t, offset, w, h in [
                    (0.65, 0.82, 0.38, 4),
                    (0.74, 0.87, 0.6, 6),
                    (0.9, 0.8, 0.62, 7),
                    (1.024, 0.56, 0.47, 7),
                    (1.124, 0.13, 0.31, 5),
                    (1.165, -0.21, 0.035, 1),
                ]
                for p in [a.lerp(b, t)]
            ]
            claws.path(rows, 12, joint, keratin, steps=2)
    return [gaze, horn, detail, nails, claws]
