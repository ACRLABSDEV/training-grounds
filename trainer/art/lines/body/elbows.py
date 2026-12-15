import numpy as np
from subprocess import check_output
from .polish import smooth, unit
from .atlas import rasterize


def basis(bones, suffix):
    upper, lower = (bones[name + suffix] for name in ("upper_arm", "forearm"))
    pivot = np.array(lower["head"])
    u, v = unit(pivot - upper["head"]), unit(lower["tail"] - pivot)
    axis, forward = unit(u + v), unit(v - u)
    side = 1 if suffix == "_l" else -1
    return pivot, axis, forward, side * np.cross(forward, axis), (v @ forward) / (v @ axis)


def surface(doc, view, data, bones):
    coords, fields, faces = [], [], []
    start = 0
    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            if doc["materials"][part["material"]]["name"] != "Lagoon":
                continue
            attr = part["attributes"]
            uv = view(attr["TEXCOORD_0"]).copy()
            uv[:, 1] = 1 - uv[:, 1]
            indices = view(part["indices"]).reshape(-1, 3).astype("i")
            coords.append(uv[indices])
            faces.append(indices + start)
            body = mesh["name"] not in ("Reef_upperArms", "Reef_forearms")
            fields.append(np.column_stack((view(attr["POSITION"]), np.full(len(uv), 2 if body else 1, "f"))))
            start += len(uv)
    layout = rasterize(np.concatenate(coords), np.concatenate(faces), np.concatenate(fields), 4096)[::-1]
    image = next(im for im in doc["images"] if im["name"] == "lagoon_color")
    buf = doc["bufferViews"][image["bufferView"]]
    off, n = buf["byteOffset"], buf["byteLength"]
    pixels = check_output(["magick", "png:-", "-depth", "8", "rgb:-"], input=data[off:off+n])
    skin = np.frombuffer(pixels, "u1").reshape(4096, 4096, 3).copy()
    active = (layout[:, :, 3] > 0) & (layout[:, :, 3] < 1.5)
    empty = layout[:, :, 3] == 0
    for sign, suffix in ((1, "_l"), (-1, "_r")):
        where = np.nonzero(active & (sign * layout[:, :, 0] > 0))
        frame = basis(bones, suffix)
        for i in range(0, len(where[0]), 64000):
            block = tuple(v[i:i+64000] for v in where)
            skin[block] = relief(layout[block][:, :3], frame, skin[block].astype(float))
    del layout
    for _ in range(5):
        new = active.copy()
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            y, x = np.nonzero(np.roll(active, step, axis) & empty & ~new)
            skin[y, x] = skin[y - step * (axis == 0), x - step * (axis == 1)]
            new[y, x] = True
        active = new
    raw = check_output(["magick", "-size", "4096x4096", "-depth", "8", "rgb:-", "-strip",
                        "-define", "png:compression-level=3", "PNG24:-"], input=skin.tobytes())
    aligned = raw + bytes(-len(raw) % 4)
    end = off + n + (-n % 4)
    buf["byteLength"] = len(raw)
    for b in doc["bufferViews"]:
        if b.get("byteOffset", 0) >= end:
            b["byteOffset"] += off + len(aligned) - end
    return data[:off] + aligned + data[end:]


def bump(value, width):
    return np.exp(-(value / width) ** 2)


def flexion(x, z, d):
    twist = .73 + .303 * smooth(-.274, -.038, d) + .097 * smooth(.052, .229, d)
    c, s = np.cos(twist), np.sin(twist)
    return c * x + s * z, c * z - s * x


def stipple(p):
    flecks = np.random.default_rng(415).uniform(-1, 1, 65536)
    cell = np.floor(p)
    a, b, c = smooth(0, 1, p - cell).T
    key = cell.astype(np.int32) @ [1489, 263, 41]
    def layer(k):
        row = flecks[k & 65535] * (1 - a) + flecks[(k + 1489) & 65535] * a
        other = flecks[(k + 263) & 65535] * (1 - a) + flecks[(k + 1752) & 65535] * a
        return row * (1 - b) + other * b
    return layer(key) * (1 - c) + layer(key + 41) * c


def relief(points, frame, paint=None):
    pivot, axis, forward, outward, slope = frame
    p = points - pivot
    d = p @ axis
    radius = p - d[:, None] * axis - (slope * np.hypot(d, .016))[:, None] * forward
    spoke = unit(radius)
    u, v = spoke @ outward, spoke @ forward
    x, z = flexion(u, v, d)
    front = smooth(-.21, .81, z)
    back = smooth(.18, -.73, z)
    outside = smooth(-.14, .77, x)
    inside = smooth(.14, -.77, x)
    h = d + .021 * u - .014 * v
    belly = d + .163 + .047 * x - .013 * z
    head = d + .171 - .042 * x
    biceps = bump(belly, .108) * front * bump(x + .053, .748)
    side = bump(d + .124 - .061 * z, .092) * bump(z + .009, .432) * outside
    brachialis = z - .272 + .98 * d - 3.4 * d ** 2
    furrow = bump(brachialis, .169) * outside * bump(d + .145, .103)
    long_head = bump(head + .012, .119) * bump(x + .49 + 1.26 * d, .524) * back
    short_head = bump(head, .107) * bump(x - .335 + 1.31 * d, .513) * back
    fork = x - .045 + 1.44 * d + .114 * bump(d + .14, .05)
    cleft = bump(fork, .202) * back * bump(head, .093)
    arch = d + .133 - .098 * np.hypot(x - .064, .172) + .021 * x
    horseshoe = bump(arch, .035) * back
    tendon = bump(x - .026 + .648 * d, .237) * bump(d + .069, .086) * back
    tip = bump(d - .011 - .014 * x, .045) * bump(x, .535) * back
    epicondyle = bump(d + .003 + .016 * x, .044) * bump(z + .144, .491)
    taper = bump(d + .068 + .015 * x - .027 * z, .05) * (.55 + .45 * abs(x))
    fold = d - .049 - .036 * x + .014 * x ** 2
    crease = d + .017 - .042 * x + .019 * x ** 2
    elbow = bump(crease, .038) * smooth(-.43, .74, z)
    radius_line = z - .527 + 2.93 * d
    ridge = bump(d - .078, .135) * bump(radius_line, .411) * outside
    ulna_line = x + 2.47 * d
    ulna = bump(ulna_line - .184, .229) * back * bump(d - .126, .147)
    extensor = bump(ulna_line - .841, .367) * bump(d - .115, .107) * back
    flexor = bump(d - .133 + .061 * z, .109) * inside * bump(z - .021, .712)
    pronator = bump(d - .131 + .083 * x, .098) * bump(x + .061, .497) * front
    if paint is None:
        exposed = smooth(-.322, -.206, h) * (1 - smooth(.143, .232, d))
        girth = .071 + .044 * bump(d + .184 - .014 * z, .114) + .031 * bump(d - .136, .098)
        girth += .027 * biceps + .022 * side - .008 * furrow
        girth += .024 * long_head + .027 * short_head - .010 * cleft - .006 * horseshoe
        girth += .006 * tendon + .037 * tip + .026 * epicondyle - .008 * elbow - .014 * taper
        girth += .025 * ridge + .007 * ulna + .025 * extensor + .026 * flexor + .018 * pronator
        girth -= .008 * bump(d - .067 - .009 * x, .044) * (.41 + .59 * abs(x))
        depth = .78 * exposed * (girth - np.linalg.norm(radius, axis=1))
        point = points + spoke * depth[:, None]
        return point + (.014 * bump(d - .011, .079))[:, None] * (.86 * outward - .51 * forward)
    grain = stipple(p * [88, 55, 83]) + .54 * stipple(p * 178) + .33 * stipple(p * 341)
    def plane(mass):
        return .51 * mass + .35 * smooth(.26, .454, mass + .021 * grain) + .14 * smooth(.63, .796, mass)
    def cutline(t, width):
        return smooth(1.18, .28, abs(t / width + .108 * grain))
    value = .398 + .038 * x - .036 * z
    value += .379 * plane(biceps) + .278 * plane(side) - .245 * furrow
    value += .329 * plane(long_head) + .377 * plane(short_head) - .201 * cleft
    value -= .231 * cutline(fork, .082) * back * bump(head, .079)
    value += .182 * plane(tendon) - .233 * horseshoe
    value += (.114 * cutline(arch + .038, .013) - .179 * cutline(arch, .009)) * back
    value += .346 * plane(tip) + .231 * plane(epicondyle) - .231 * elbow - .103 * taper
    value -= .318 * cutline(crease, .011) * smooth(-.14, .55, z)
    value -= .209 * cutline(fold, .012) * back * bump(x + .065, .511)
    value += .296 * plane(ridge) + .203 * plane(ulna) + .264 * plane(extensor)
    value += .299 * plane(flexor) + .255 * plane(pronator)
    value -= .176 * cutline(ulna_line - .453, .119) * back * bump(d - .129, .098)
    value -= .203 * cutline(radius_line + .442, .134) * outside * bump(d - .094, .116)
    value -= .144 * bump(d + .011, .063)
    value -= .35 * (1 - smooth(-.269, -.184, h)) + .307 * smooth(.144, .239, d)
    value += .022 * grain
    tones = np.array([[16, 35, 51], [25, 54, 80], [24, 84, 114], [35, 128, 152], [74, 171, 175], [119, 198, 185]])
    rgb = np.stack([np.interp(value, [0, .172, .376, .57, .799, 1], c) for c in tones.T], axis=1)
    band = smooth(.187, .76, u) * smooth(-.103, -.197, d)
    stripe = d + .054 * v - .037 * np.sin(2.6 * u + .48)
    ink = cutline(stripe + .241, .018) + .87 * cutline(stripe + .269, .008)
    rgb += (np.array([19, 37, 70]) - rgb) * (ink * band * .89)[:, None]
    preserve = smooth(.086, .137, d) * np.maximum(smooth(79, 43, paint[:, 1]), smooth(107, 163, paint[:, 0]))
    rgb += (paint - rgb) * preserve[:, None]
    return np.rint(np.clip(rgb, 0, 255)).astype("u1")


def elbow(indices, weights, chain, d, z):
    w = np.stack([np.sum((indices == j) * weights, axis=1) for j in chain], axis=1)
    width = .081 + .126 * smooth(-.77, .85, z)
    roll = .43 + .345 * smooth(-.25, -.018, d)
    turn = .205 * smooth(.032, .234, d)
    hinge = smooth(-width, width, d + .009 * np.maximum(-z, 0))
    amount = np.stack([(1 - hinge) * (1 - roll), (1 - hinge) * roll, hinge * (1 - turn), hinge * turn], axis=1)
    transition = (1 - smooth(.165, .313, abs(d)))[:, None]
    external = np.where(np.isin(indices, chain), 0, weights)
    candidates = np.column_stack((np.broadcast_to(chain, amount.shape), indices))
    values = np.column_stack((amount * transition + w * (1 - transition), external * (1 - transition)))
    strongest = np.argsort(-values, axis=1)[:, :4]
    selection = np.take_along_axis(values, strongest, axis=1)
    moving = transition[:, 0] > 0
    indices[moving] = np.take_along_axis(candidates, strongest, axis=1)[moving]
    weights[moving] = (selection / selection.sum(axis=1, keepdims=True))[moving]


def arms(part, view, bones, joints):
    attr = {name: view(a) for name, a in part["attributes"].items()}
    position, normal, tangents = attr["POSITION"], attr["NORMAL"], attr["TANGENT"]
    for s, suffix in [(1, "_l"), (-1, "_r")]:
        frame = basis(bones, suffix)
        pivot, axis, forward, outward, slope = frame
        group = np.flatnonzero(position[:, 0] * s > 0)
        p = position[group].astype(float)
        d = (p - pivot) @ axis
        spoke = unit(p - pivot - d[:, None] * axis - (slope * np.hypot(d, .016))[:, None] * forward)
        _, z = flexion(spoke @ outward, spoke @ forward, d)
        attr["COLOR_0"][group, :3] = 255
        chain = [joints.index(k + suffix) for k in ("upper_arm", "upper_arm_twist", "forearm", "forearm_twist")]
        indices, weights = attr["JOINTS_0"][group], attr["WEIGHTS_0"][group]
        elbow(indices, weights, chain, d, z)
        attr["JOINTS_0"][group], attr["WEIGHTS_0"][group] = indices, weights
        position[group] = relief(p, frame)
        step = .00005
        jacobian = np.stack([(relief(p + h, frame) - relief(p - h, frame)) / (2 * step)
                             for h in np.eye(3) * step], axis=2)
        normal[group] = unit(np.einsum("ikj,ik->ij", np.linalg.inv(jacobian), normal[group]))
        tangents[group, :3] = unit(np.einsum("ijk,ik->ij", jacobian, tangents[group, :3]))
