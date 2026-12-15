import json
import struct
import sys
from math import radians
from pathlib import Path
import numpy as np
from mathutils import Matrix, Vector as V, Quaternion as Q


here = Path(__file__).resolve().parent
out = here.parents[1] / "next"
proof = here.parents[2] / "gauntlet/rounds/r5/clips"
proof.mkdir(parents=True, exist_ok=True)
def visual(name):
    if "stage" in sys.argv:
        folder = proof.parent / "stage-motion" / str(int(sys.argv[sys.argv.index("stage")+1])) / "assets"
        staged = (proof.parent / "stage-look/2/assets" if name == "target.glb" else folder) / name
        if staged.is_file():
            return staged
    if name == "target.glb":
        staged = proof.parent / "target/assets" / name
        if staged.is_file():
            return staged
    path = out / name
    return path if path.is_file() else out.parent / "out" / name

spec = json.loads((out / "skeleton.json").read_text())
sizes = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
types = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}


class Glb:
    def __init__(self, path):
        raw = path.read_bytes()
        assert struct.unpack_from("<4sII", raw) == (b"glTF", 2, len(raw))
        n = struct.unpack_from("<I", raw, 12)[0]
        self.doc = json.loads(raw[20 : 20 + n])
        self.bin = memoryview(raw)[28 + n :]
        self.nodes = self.doc["nodes"]
        self.ids = {n.get("name"): i for i, n in enumerate(self.nodes)}
        self.parents = {j: i for i, n in enumerate(self.nodes) for j in n.get("children", [])}

    def read(self, i):
        a = self.doc["accessors"][i]
        view = self.doc["bufferViews"][a["bufferView"]]
        dtype = np.dtype(types[a["componentType"]])
        width = sizes[a["type"]]
        array = np.ndarray(
            (a["count"], width),
            dtype,
            self.bin,
            view.get("byteOffset", 0) + a.get("byteOffset", 0),
            strides=(view.get("byteStride", width * dtype.itemsize), dtype.itemsize),
        )
        if a.get("normalized"):
            return array.astype("f") / np.iinfo(dtype).max
        return array

    def world(self, tracks=None):
        result = {}

        def visit(i):
            if i is None:
                return Matrix.Identity(4)
            if i in result:
                return result[i]
            n = self.nodes[i]
            name = n.get("name")
            if "matrix" in n:
                mat = Matrix(np.array(n["matrix"]).reshape(4, 4).T)
            else:
                row = tracks.get(name, {}) if tracks else {}
                x, y, z, w = row.get("rotation", n.get("rotation", (0, 0, 0, 1)))
                mat = Matrix.LocRotScale(
                    V(row.get("translation", n.get("translation", (0, 0, 0)))),
                    Q((w, x, y, z)),
                    V(n.get("scale", (1, 1, 1))),
                )
            result[i] = visit(self.parents.get(i)) @ mat
            return result[i]

        return {k: visit(i) for k, i in self.ids.items()}

    def clips(self):
        for clip in self.doc["animations"]:
            tracks = {}
            times = None
            for chan in clip["channels"]:
                samp = clip["samplers"][chan["sampler"]]
                path = chan["target"]["path"]
                target = self.nodes[chan["target"]["node"]]["name"]
                output = self.read(samp["output"])
                if samp["interpolation"] == "CUBICSPLINE":
                    assert np.isfinite(output).all()
                    output = output[1::3]
                tracks.setdefault(target, {})[path] = output
                clock = self.read(samp["input"])[:, 0]
                assert times is None or np.array_equal(times, clock)
                times = clock
            yield clip, times, tracks


def write(source, actor, takes, path):
    buf = bytearray()
    doc = dict(
        asset=dict(version="2.0", generator="Trainer | clips | Blender"),
        scene=0,
        scenes=[dict(nodes=[source.ids["root"]])],
        nodes=source.nodes[:74],
        skins=[skin.copy() for skin in source.doc["skins"]],
        animations=[],
        accessors=[],
        bufferViews=[],
    )

    def array(data, kind):
        values = np.array(data, dtype="<f4").reshape(-1, sizes[kind])
        meta = dict(bufferView=len(doc["bufferViews"]), type=kind, componentType=5126, count=len(values))
        if kind == "SCALAR":
            meta.update(min=[float(values.min())], max=[float(values.max())])
        doc["accessors"].append(meta)
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(buf), byteLength=values.nbytes))
        buf.extend(values.tobytes())
        return len(doc["accessors"]) - 1

    skin = doc["skins"][0]
    skin["inverseBindMatrices"] = array(source.read(skin["inverseBindMatrices"]), "MAT4")
    skin["skeleton"] = source.ids["root"]
    from plant import pin_feet
    offsets = {n['name']:np.array(n.get('translation',(0,0,0))) for n in doc['nodes']}
    for name, take in takes.items():
        curves={}
        pending=[]
        poses = [actor.frame(take, f) for f in range(take.end + 1)]
        meta = take.meta()
        clip = dict(name=name, extras=meta, channels=[], samplers=[])
        times = array(np.arange(take.end + 1) / 30, "SCALAR")
        epsilon = 0.005
        before = [actor.frame(take, max(0, f - epsilon)) for f in range(take.end + 1)]
        after = [actor.frame(take, min(take.end, f + epsilon)) for f in range(take.end + 1)]

        def animate(bone, channel, data, kind):
            mode = "LINEAR"
            if bone.startswith(("hips", "thigh", "shin", "foot", "toes")):
                mode = "CUBICSPLINE"

                def sample(pose, center):
                    pos, rotation = pose
                    if channel == "translation":
                        return np.array(pos)
                    q = rotation[bone]
                    value = np.array([q.x, q.y, q.z, q.w])
                    return -value if np.dot(value, center) < 0 else value

                values = []
                for i, value in enumerate(data):
                    slope = (sample(after[i], value) - sample(before[i], value)) * (15 / epsilon)
                    if i == 0 or i == take.end:
                        slope.fill(0)
                    values.extend((slope, value, slope))
                data = values
            if mode=='CUBICSPLINE':
                data=np.array(data)
                curves['translation' if channel=='translation' else bone]=data
            pending.append((bone,channel,data,kind,mode))

        animate("hips", "translation", [p for p, _ in poses], "VEC3")
        for bone in actor.bind:
            sequence = []
            for _, tracks in poses:
                q = tracks[bone]
                if sequence and sequence[-1].dot(q) < 0:
                    q.negate()
                sequence.append(q)
            if bone.startswith(("upper_arm", "forearm", "hand")):
                active = bone[-1] in take.hands
                for strength in [0.355] if active else [0.45, 0.35]:
                    sequence = (
                        [sequence[0]]
                        + [
                            q if (take.name=='potion' and bone.endswith('_r') and 7<=i<=14) else q.slerp(
                                sequence[i - 1].slerp(sequence[i + 1], 0.5),
                                strength if not active or i != take.beat else 0.10,
                            )
                            for i, q in enumerate(sequence[1:-1], 1)
                        ]
                        + [sequence[-1]]
                    )
                if active:
                    for step in (-1, 1):
                        for i in range(take.beat + step, take.end if step > 0 else 0, step):
                            previous = sequence[i-step]
                            arc = previous.rotation_difference(sequence[i]).angle
                            if arc > radians(51):
                                sequence[i] = previous.slerp(sequence[i], radians(51)/arc)
            sequence = [q.normalized() for q in sequence]
            animate(bone, "rotation", [(q.x, q.y, q.z, q.w) for q in sequence], "VEC4")
        if take.arc or name in ('potion','dynamite'):
            pin_feet(curves,offsets,take.plants)
        for bone,channel,data,kind,mode in pending:
            clip['channels'].append(dict(sampler=len(clip['samplers']),target=dict(node=source.ids[bone],path=channel)))
            clip['samplers'].append(dict(input=times,output=array(data,kind),interpolation=mode))
        doc["animations"].append(clip)
    doc["buffers"] = [dict(byteLength=len(buf))]
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(head) + len(buf), len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(buf), b"BIN\0")
        + buf
    )
    info = dict(
        path="warrior_clips.glb",
        bytes=path.stat().st_size,
        fps=30,
        rootMotion=[0, 0, 0],
        bones=list(actor.bind),
        clipsSeconds={k: v.end / 30 for k, v in takes.items()},
        clips={k: v.meta() for k, v in takes.items()},
    )
    return {"assets": {"warriorClips": info}}
