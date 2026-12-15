import numpy as np
from numpy import abs, sin, cos, clip, sqrt
from anatomy import mask, bell
from atlas import png, geometry, rasterize
from pathlib import Path
import hashlib
import bpy


def sat(x):
    return clip(x, 0.0, 1.0)


def brush(d, width, blur):
    return mask((width - abs(d)) / blur)


def paint(field, seed):
    X, y, z, ao, k = field.T
    x = abs(X)
    rng = np.random.default_rng(seed)

    def noise(r):
        a = (0.73 * X + 1.21 * y - 0.53 * z) / r
        b = (0.47 * X - 0.27 * y + 1.15 * z) / r
        c = (-1.52 * X + 0.78 * y + 0.37 * z) / r
        return 0.65 * (
            sin(a + sin(c)) * sin(b + sin(a)) + cos(c + cos(b)) * 0.7 + cos(b * 0.43 - a) * sin(c * 1.49)
        )

    lo = noise(31) + 0.48 * noise(15)
    mid = noise(6.4) + 0.24 * noise(3.2)
    fine = noise(1.53)
    grit = rng.standard_normal(len(x), dtype="f")
    pores = sat((fine + 0.23 * grit - 0.69) * 3)
    rough = 0.616 + 0.042 * lo + 0.036 * mid + 0.032 * grit + 0.052 * pores
    height = 0.07 * fine + 0.037 * grit + 0.09 * mid - 0.17 * pores + 0.13 * lo
    value = (
        1 + 0.06 * lo + 0.038 * mid + 0.035 * fine + 0.018 * grit - 0.067 * pores + 0.21 * clip(k * 5, -0.5, 0.6)
    )
    rgb = np.full((len(x), 3), [52, 137, 150], "f")

    def wash(col, w):
        rgb[:] += (np.asarray(col, dtype="f") - rgb) * sat(w)[:, None]

    def spot(a, b, w, h):
        return bell(a / w) * bell(b / h)

    def dab(a, b, c, w, h, d):
        return spot(a, b, w, h) * bell(c / d)

    front = mask((z - 65) / 69)
    back = mask((-z - 42) / 70)
    torso = mask((363 - x) / 60) * mask((y - 1170) / 90) * mask((2045 - y) / 54)
    wash([121, 195, 169], 0.79 * front * torso * bell(x / 221))
    wash([36, 72, 104], back * (0.38 * bell(x / 43) + 0.27 * mask((y - 1762) / 80)))
    wash([85, 158, 162], 0.56 * mask((1676 - y) / 124) * bell((x - 225) / 214))
    wash([31, 60, 91], 0.48 * mask((x - 600) / 120) + 0.45 * mask((335 - y) / 144))
    wash(
        [99, 78, 104],
        0.6
        * (
            spot(x - 558, y - 1517, 95, 56)
            + spot(x - 223, y - 693, 93, 75) * front
            + spot(x - 808, y - 919, 54, 66)
        ),
    )
    wash([132, 143, 132], 0.75 * mask((x - 615) / 70) * mask((1126 - y) / 112) * mask((787 - x) / 36))
    wash([85, 61, 74], 0.6 * mask((68 - y) / 45) + 0.46 * mask((865 - y) / 115) * mask((x - 636) / 24))
    wash([128, 102, 104], 0.55 * mask((y - 1873) / 172) * mask((2080 - y) / 52) * bell(x / 134))
    wind = 1.7 * mid + 2 * lo + 0.46 * fine
    ridge = y - 1858 - 0.21 * (x - 333) + 0.16 * abs(z - 5) + wind
    cap = mask((x - 229) / 50) * mask((524 - x) / 47)
    bands = (brush(ridge, 22, 4) + brush(ridge + 50, 6, 3) + brush(ridge + 86, 9, 4)) * cap
    line = y - 1388 + 0.91 * (x - 592) + 0.18 * z + wind
    bands += (brush(line, 19, 4) + brush(line + 37, 6, 3)) * mask((x - 440) / 45)
    cl = y - 505 - 0.22 * (x - 301) - 0.3 * z + wind
    bands += brush(cl, 15, 4) + brush(cl + 39, 6, 3)
    bands *= mask((2023 - y) / 25) * mask((x - 95) / 33)
    wash([22, 50, 78], 0.84 * bands)
    edge = brush(ridge - 6, 5.5, 2.5) * cap * mask((y - 1482) / 140) + brush(line - 4, 4, 2.4) * mask(
        (x - 477) / 48
    )
    wash([231, 173, 85], 0.93 * edge)
    height += 0.15 * bands + 0.13 * edge
    wash([131, 211, 195], 0.62 * spot(x - 378, y - 1943, 71, 55) + 0.4 * spot(x - 275, y - 576, 72, 55))
    for i in range(3):
        strike = y - 1952 + x * 0.79 + i * 53 + wind
        pigment = back * brush(strike, 15 - i * 3, 3) * mask((x - 33) / 36) * mask((281 - i * 24 - x) / 41)
        wash([23, 58, 80], 0.63 * pigment)
    ripples = (
        cos(0.29 * x - 0.09 * y + 0.05 * z + mid) + cos(0.21 * y - 0.06 * z + lo) + sin(0.32 * z + 0.07 * y + mid)
    )
    freckles = sat((ripples - 2.18) * 2.1) * sat(0.92 + lo * 0.65)
    patches = (
        spot(x - 375, y - 1883, 213, 142) + spot(x - 620, y - 1334, 111, 134) + spot(x - 248, y - 513, 126, 129)
    )
    wash([209, 215, 146], 0.79 * freckles * patches)
    height += 0.22 * freckles * patches
    face = mask((y - 2036) / 37) * mask((z - 234) / 44)
    crest = mask((y - 2319 + 0.0012 * x * x + wind) / 12) * mask((171 - x) / 17)
    wash([31, 31, 52], mask((y - 2186) / 98) * mask((116 - z) / 43) * 0.82 + 0.85 * crest)
    wash([68, 116, 136], mask((y - 2061) / 39) * mask((2168 - y) / 25) * face)
    wash([125, 177, 157], face * 0.63 * bell(x / 64))
    ear = mask((x - 148) / 27) * mask((y - 2170) / 24)
    basin = y - 2229 - 0.85 * (x - 150)
    wash([128, 75, 86], ear * 0.89 * mask((z - 177 + 0.73 * (x - 158)) / 15) * bell(basin / 36))
    wash([124, 194, 182], ear * 0.88 * mask((x - 204) / 32))
    wash([210, 219, 164], ear * 0.86 * mask((x - 259) / 34))
    wash([35, 71, 91], ear * 0.58 * brush(x - 250 - 0.29 * basin, 7, 3))
    eye = y - 2244 - 0.225 * (x - 66)
    orbit = spot(x - 66, eye, 49, 32) * face
    rim = spot(x - 66, eye, 42, 16) * face
    wash([29, 38, 64], sat(1.22 * orbit + 0.44 * rim))
    wash([17, 25, 43], rim)
    wash([100, 65, 85], 0.74 * spot(x - 67, eye + 16, 34, 10) * face)
    wash([154, 191, 156], 0.76 * spot(x - 74, eye - 38, 67, 12) * face)
    nostril = dab(x - 31, y - 2187 - 0.18 * (x - 30), z - 426, 14, 5.8, 15)
    wash([149, 98, 92], 0.65 * face * (spot(x, y - 2200, 42, 21) + spot(x - 101, y - 2201, 30, 29)))
    wash([28, 18, 32], 1.5 * nostril)
    wash([51, 71, 98], 0.65 * face * brush(x - 50 + 0.38 * (y - 2160), 4, 3) * bell((y - 2171) / 24))
    mouth = y - 2135 + 0.00066 * x * x - 0.02 * X
    lips = mask((75 - x) / 9) * mask((21 - abs(mouth)) / 6) * mask((z - 403 + x * x * 0.004) / 8)
    wash([83, 48, 71], 0.96 * lips)
    wash([164, 92, 94], 0.68 * lips * bell((mouth + 11) / 6))
    wash(
        [37, 13, 31],
        mask((409 - 0.004 * x * x - z) / 6)
        * mask((z - 340) / 13)
        * mask((68 - x) / 8)
        * mask((23 - abs(mouth)) / 6),
    )
    rough -= 0.11 * lips + 0.08 * nostril + 0.05 * orbit
    stripe = x - 98 - 0.38 * (y - 2219) + 0.34 * wind
    mark = mask((2229 + 0.21 * (x - 66) - y) / 3) * mask((y - 2158) / 12) * mask((z - 290) / 23)
    wash([32, 48, 73], mark * brush(stripe, 18, 2))
    wash([227, 183, 116], mark * (brush(stripe - 4, 4, 1.7) + brush(stripe + 10, 1.5, 1.3)))
    scar = (X + 50) - 0.31 * (2198 - y) + 0.6 * mid
    cut = mask((z - 337) / 24) * mask((y - 2193) / 17) * mask((2332 - y) / 18)
    wash([71, 34, 47], cut * 0.61 * brush(scar, 4.5, 1.3))
    wash([212, 148, 126], cut * 0.92 * brush(scar - 0.9, 2.35, 1.15))
    height += cut * (0.95 * brush(scar, 3.1, 1.3) - 0.74 * brush(scar + 2.6, 1.3, 0.7))
    wash([200, 210, 153], face * freckles * spot(x - 97, y - 2211, 57, 57))
    line = y - 2262 - 0.51 * (x - 83)
    height -= face * brush(line, 1.3, 0.94) * spot(x - 114, y - 2272, 15, 17)
    wash([44, 61, 81], face * 0.75 * brush(line, 1.5, 1.1) * spot(x - 115, y - 2271, 16, 17))
    for i in range(3):
        fold = y - 2301 - i * 8 + 0.08 * x + 0.5 * mid
        height -= 0.52 * front * bell(x / 54) * brush(fold, 0.97, 1.1)
        wash([34, 61, 76], 0.48 * front * bell(x / 54) * brush(fold, 1.0, 1.2))
    hem = 1103 + 0.165 * x + 0.00026 * x * x
    band = 1378 + 0.00052 * x * x
    cloth = mask((387 - x) / 13) * mask((y - hem) / 1.4) * mask((band - y) / 1.4)
    seam = np.minimum(y - hem, band - y)
    weave = 0.44 * cos(2.35 * X + 1.7 * z) + 0.45 * sin(2.74 * y + 0.017 * x)
    wash([39, 30, 50], cloth)
    wash([93, 49, 54], cloth * brush(seam - 18, 13, 3))
    wash([201, 133, 70], cloth * (brush(seam - 8, 2, 1.2) + brush(seam - 29, 1.7, 1.2)))
    wash([146, 89, 64], cloth * brush(seam - 18 - 5 * cos(0.18 * x + 0.14 * z), 1.8, 1.2))
    wash([74, 47, 61], cloth * brush(y - 1250 + sin(0.042 * x + 0.02 * z) * 50, 21, 12))
    height += cloth * (0.22 * weave + 0.7 * brush(seam - 9, 5, 2))
    rough += 0.19 * cloth
    rgb *= ((0.46 + 0.54 * ao) * value)[:, None]
    return rgb, rough, height


def bake(work, field, paths):
    size = field.shape[0]
    rgb = np.zeros((size, size, 3), "B")
    orm = np.zeros_like(rgb)
    normal = np.zeros_like(rgb)
    height = np.zeros((size, size), "f")
    ao = field[:, :, 3]
    mask = ao > 0
    for i in range(0, size, 96):
        s = slice(i, i + 96)
        hit = mask[s]
        rgb0, r, h = paint(field[s][hit], 594 + i)
        rgb[s][hit] = clip(rgb0, 0, 255).astype("B")
        orm[s, :, 0] = (ao[s] * 255).astype("B")
        orm[s, :, 1][hit] = (sat(r) * 255).astype("B")
        height[s][hit] = h
    dy, dx = np.gradient(height)
    d = 127.5 / sqrt(dx * dx + dy * dy + 1)
    normal[:, :, 0] = 128 - d * dx
    normal[:, :, 1] = 128 - d * dy
    normal[:, :, 2] = 127.5 + d
    for i in range(9):
        for axis, offset in ((0, -1), (0, 1), (1, -1), (1, 1)):
            dst = np.where(~mask & np.roll(mask, offset, axis))
            src = list(dst)
            src[axis] = (src[axis] - offset) % size
            for pixels in [rgb, orm, normal]:
                pixels[dst] = pixels[tuple(src)]
            mask[dst] = True
    for path, arr in zip(paths, [rgb, normal, orm]):
        png(path, arr[::-1])
    print("Baked", size, "px", flush=True)


def texture(tree, path, raw=False):
    t = tree.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(path), check_existing=True)
    if raw:
        t.image.colorspace_settings.name = "Non-Color"
    return t


def cards(obj, work):
    path = work / "copper_filaments.png"
    y, x = np.mgrid[0:1024, 0:256]
    u = x / 255
    t = 1 - y / 1023
    fiber = u + 0.026 * sin(12 * t + u * 9) + 0.03 * cos(7 * t - u * 4)
    width = sin(fiber * 104) + 0.54 * sin(311 * fiber + sin(t * 9))
    alpha = sat((width - 0.08 + 0.35 * sin(t * 11 + fiber * 13)) * 4) * sat((0.48 - abs(u - 0.5)) * 23)
    alpha *= sat((t - 0.04) * 20) * sat((0.99 - t) * 12)
    c = clip(194 + 34 * width + 17 * sin(fiber * 197), 0, 255)
    png(path, np.stack((c, c, c, alpha * 255), axis=-1).astype("B"))
    mat = obj.data.materials[0]
    mat.use_backface_culling = False
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    card = texture(tree, path)
    tree.links.new(card.outputs["Alpha"], shader.inputs["Alpha"])


def apply_maps(model, parts, work, material):
    paths = [work / ("lagoon_" + label + ".png") for label in ["color", "normal", "orm"]]
    uv, tri, attrs, digest = geometry(model, parts, work, 4096)
    pattern = np.empty((len(attrs), 3), "f")
    model.data.attributes["Reef pattern"].data.foreach_get("vector", pattern.ravel())
    attrs[:, :3] = pattern * 1000
    digest += hashlib.sha256(pattern.tobytes()).hexdigest()
    key = hashlib.sha256(Path(__file__).read_bytes() + digest.encode()).hexdigest()
    stamp = work / "bake_hash"
    if not all(p.exists() for p in paths + [stamp]) or stamp.read_text() != key:
        field = rasterize(uv, tri, attrs, 4096)
        bake(work, field, paths)
        stamp.write_text(key)
    mat = material("Lagoon", (1, 1, 1))
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    link = tree.links.new
    link(texture(tree, paths[0]).outputs[0], shader.inputs["Base Color"])
    n = tree.nodes.new("ShaderNodeNormalMap")
    link(texture(tree, paths[1], True).outputs[0], n.inputs["Color"])
    link(n.outputs[0], shader.inputs["Normal"])
    channels = tree.nodes.new("ShaderNodeSeparateColor")
    link(texture(tree, paths[2], True).outputs[0], channels.inputs[0])
    link(channels.outputs[1], shader.inputs["Roughness"])
    link(channels.outputs[2], shader.inputs["Metallic"])
    group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    out = tree.nodes.new("ShaderNodeGroup")
    out.node_tree = group
    link(channels.outputs[0], out.inputs[0])
    for j in range(len(model.data.materials)):
        model.data.materials[j] = mat
    for part in parts:
        if "Strands" in part.name:
            cards(part, work)
    return mat
