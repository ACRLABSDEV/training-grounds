from array import array
from pathlib import Path
import hashlib, json, sys

here = Path(__file__).resolve().parent
root = here.parents[4]


def asset(path):
    data = path.read_bytes()
    end = 20 + int.from_bytes(data[12:16], "little")
    return hashlib.sha256(data).hexdigest(), json.loads(data[20:end]), data[end+8:]


def view(doc, payload, index):
    item = doc["bufferViews"][index]
    offset = item.get("byteOffset", 0)
    return payload[offset:offset+item["byteLength"]]


def compare(current):
    old_hash, old, a = asset(root / "gauntlet/rounds/r3/snap10/dist/assets/target.glb")
    new_hash, new, b = asset(current)
    if old != new:
        raise ValueError("Target GLB structures differ. Re-evaluate materials and geometry before comparing.")
    def index(accessor):
        return old["accessors"][accessor]["bufferView"]
    changes = {i for i in range(len(old["bufferViews"])) if view(old,a,i) != view(old,b,i)}
    report = dict(snap10=old_hash, comparison=new_hash, identical_json=True,
                  matching_images=[x["name"] for x in old["images"] if x["bufferView"] not in changes],
                  animation_buffers_changed={}, remaining={})
    for clip in old["animations"]:
        outputs = {index(s["output"]) for s in clip["samplers"]}
        report["animation_buffers_changed"][clip["name"]] = len(changes & outputs)
        changes -= outputs
    for i in sorted(changes):
        roles = {role for m in old["meshes"] for p in m["primitives"] for role, j in p["attributes"].items() if index(j) == i}
        u, v = view(old,a,i), view(old,b,i)
        result = dict(mesh_attributes=sorted(roles), different_bytes=sum(s!=t for s,t in zip(u,v)))
        if roles == {"TANGENT"}:
            result["max_absolute_delta"] = max(abs(s-t) for s,t in zip(array("f",u),array("f",v)))
        report["remaining"][str(i)] = result
    return report


if __name__ == "__main__":
    print(json.dumps(compare(Path(sys.argv[1])), indent=2))
