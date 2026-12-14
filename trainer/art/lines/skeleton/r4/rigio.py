import json
import struct
from math import cos, radians, sin
from pathlib import Path

import numpy as np

from frame import bones, read


class Binary:
    def __init__(self, path):
        buf = Path(path).read_bytes()
        magic, ver, size, offset, kind = struct.unpack_from("<4sIII4s", buf)
        assert magic == b"glTF" and ver == 2 and size == len(buf) and kind == b"JSON"
        self.g = json.loads(buf[20 : 20 + offset])
        length, kind = struct.unpack_from("<I4s", buf, 20 + offset)
        self.data = bytearray(buf[28 + offset :])
        assert kind == b"BIN\0" and len(self.data) == length
        self.nodes = self.g["nodes"]
        self.index = {n["name"]: i for i, n in enumerate(self.nodes) if "name" in n}
        self.parents = {j: i for i, n in enumerate(self.nodes) for j in n.get("children", [])}

    def array(self, idx):
        a = self.g["accessors"][idx]
        v = self.g["bufferViews"][a["bufferView"]]
        base = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        dt = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "<u1"}[a["componentType"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        assert "byteStride" not in v
        return np.frombuffer(self.data, dt, a["count"] * width, base).reshape(-1, width)

    def save(self, path):
        data = json.dumps(self.g, separators=(",", ":"), allow_nan=False).encode()
        data += b" " * (-len(data) % 4)
        size = 28 + len(data) + len(self.data)
        Path(path).write_bytes(
            struct.pack("<4sIII4s", b"glTF", 2, size, len(data), b"JSON")
            + data
            + struct.pack("<I4s", len(self.data), b"BIN\0")
            + self.data
        )

    def bind(self):
        (skin,) = self.g["skins"]
        return self.array(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)

    def jointnames(self):
        return [self.nodes[i]["name"] for i in self.g["skins"][0]["joints"]]

    def fk(self, keys=None):
        keys = keys or {}
        result = {}

        def world(i):
            if i in result:
                return result[i]
            n = self.nodes[i]
            assert "matrix" not in n
            k = keys.get(n.get("name"), {})
            m = np.eye(4)
            m[:3, :3] = rotation(k.get("rotation", n.get("rotation", [0, 0, 0, 1]))) * n.get("scale", [1, 1, 1])
            m[:3, 3] = k.get("translation", n.get("translation", [0, 0, 0]))
            result[i] = world(self.parents[i]) @ m if i in self.parents else m
            return result[i]

        return {n: world(i) for n, i in self.index.items()}

    def keys(self, clip, frame):
        (a,) = [a for a in self.g["animations"] if a["name"] == clip]
        table = {}
        for ch in a["channels"]:
            t = ch["target"]
            s = a["samplers"][ch["sampler"]]
            times = self.array(s["input"]).ravel()
            (i,) = np.flatnonzero(abs(times - frame / 30) < 0.00001)
            j = 3 * i + 1 if s.get("interpolation") == "CUBICSPLINE" else i
            table.setdefault(self.nodes[t["node"]]["name"], {})[t["path"]] = self.array(s["output"])[j].astype(
                float
            )
        assert len(table) == 74 and "translation" in table["hips"]
        return table


def rotation(q):
    x, y, z, w = map(float, q)
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


def turn(axis, deg):
    c, s = cos(radians(deg)), sin(radians(deg))
    r = np.eye(3)
    a, b = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    r[a, a] = r[b, b] = c
    r[a, b] = -s
    r[b, a] = s
    return r


def unit(v):
    return v / np.linalg.norm(v)


def align(a, b):
    x, y, z = np.cross(unit(a), unit(b))
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + k + k @ k / (1 + unit(a) @ unit(b))


def lock_rest(path, src, spec):
    rig = Binary(path)
    old = Binary(src / "warrior_rig.glb")
    o = bones(read(src / "skeleton.json"))
    assert rig.index == old.index and rig.parents == old.parents and rig.jointnames() == old.jointnames()
    oldworld = old.fk()
    b = bones(spec)
    for n, j in b.items():
        i = old.index[n]
        parent = j["parent"]
        node = rig.nodes[i]
        base = old.nodes[i]
        for key in ["rotation", "scale", "translation"]:
            if key in base:
                node[key] = base[key]
            else:
                node.pop(key, None)
        if parent:
            delta = np.array(j["head"]) - b[parent]["head"] - (np.array(o[n]["head"]) - o[parent]["head"])
            if max(abs(delta)) > 1e-10:
                local = np.linalg.solve(oldworld[parent][:3, :3], delta)
                node["translation"] = (np.array(base.get("translation", [0, 0, 0])) + local).tolist()
    bind = rig.fk()
    rig.bind()[:] = np.linalg.inv(np.stack([bind[n] for n in rig.jointnames()]))
    rig.save(path)


class Rig(Binary):
    def __init__(self, folder):
        self.spec = read(folder / "skeleton.json")
        self.b = bones(self.spec)
        self.h = self.spec["height"]
        super().__init__(folder / "warrior_rig.glb")
        self.rest = self.fk()
        self.order = self.jointnames()
        p = self.g["meshes"][0]["primitives"][0]
        a = {k: self.array(v) for k, v in p["attributes"].items()}
        self.xyz = a["POSITION"].astype(float)
        self.normals = a["NORMAL"].astype(float)
        self.weights = a["WEIGHTS_0"].astype(float)
        self.ids = a["JOINTS_0"]
        self.colors = a["COLOR_0"].astype(float)
        self.faces = self.array(p["indices"]).reshape(-1, 3)
        self.inv = self.bind().astype(float)
        self.labels = np.array(self.order)[self.ids[np.arange(len(self.ids)), np.argmax(self.weights, axis=1)]]

    def deform(self, world, select=slice(None)):
        transform = np.stack([world[n] for n in self.order]) @ self.inv
        xyz = self.xyz[select]
        points = np.c_[xyz, np.ones(len(xyz))]
        result = np.zeros_like(xyz)
        for slot in range(4):
            m = transform[self.ids[select, slot], :3, :]
            result += self.weights[select, slot, None] * np.einsum("ijk,ik->ij", m, points)
        return result

    def socket(self, pose, name):
        s = self.spec["sockets"][name]
        n = s["bone"]
        m = np.eye(4)
        m[:3, 0] = np.cross(s["up"], s["forward"])
        m[:3, 1] = s["up"]
        m[:3, 2] = s["forward"]
        m[:3, 3] = s["position"]
        return pose[n] @ np.linalg.inv(self.rest[n]) @ m

    def pos(self, name):
        return self.rest[name][:3, 3]

    def mask(self, *start):
        w = np.array([s.startswith(start) for s in self.order])
        return (w[self.ids] * self.weights).sum(1) > 0.5
