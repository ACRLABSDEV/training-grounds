from pathlib import Path
import hashlib
import json
import struct
import subprocess
import sys

import numpy as np

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))

from bake import cloth, planes, size, width


def load(name):
    path = here / f"cloth_{name}.jpg"
    assert subprocess.check_output(["magick", "identify", "-format", "%wx%h", str(path)]) == b"4096x4096"
    raw = subprocess.check_output(["magick", str(path), "-depth", "8", "rgb:-"])
    rgb = np.frombuffer(raw, dtype=np.uint8).reshape(size, size, 3)
    diff = np.abs(rgb[:, width:].astype("f") - cloth(name)).mean()
    assert diff < 3
    fur = rgb[:, :width]
    metrics = dict(sha256=hashlib.sha256(path.read_bytes()).hexdigest(), bytes=path.stat().st_size,
                   fur_mean=[float(fur[:,:,c].mean()) for c in range(3)], fur_sd=[float(fur[:,:,c].std()) for c in range(3)],
                   weave_reencode_mae=float(diff))
    return rgb[::-1], metrics


def save_swatch(images):
    left = np.s_[1100:2000, 900:1800]
    right = np.s_[1100:2000, 3134:4034]
    def gauze(region, tint):
        gray = images["base"][region][:,:,0].astype("f") / 255
        n = images["normal"][region].astype("f") / 127.5 - 1
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        orm = images["orm"][region].astype("f") / 255
        l = np.array((-.72, -.52, .46), dtype="f")
        l /= np.linalg.norm(l)
        lambert = np.maximum(0, n @ l)
        lum = (.30 * orm[:,:,0] + 1.66 * lambert) * gray ** 2.2
        return np.clip(lum[:,:,None] ** (1 / 2.2) * np.array(tint), 0, 255).astype(np.uint8)
    a = np.concatenate((images["base"][left], images["normal"][left], images["orm"][left]), axis=1)
    b = np.concatenate((gauze(left,(166,166,166)), gauze(left,(33,41,40)), gauze(right,(130,48,37))), axis=1)
    output = np.concatenate((a,b), axis=0)
    subprocess.run(["magick", "-size", "2700x1800", "-depth", "8", "rgb:-", "-resize", "1800x1200", "-quality", "95", str(here/"swatches.jpg")], input=output.tobytes(), check=True)


def check_export(path):
    raw = path.read_bytes()
    count = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + count])
    binary = memoryview(raw)[28 + count:]
    def data(view):
        v = doc["bufferViews"][view]
        p = v.get("byteOffset", 0)
        return binary[p:p + v["byteLength"]]
    entries = {x["name"]: x for x in doc["images"]}
    for plane in planes:
        encoded = data(entries["cloth_" + plane]["bufferView"])
        assert hashlib.sha256(encoded).hexdigest() == evidence[plane]["sha256"]
    ranges = {}
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            if doc["materials"][prim["material"]]["name"] != "Foundry_cloth":
                continue
            accessor = doc["accessors"][prim["attributes"]["TEXCOORD_0"]]
            assert accessor["componentType"] == 5126
            uv = np.frombuffer(data(accessor["bufferView"]), "<f4", count=2 * accessor["count"], offset=accessor.get("byteOffset", 0)).reshape(-1, 2)
            span = np.stack((uv.min(axis=0), uv.max(axis=0))) * size
            ranges[mesh["name"]] = span.tolist()
            if mesh["name"] == "armor_back":
                assert span[0, 0] >= 31.9 and span[1, 0] <= 3040.1
                assert span[0, 1] >= 31.9 and span[1, 1] <= 4064.1
                assert span[1, 1] - span[0, 1] > 3500
                assert span[1, 0] - span[0, 0] > 2500
            else:
                assert span[0, 0] >= 3103.9 and span[1, 0] <= 4064.1
    assert {"armor_back", "armor_waist"} <= ranges.keys()
    return dict(sha256=hashlib.sha256(raw).hexdigest(), uv_bounds_px=ranges)


images = {}
evidence = {}
for plane in planes:
    images[plane], evidence[plane] = load(plane)
assert 196 < evidence["base"]["fur_mean"][0] < 206
assert 6 < evidence["base"]["fur_sd"][0] < 22
assert evidence["normal"]["fur_mean"][2] > 232
assert evidence["orm"]["fur_mean"][2] < 1.5
assert 185 < evidence["orm"]["fur_mean"][1] < 240
assert 194 < evidence["orm"]["fur_mean"][0] < 255
mono = images["base"][:, :width, 0].astype("f")
horizontal = float(np.abs(np.diff(mono, axis=1)).mean())
vertical = float(np.abs(np.diff(mono, axis=0)).mean())
evidence["edge_delta"] = dict(horizontal=horizontal, vertical=vertical)
assert vertical * 1.2 < horizontal
sample = mono.reshape(128, 32, 96, 32).mean(axis=(1,3))
evidence["base"]["32px_average_sd"] = float(sample.std())
save_swatch(images)
subprocess.run(["magick", str(here/"cloth_base.jpg"), "-flip", "-resize", "880x880", "-quality", "90", str(here/"overview.jpg")], check=True)
if "--" in sys.argv:
    export_path = Path(sys.argv[sys.argv.index("--") + 1])
    evidence["armor"] = check_export(export_path)
result = json.dumps(evidence, indent=2)
(here / "check.json").write_text(result + "\n")
print(result)
