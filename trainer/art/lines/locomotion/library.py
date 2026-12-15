import hashlib
import json
import struct
from pathlib import Path

import numpy as np
from stance import pin
from mathutils import Matrix, Quaternion as Q, Vector as V


here = Path(__file__).resolve().parent
art = here.parents[1]
proof = art.parent / "gauntlet/rounds/r5/locomotion"
width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}
fps = 60


def rotation(values):
    x, y, z, w = values
    return Q((w, x, y, z)).normalized()


def xyzw(value):
    q = value.normalized()
    return [q.x, q.y, q.z, q.w]


class Library:
    def __init__(self, path):
        data = path.read_bytes()
        magic, version, length, count = struct.unpack_from("<4sIII", data, 0)
        assert (magic, version, length) == (b"glTF", 2, len(data))
        self.doc = json.loads(data[20:20+count])
        self.data = memoryview(data)[28+count:]
        self.nodes = self.doc["nodes"]
        self.ids = {node.get("name"): i for i, node in enumerate(self.nodes)}

    def floats(self, index):
        acc = self.doc["accessors"][index]
        view = self.doc["bufferViews"][acc["bufferView"]]
        assert acc["componentType"] == 5126 and "byteStride" not in view
        return np.ndarray((acc["count"], width[acc["type"]]), "<f4", self.data,
                          view.get("byteOffset", 0) + acc.get("byteOffset", 0))

    def guard(self):
        animation = next(x for x in self.doc["animations"] if x["name"] == "idle_combat")
        keys = {}
        for channel in animation["channels"]:
            sampler = animation["samplers"][channel["sampler"]]
            node = self.nodes[channel["target"]["node"]]["name"]
            index = 1 if sampler["interpolation"] == "CUBICSPLINE" else 0
            keys.setdefault(node, {})[channel["target"]["path"]] = self.floats(sampler["output"])[index].tolist()
        return keys

    def matrices(self, keys):
        world = {}
        def visit(index, parent):
            node = self.nodes[index]
            name = node["name"]
            key = keys.get(name, {})
            q = rotation(key.get("rotation", node.get("rotation", (0, 0, 0, 1))))
            p = V(key.get("translation", node.get("translation", (0, 0, 0))))
            world[name] = parent @ Matrix.LocRotScale(p, q, None)
            for child in node.get("children", []):
                visit(child, world[name])
        visit(self.ids["root"], Matrix.Identity(4))
        return world


class Rig:
    def __init__(self, preview, stage=None):
        folder = stage or art / ("out" if preview else "next")
        self.output = proof / "preview" if preview else folder
        self.source = Library(folder / "warrior_rig.glb")
        self.spec = json.loads((folder / "skeleton.json").read_text())
        self.hash = hashlib.sha256((folder / "skeleton.json").read_bytes()).hexdigest()
        self.parent = {b["name"]: b["parent"] for b in self.spec["bones"]}
        self.names = [node["name"] for node in self.source.nodes[:74]]
        assert len(self.names) == 74 and set(self.names) == set(self.parent)
        self.origin = {k: m.translation for k, m in self.source.matrices({}).items()}
        self.base = {k: m.to_quaternion() for k, m in self.source.matrices({}).items()}
        clipset = folder / "warrior_clips.glb"
        if clipset.is_file():
            self.guard = Library(clipset).guard()
            self.reference = "warrior_clips.glb#idle_combat@0"
        else:
            assert not preview
            self.guard = json.loads((art / "lines/clips/guard.json").read_text())["gltfLocal"]
            self.reference = "lines/clips/guard.json#gltfLocal"
        self.rest = self.source.matrices(self.guard)
        self.point = {k: m.translation for k, m in self.rest.items()}
        self.deform = {k: (m.to_quaternion() @ self.base[k].inverted()).normalized() for k, m in self.rest.items()}
        self.local = {k: rotation(self.guard[k]["rotation"]) for k in self.names}
        self.relative = {k: self.deform[self.parent[k]].inverted() @ self.deform[k] for k in self.names if self.parent[k]}
        self.leg = sum(self.spec["proportions"][k+"Length"] for k in ["thigh", "shin"])
        self.arm = sum(self.spec["proportions"][k+"Length"] for k in ["upper_arm", "forearm"])


class Writer:
    def __init__(self, rig):
        self.rig = rig
        source = rig.source
        self.data = bytearray()
        skin = source.doc["skins"][0].copy()
        self.doc = dict(asset=dict(version="2.0", generator="Trainer • Locomotion • Blender"),
                        scene=0, scenes=[dict(nodes=[source.ids["root"]])],
                        nodes=source.nodes[:74], skins=[skin], animations=[], accessors=[], bufferViews=[])
        skin["skeleton"] = source.ids["root"]
        skin["inverseBindMatrices"] = self.floats(source.floats(skin["inverseBindMatrices"]), "MAT4")

    def floats(self, values, kind):
        data = np.asarray(values, dtype="<f4").reshape(-1, width[kind])
        assert np.isfinite(data).all()
        acc = dict(bufferView=len(self.doc["bufferViews"]), componentType=5126, count=len(data), type=kind)
        if kind == "SCALAR":
            acc.update(min=[float(data.min())], max=[float(data.max())])
        self.doc["accessors"].append(acc)
        self.doc["bufferViews"].append(dict(buffer=0, byteOffset=len(self.data), byteLength=data.nbytes))
        self.data.extend(data.tobytes())
        return len(self.doc["accessors"])-1

    def add(self, meta, poses, timing=None):
        rate = meta["fps"]
        assert len(poses) == 1+round(rate*meta["length"])
        times,playback = timing if timing else (np.arange(len(poses))/rate,meta)
        times = np.asarray(times,dtype="<f4")
        assert len(times)==len(poses) and np.all(np.diff(times)>0)
        gain = 1/(np.diff(times)*rate) if timing else None
        clock = self.floats(times, "SCALAR")
        clip = dict(name=meta["role"], extras=playback, channels=[], samplers=[])

        curves = {}
        pending = []

        def channel(name, path, data):
            interpolation = "LINEAR"
            if name.startswith(("hips","thigh", "shin", "foot", "toes")):
                interpolation = "CUBICSPLINE"
                extended = np.vstack((data[-3:-1], data, data[1:3])) if meta["loop"] else np.pad(data, ((2,2),(0,0)), mode="edge")
                tangent = rate*(extended[:-4] - 8*extended[1:-3] + 8*extended[3:-1] - extended[4:])/12
                if not meta["loop"]:
                    tangent[[0,-1]] = 0
                data = np.stack((tangent, data, tangent), axis=1)
                curves["translation" if path=="translation" else name] = data
            pending.append((name,path,data,interpolation))

        def emit(name,path,data,interpolation):
            target = dict(node=self.rig.source.ids[name], path=path)
            clip["channels"].append(dict(sampler=len(clip["samplers"]), target=target))
            if gain is not None and interpolation=="CUBICSPLINE":
                data = np.asarray(data,dtype="<f4")
                data[:-1,2] *= gain[:,None]
                data[1:,0] *= gain[:,None]
            output = self.floats(data, "VEC4" if path == "rotation" else "VEC3")
            clip["samplers"].append(dict(input=clock, output=output, interpolation=interpolation))

        channel("hips", "translation", np.asarray([p for p, q in poses]))
        for bone in self.rig.names:
            values = np.array([xyzw(q[bone]) for p, q in poses])
            for i in range(1, len(values)):
                if np.dot(values[i-1], values[i]) < 0:
                    values[i] *= -1
            if meta["loop"]:
                assert np.linalg.norm(values[-1] - values[0]) < .000005, (meta["role"],bone)
            channel(bone,"rotation",values)
        pin(self.rig,meta,curves)
        for row in pending:
            emit(*row)
        self.doc["animations"].append(clip)

    def finish(self):
        folder = self.rig.output
        filename = "warrior_locomotion.glb"
        self.doc["buffers"] = [{"byteLength": len(self.data)}]
        header = json.dumps(self.doc, separators=(",",":")).encode("utf8")
        header += b" " * (-len(header)%4)
        raw = struct.pack("<4sIII4s", b"glTF", 2, 28+len(header)+len(self.data),len(header),b"JSON")
        raw += header + struct.pack("<I4s", len(self.data), b"BIN\0") + self.data
        clips = {clip["name"]: clip["extras"] for clip in self.doc["animations"]}
        info = dict(path=filename, bytes=len(raw), bones=self.rig.names, fps=fps, rootMotion=[0,0,0],
                    skeletonSha256=self.rig.hash, legLength=self.rig.leg, guard=self.rig.reference,
                    clipsSeconds={k:v["length"] for k,v in clips.items()}, clips=clips)
        (folder / "manifest.d").mkdir(parents=True,exist_ok=True)
        (folder / filename).write_bytes(raw)
        (folder / "manifest.d/locomotion.json").write_text(json.dumps({"assets":{"warriorLocomotion":info}},indent=2)+"\n")
        print(folder, len(clips), "clips", len(raw), "bytes", self.rig.reference)
