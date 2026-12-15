import copy
import hashlib
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

here = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(here))
sys.path.insert(1, str(here.parent / "skeleton"))
sys.path.insert(2, str(here.parent / "skeleton/r4"))
from atlas import png
from publish import read_glb, write_glb
from study import render
from staged import play, pose

source = Path(bpy.data.filepath).parent
assert source.parent == here / ".work/r5"
proof = here.parents[2] / "gauntlet/rounds/r5/body" / source.name
dest = source / "runtime"
dest.mkdir(exist_ok=True)
report = {}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_pixels(image):
    image.colorspace_settings.name = "Non-Color"
    width, height = image.size
    arr = np.empty((height, width, 4), dtype="f")
    image.pixels.foreach_get(arr.ravel())
    return arr


def shrink(key):
    image = bpy.data.images[key + ".png"]
    assert tuple(image.size) == (4096, 4096)
    src = read_pixels(image)
    dst = np.empty((2048, 2048, 3), dtype="B")
    for j in range(0, 2048, 128):
        pixels = src[2 * j : 2 * j + 256, :, :3]
        box = pixels.reshape(128, 2, 2048, 2, 3).mean(axis=(1, 3))
        if key == "lagoon_normal":
            rays = box * 2 - 1
            length = np.linalg.norm(rays, axis=2)
            assert np.isfinite(length).all() and length.min() > 0.1
            box = 0.5 + 0.5 * rays / length[:, :, None]
        dst[j : j + 128] = np.rint(np.clip(box, 0, 1) * 255).astype("B")
    path = dest / (key + ".png")
    png(path, dst[::-1])
    reduced = bpy.data.images.load(str(path), check_existing=False)
    reduced.colorspace_settings.name = "Non-Color"
    image.user_remap(reduced)
    return path.read_bytes()


def view_bytes(doc, binary, index):
    view = doc["bufferViews"][index]
    start = view.get("byteOffset", 0)
    return binary[start : start + view["byteLength"]]


def asset():
    original = source / "warrior_body.glb"
    output = dest / original.name
    master, data = read_glb(original)
    reduced = copy.deepcopy(master)
    fragments = json.loads((source / "body.json").read_text())
    body = fragments["assets"]["warriorBody"]
    assert body["bytes"] == original.stat().st_size
    replacement = {}
    for image in master["images"]:
        key = image["name"]
        if key in {"lagoon_normal", "lagoon_orm"}:
            assert body["textures"][key] == [4096, 4096]
            index = image["bufferView"]
            assert view_bytes(master, data, index) == (source / (key + ".png")).read_bytes()
            replacement[index] = shrink(key)
            body["textures"][key] = [2048, 2048]
    assert len(replacement) == 2
    result = bytearray()
    for i, view in enumerate(reduced["bufferViews"]):
        assert view.get("buffer", 0) == 0
        raw = replacement[i] if i in replacement else view_bytes(master, data, i)
        view.update(byteOffset=len(result), byteLength=len(raw))
        result.extend(raw)
        result.extend(bytes(-len(raw) % 4))
    reduced["buffers"][0]["byteLength"] = len(result)
    write_glb(output, reduced, bytes(result))
    checked, blob = read_glb(output)
    for field in master:
        if field not in {"buffers", "bufferViews"}:
            assert checked[field] == master[field]
    for index in range(len(master["bufferViews"])):
        raw = view_bytes(checked, blob, index)
        expected = replacement[index] if index in replacement else view_bytes(master, data, index)
        assert raw == expected
    for image in checked["images"]:
        raw = view_bytes(checked, blob, image["bufferView"])
        dims = list(struct.unpack_from(">II", raw, 16))
        assert dims == body["textures"][image["name"]]
    body["bytes"] = output.stat().st_size
    (dest / "body.json").write_text(json.dumps(fragments, indent=2) + "\n")
    report["delivery"] = dict(
        master=sha(original),
        runtime=sha(output),
        sourceBytes=original.stat().st_size,
        runtimeBytes=body["bytes"],
        textures=body["textures"],
        identicalViews=len(master["bufferViews"]) - len(replacement),
    )
    print(report["delivery"], flush=True)


def compare(key):
    a, b = [read_pixels(bpy.data.images.load(str(proof / (name + ".png")))) for name in [key, "runtime-" + key]]
    assert a.shape == b.shape
    mask = a[:, :, 3] > 0.9
    rgb = 255 * np.abs(a[mask, :3] - b[mask, :3])
    d = np.max(rgb, axis=1)
    report[key] = dict(
        opaquePixels=int(mask.sum()),
        identicalAlpha=bool(np.array_equal(a[:, :, 3], b[:, :, 3])),
        mean=float(rgb.mean()),
        rms=float(np.sqrt(np.mean(rgb**2))),
        maxChannelP95=float(np.percentile(d, 95)),
        maxChannelP99=float(np.percentile(d, 99)),
        absMax=float(d.max()),
    )
    print(key, report[key], flush=True)


asset()
scene = bpy.context.scene
scene.render.threads_mode = "FIXED"
scene.render.threads = 4
scene.render.use_persistent_data = True
render(proof / "runtime-portrait.png", 720, 576, (0, 2.547, 0.23), 18, 5, 0.606, samples=8)
render(proof / "runtime-face.png", 780, 540, (0, 2.547, 0.23), 0, 0, 0.553, samples=7)
rig = bpy.data.objects["Warrior"]
rig.hide_set(False)
pose(rig)
play(proof / "runtime-play.png", 2.686635)
for label in ["portrait", "face", "play"]:
    compare(label)
(proof / "delivery.json").write_text(json.dumps(report, indent=2) + "\n")
