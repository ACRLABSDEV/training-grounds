import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
import numpy as np

sys.dont_write_bytecode = True
lines = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(lines))
from body.publish import read_glb, write_glb
from body.polish import pack_views
from body.bend import arms
from body.armhide import maps
from armor.clasp import hands


def skin(doc, patches, record):
    n = 768
    slots = {}
    left, right = maps(n,1), maps(n,-1)
    for name in left:
        rgb = np.concatenate([left[name],right[name]],axis=1)
        tag = "arm_"+name
        raw = subprocess.check_output(["magick","-size",f"{2*n}x{n}","-depth","8","rgb:-","-strip",
                                       "-define","png:compression-level=2","PNG24:-"], input=rgb.tobytes())
        idx = len(doc["bufferViews"])
        patches[idx] = raw
        doc["bufferViews"].append(dict(buffer=0))
        slots[name] = dict(index=len(doc["textures"]))
        doc["textures"].append(dict(sampler=0,source=len(doc["images"])))
        doc["images"].append(dict(bufferView=idx,name=tag,mimeType="image/png"))
        record["textures"][tag] = [2*n,n]
    doc["materials"].append(dict(name="Reef_Arms",normalTexture=slots["normal"],occlusionTexture=slots["orm"],
        pbrMetallicRoughness=dict(baseColorTexture=slots["color"],metallicRoughnessTexture=slots["orm"],metallicFactor=0)))
    return len(doc["materials"])-1


def rebuild(spec, folder, line, key, make, sha=None):
    fragment = folder/"manifest.d"/(line+".json")
    data = json.loads(fragment.read_bytes())
    record = data["assets"][key]
    path = folder/record["path"]
    doc, raw = read_glb(path)
    joints = [doc["nodes"][k]["name"] for k in doc["skins"][0]["joints"]]
    replacements = make(spec,joints)
    patches = {}
    if line == "body":
        material = skin(doc,patches,record)
    else:
        record["bodySha256"] = sha
    def put(k, values, bounds=False):
        a = doc["accessors"][k]
        dtype = {5121:"u1",5123:"<u2",5125:"<u4",5126:"<f4"}[a["componentType"]]
        if a.get("normalized"):
            values = np.rint(np.clip(values,0,1)*np.iinfo(dtype).max)
        values = np.asarray(values,dtype=dtype)
        assert np.isfinite(values).all()
        a["count"] = len(values)
        if bounds or "min" in a:
            a.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
        patches[a["bufferView"]] = values.tobytes()
    for mesh in doc["meshes"]:
        name = mesh["name"]
        if name not in replacements:
            continue
        groups = replacements.pop(name)
        tris = 0
        for part in mesh["primitives"]:
            attrs, faces = groups.pop(part["material"])
            if line == "body":
                part["material"] = material
            for label, k in part["attributes"].items():
                put(k,attrs[label],label=="POSITION")
            put(part["indices"],faces.reshape(-1,1))
            tris += len(faces)
        assert not groups
        record["triangles"] += tris-record["objects"][name]
        record["objects"][name] = tris
        print(name,tris)
    assert not replacements
    if "boundsMeters" in record:
        bounds = [doc["accessors"][p["attributes"]["POSITION"]] for m in doc["meshes"] for p in m["primitives"]]
        record["boundsMeters"] = {k:op([a[k] for a in bounds],axis=0).tolist() for k,op in [("min",np.min),("max",np.max)]}
    blob = pack_views(doc,raw,patches)
    doc["buffers"][0]["byteLength"] = len(blob)
    write_glb(path,doc,blob)
    record["bytes"] = path.stat().st_size
    fragment.write_text(json.dumps(data,indent=2)+"\n")
    return hashlib.sha256(path.read_bytes()).hexdigest()


root = lines.parents[1]/"gauntlet/rounds/r5"
source = root/"stage-motion/22/assets"
spec = json.loads((source/"skeleton.json").read_bytes())
target = root/"stage-figure"/str(int(sys.argv[sys.argv.index("--")+1]))/"assets"
shutil.copytree(source,target)
digest = rebuild(spec,target,"body","warriorBody",arms)
rebuild(spec,target,"armor","warriorArmor",hands,digest)
