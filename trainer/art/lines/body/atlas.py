import hashlib
import struct
import zlib
from math import cos, sin, sqrt, radians
from pathlib import Path
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from anatomy import points


def png(path, raw):
    def chunk(k, data):
        return struct.pack(">I", len(data)) + k + data + struct.pack(">I", zlib.crc32(k + data))

    h, w, c = raw.shape
    diff = np.diff(raw, axis=1, prepend=np.zeros((h, 1, c), "B"))
    stream = np.column_stack((np.ones(h, "B"), diff.reshape(h, -1)))
    path.write_bytes(
        bytes.fromhex("89504e470d0a1a0a")
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if c == 4 else 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(stream.tobytes(), 3))
        + chunk(b"IEND", b"")
    )


def visibility(model, others):
    data = model.data
    vs = [v.co[:] for v in data.vertices]
    fs = [p.vertices[:] for p in data.polygons]
    for ob in others:
        if "Strands" in ob.name:
            continue
        offset = len(vs)
        vs.extend([v.co[:] for v in ob.data.vertices])
        fs.extend([tuple(i + offset for i in p.vertices) for p in ob.data.polygons])
    tree = BVHTree.FromPolygons(vs, fs)
    n = 40
    rays = [
        (sqrt((j + 0.5) / n) * cos(j * 2.4), sqrt((j + 0.5) / n) * sin(j * 2.4), sqrt(1 - (j + 0.5) / n))
        for j in range(n)
    ]
    ao = []
    for v in data.vertices:
        normal = v.normal
        u = normal.orthogonal().normalized()
        b = normal.cross(u)
        p = v.co + normal * 0.00125
        shade = 0.0
        for x, y, z in rays:
            d = tree.ray_cast(p, x * u + y * b + z * normal, 0.225)[3]
            if d is not None:
                shade += 1 - d / 0.225
        ao.append(max(0.04, 1 - shade / n))
    return np.array(ao, "f")


def unwrap(model):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = model
    model.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=radians(43.5),
        island_margin=0.00215,
        margin_method="FRACTION",
        area_weight=0,
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")


def rasterize(uv, tri, attrs, size, repair=False):
    grid = np.zeros((size, size, attrs.shape[1]), "f")
    pix = uv.reshape(-1, 3, 2).astype(float) * size - 0.5
    if repair:
        owners = np.full((size, size), -1, np.int32)
        conflicts = set()
    start = np.maximum(0, np.ceil(pix.min(axis=1)).astype(np.int32))
    span = np.maximum(0, np.minimum(size, np.floor(pix.max(axis=1)).astype(np.int32) + 1) - start)
    count = span.prod(axis=1)
    covered = 0
    for i in range(0, len(tri), 1500):
        n = count[i : i + 1500]
        ids = np.repeat(np.arange(i, i + len(n), dtype=np.int32), n)
        q = np.arange(len(ids), dtype=np.int32) - np.repeat(np.cumsum(n, dtype=np.int32) - n, n)
        width = span[ids, 0]
        x, y = start[ids, 0] + q % width, start[ids, 1] + q // width
        ax, ay = pix[ids, 0].T
        bx, by = pix[ids, 1].T
        cx, cy = pix[ids, 2].T
        det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        with np.errstate(invalid="ignore", divide="ignore"):
            b = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
            c = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det
            a = 1 - b - c
        hit = (a >= 0) & (b >= 0) & (c >= 0)
        covered += hit.sum()
        ids = ids[hit]
        v = tri[ids]
        if repair:
            xx, yy = x[hit], y[hit]
            previous = owners[yy, xx]
            conflicts.update(previous[previous >= 0])
            owners[yy, xx] = ids
            conflicts.update(ids[owners[yy, xx] != ids])
        grid[y[hit], x[hit]] = (
            attrs[v[:, 0]] * a[hit, None] + attrs[v[:, 1]] * b[hit, None] + attrs[v[:, 2]] * c[hit, None]
        )
    total = (grid[:, :, 3] > 0).sum()
    print("Atlas pixels", total, "overlaps", covered - total, flush=True)
    if repair and conflicts:
        assert len(conflicts) < 64
        print("Unfold UV triangles", sorted(int(i) for i in conflicts), flush=True)
        for j, i in enumerate(sorted(conflicts)):
            a = pix[i] - pix[i].min(axis=0)
            a *= min(2, 38 / np.max(a))
            uv[3 * i : 3 * i + 3] = (a + [64 * j + 12, 12]) / size
        del grid, owners
        return rasterize(uv, tri, attrs, size)
    assert covered - total == 0 and total > 4000000
    return grid


def geometry(model, parts, work, size):
    mesh = model.data
    xyz = points(mesh, "co").astype("f")
    tri = np.empty((len(mesh.polygons), 3), np.int32)
    mesh.loops.foreach_get("vertex_index", tri.ravel())
    name = work / "layout.npz"
    digest = hashlib.sha256(xyz.tobytes() + tri.tobytes() + Path(__file__).read_bytes()).hexdigest()
    for ob in parts:
        digest += hashlib.sha256(points(ob.data, "co").tobytes()).hexdigest()
    if name.exists() and str(np.load(name)["digest"]) == digest:
        d = np.load(name)
        ao = d["ao"]
        uv = d["uv"]
        mesh.uv_layers.new(name="Reef").data.foreach_set("uv", uv.ravel())
    else:
        unwrap(model)
        uv = np.empty((len(mesh.loops), 2), "f")
        mesh.uv_layers.active.data.foreach_get("uv", uv.ravel())
        uv[:, 1] = (uv[:, 1] * (size - 64) + 64) / size
        rasterize(uv, tri, np.ones((len(xyz), 4), "f"), size, repair=True)
        mesh.uv_layers.active.data.foreach_set("uv", uv.ravel())
        print("UV ready", uv.shape, flush=True)
        ao = visibility(model, parts)
        np.savez(name, digest=digest, ao=ao, uv=uv)
    normal = points(mesh, "normal")
    edges = np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    i, j = edges.T
    diff = xyz[i] - xyz[j]
    sign = np.sum(normal[i] * diff, axis=1) / (np.linalg.norm(diff, axis=1) + 1e-8)
    curv = np.bincount(i, sign) / np.bincount(i)
    attrs = np.column_stack((xyz * 1000, ao, curv)).astype("f")
    print("AO", ao.mean(), "curvature", curv.mean(), flush=True)
    return uv, tri, attrs, digest
