import hashlib
import json
from pathlib import Path
import re
import struct
import sys


def dimensions(data, mime):
    if mime == "image/png":
        assert data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR"
        return list(struct.unpack_from(">II", data, 16))
    assert mime == "image/jpeg" and data[:2] == b"\xff\xd8"
    i = 2
    while i + 9 < len(data):
        assert data[i] == 255
        if data[i+1] in (192, 193, 194):
            h, w = struct.unpack_from(">HH", data, i+5)
            return [w, h]
        size = struct.unpack_from(">H", data, i+2)[0]
        assert size >= 2
        i += 2 + size
    raise ValueError("Missing JPEG dimensions")


def inspect(path, entry, visible):
    sizes = {}
    with path.open("rb") as stream:
        magic, version, length, size, kind = struct.unpack("<4sIII4s", stream.read(20))
        assert (magic, version, length, kind) == (b"glTF", 2, path.stat().st_size, b"JSON")
        assert length == entry["bytes"]
        doc = json.loads(stream.read(size))
        byte_length, kind = struct.unpack("<I4s", stream.read(8))
        base = stream.tell()
        assert kind == b"BIN\x00" and base + byte_length == length
        for image in doc["images"]:
            view = doc["bufferViews"][image["bufferView"]]
            pos = view.get("byteOffset", 0)
            assert view["buffer"] == 0 and 0 <= pos <= byte_length - view["byteLength"]
            stream.seek(base + pos)
            sizes[image["name"]] = dimensions(stream.read(min(8192, view["byteLength"])), image["mimeType"])
    assert len(sizes) == len(doc["images"]) and sizes == entry["textures"]
    used = set()
    mats = {}
    for material in doc["materials"]:
        channels = {}
        for src in (material, material["pbrMetallicRoughness"]):
            for channel, ref in src.items():
                if not channel.endswith("Texture"):
                    continue
                assert ref.get("texCoord", 0) == 0 and 0 <= ref["index"] < len(doc["textures"])
                index = doc["textures"][ref["index"]]["source"]
                assert 0 <= index < len(doc["images"])
                name = doc["images"][index]["name"]
                channels[channel] = name
                used.add(name)
        if "normalTexture" in channels:
            assert channels["occlusionTexture"] == channels["metallicRoughnessTexture"]
            assert channels["normalTexture"].endswith("_normal") and channels["occlusionTexture"].endswith("_orm")
            assert channels["baseColorTexture"].endswith(("_base", "_color"))
        mats[material["name"]] = dict(channels=channels, alpha=material.get("alphaMode", "OPAQUE"),
                                     twoSided=material.get("doubleSided", False))
    assert used == sizes.keys()
    assigned = {}
    active = set()
    for node in doc["nodes"]:
        if "mesh" not in node:
            continue
        keys = assigned[node["name"]] = []
        for prim in doc["meshes"][node["mesh"]]["primitives"]:
            assert 0 <= prim["material"] < len(doc["materials"])
            mat = doc["materials"][prim["material"]]["name"]
            attrs = prim["attributes"]
            if mats[mat]["channels"]:
                uv = doc["accessors"][attrs["TEXCOORD_0"]]
                assert uv["type"] == "VEC2" and uv["count"] == doc["accessors"][attrs["POSITION"]]["count"]
            keys.append(mat)
            if node["name"] in visible:
                active.add(mat)
    assert visible <= assigned.keys()
    assert {m for ms in assigned.values() for m in ms} == mats.keys()
    return dict(sha256=entry["sha256"], maps=sizes, materials=mats, assigned=assigned,
                visibleNodes=sorted(visible), visibleMaterials=sorted(active))


def main(label):
    assert re.fullmatch("[a-zA-Z0-9_-]+", label)
    root = Path(__file__).resolve().parents[4] / "gauntlet/rounds/r5"
    out = root / "skeleton" / label
    receipt = json.loads((out / "check.json").read_bytes())
    outputs = json.loads((root / label / "freeze.json").read_bytes())["outputs"]
    folder = root / label / "dist/assets"
    manifest = (folder / "manifest.json").read_bytes()
    assert hashlib.sha256(manifest).hexdigest() == outputs["dist/assets/manifest.json"]
    assets = json.loads(manifest)["assets"]
    slots = assets["warriorArmor"]["slots"].values()
    hidden = {region for slot in slots for region in slot["hides"]}
    regions = assets["warriorBody"]["regions"]
    assert hidden <= regions.keys()
    visible = dict(warriorBody={node for k, nodes in regions.items() if k not in hidden for node in nodes},
                   warriorArmor={s["mesh"] for s in slots},
                   weapons={s["model"] for s in assets["weapons"]["slots"].values()})
    result = {}
    for key, nodes in visible.items():
        entry = assets[key]
        name = entry["path"]
        assert entry["sha256"] == receipt["files"][name] == outputs["dist/assets/" + name]
        info = result[key] = inspect(folder / name, entry, nodes)
        print(key, len(info["maps"]), "maps", len(info["materials"]), "materials", len(info["visibleMaterials"]),
              "in loadout", len(info["visibleNodes"]), "visible nodes")
    (out / "materials.json").write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
