import argparse
import hashlib
import json
import math
import struct
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
out = here.parents[3] / "out"
poses = [
    ("idle_combat", .50), ("attack_mh", .25), ("attack_mh_2", .25), ("attack_oh", .25),
    ("heroic_strike", .25), ("bloodthirst", .25), ("execute", .30), ("overpower", .25),
    ("hamstring", .25), ("whirlwind", .25), ("whirlwind", .40), ("battle_shout", .25),
    ("recklessness", .30), ("potion", .30), ("dynamite", .30), ("sunder_armor", .25),
]

class GLB:
    def __init__(self, path):
        self.path = path
        raw = path.read_bytes()
        self.sha = hashlib.sha256(raw).hexdigest()
        head, version, length, size = struct.unpack_from("<4sIII", raw)
        assert (head, version, length) == (b"glTF", 2, len(raw)), path
        self.doc = json.loads(raw[20:20+size])
        self.data = memoryview(raw)[28+size:]
        self.nodes = self.doc["nodes"]
        self.meshes = {n["name"]: n for n in self.nodes if "mesh" in n}

    def read(self, index):
        a = self.doc["accessors"][index]
        b = self.doc["bufferViews"][a["bufferView"]]
        dtype = np.dtype({5126:"<f4", 5125:"<u4", 5123:"<u2", 5121:"u1"}[a["componentType"]])
        width = dict(SCALAR=1, VEC3=3, VEC4=4, MAT4=16)[a["type"]]
        offset = b.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = b.get("byteStride", width * dtype.itemsize)
        assert "sparse" not in a
        x = np.ndarray((a["count"], width), dtype=dtype, buffer=self.data, offset=offset, strides=(stride, dtype.itemsize))
        if a.get("normalized"):
            return x.astype(np.float32) / np.iinfo(dtype).max
        return x

    def bind(self, names):
        self.bones = {}
        for i, skin in enumerate(self.doc.get("skins", [])):
            self.bones[i] = (
                np.array([names.index(self.nodes[j]["name"]) for j in skin["joints"]]),
                self.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
            )

    def matrices(self, world):
        return {i:(world[idx] @ bind)[:, :3, :].astype(np.float32) for i, (idx, bind) in self.bones.items()}


class Surface:
    def __init__(self, model, name, socket=None):
        node = model.meshes[name]
        self.model = model
        self.socket = socket
        self.skin = node.get("skin")
        assert not any(k in node for k in ("translation", "rotation", "scale", "matrix")), name
        assert (self.skin is None) == (socket is not None), name
        points, triangles, joints, weights, materials = [], [], [], [], []
        n = 0
        for p in model.doc["meshes"][node["mesh"]]["primitives"]:
            assert p.get("mode", 4) == 4
            a = p["attributes"]
            xyz = model.read(a["POSITION"])
            tris = model.read(p["indices"]).astype(np.int32).reshape(-1,3) + n
            points.append(xyz)
            triangles.append(tris)
            n += len(xyz)
            if self.skin is not None:
                joints.append(model.read(a["JOINTS_0"]))
                weights.append(model.read(a["WEIGHTS_0"]))
            materials.extend([model.doc["materials"][p["material"]]["name"]] * len(tris))
        self.source = np.concatenate(points)
        self.materials = np.asarray(materials)
        self.faces = np.concatenate(triangles)
        self.polygons = self.faces.tolist()
        self.homogeneous = np.column_stack((self.source, np.ones(n, np.float32)))
        if self.skin is not None:
            self.joints = np.concatenate(joints)
            self.weights = np.concatenate(weights)
            assert np.max(np.abs(self.weights.sum(axis=1)-1)) < .00001
            self.blocks = []
            for jid in np.unique(self.joints):
                v, c = np.nonzero((self.joints == jid) & (self.weights > 0))
                if len(v):
                    self.blocks.append((int(jid), v, self.homogeneous[v] * self.weights[v,c,None]))
        self.xyz = np.empty_like(self.source)

    def update(self, world, skin):
        self.bvh = None
        if self.socket is not None:
            self.xyz[:] = self.homogeneous @ world[self.socket,:3].T
        else:
            self.xyz.fill(0)
            matrices = skin[self.model][self.skin]
            for joint, v, p in self.blocks:
                self.xyz[v] += p @ matrices[joint].T
        self.low = self.xyz.min(axis=0)
        self.high = self.xyz.max(axis=0)

    def tree(self):
        if self.bvh is None:
            self.bvh = BVHTree.FromPolygons(self.xyz.tolist(), self.polygons, all_triangles=True)
        return self.bvh

    def describe(self, indices, include_indices=False):
        active = np.unique(indices)
        m, c = np.unique(self.materials[active], return_counts=True)
        region = self.source[self.faces[active]].mean(axis=1)
        vertices = np.unique(self.faces[active])
        rest = self.source[vertices].astype(float)*1000
        result = dict(
            materials=dict(zip(m.tolist(), c.tolist())),
            original_centres_mm=np.round(np.quantile(region, [.05,.5,.95], axis=0)*1000, 1).tolist(),
            bind_vertex_min_mean_max_mm=np.round([rest.min(axis=0), rest.mean(axis=0), rest.max(axis=0)], 2).tolist(),
            vertex_count=len(vertices),
        )
        if include_indices:
            result.update(faces=active.tolist(),vertices=vertices.tolist())
        return result


def pairs_for(meshes):
    pairs = [("ranged", b) for b in meshes if b != "ranged"]
    pairs += [(a,b) for a in ["armor_shoulder", "axe"] for b in ["Reef_head", "Reef_Ivory", "armor_head"]]
    pairs += [("axe","armor_legs"), ("armor_back","armor_legs"), ("armor_back","armor_feet"), ("armor_back","armor_waist")]
    pairs += [("armor_back", n) for n in ["Reef_Crest","Reef_Strands","Reef_hips","Reef_thighs","Reef_shins","Reef_feet","Reef_Claws"] if n in meshes]
    assert all(a in meshes and b in meshes for a,b in pairs)
    return pairs


def hit(A, B, detail, indices, aggregate):
    if (A.high < B.low).any() or (B.high < A.low).any():
        return None
    pairs = A.tree().overlap(B.tree())
    if not pairs:
        return None
    result = dict(faces=len(pairs))
    i,j = np.array(pairs).T
    for bucket,face_ids in zip(aggregate,(i,j)):
        bucket.update(face_ids.tolist())
    if detail:
        t = A.xyz[A.faces[i]]
        u = B.xyz[B.faces[j]]
        lo = np.maximum(t.min(axis=1), u.min(axis=1)).min(axis=0)
        hi = np.minimum(t.max(axis=1), u.max(axis=1)).max(axis=0)
        result.update(bounds_mm=np.round(np.array([lo,hi])*1000,1).tolist(), a=A.describe(i, indices), b=B.describe(j, indices))
    return result


def vertex_gap(A, B):
    def near(a, b, best):
        find = b.tree().find_nearest
        for p in a.xyz.tolist():
            point, _, _, distance = find(p, best)
            if point is not None:
                best = distance
        return best
    return round(1000*near(B, A, near(A, B, 100.0)), 3)


def checked_poses(clip_meta, sweep, fps):
    samples = list(poses)
    if sweep:
        names = list(clip_meta) if sweep == "all" else sweep.split(",")
        for name in names:
            duration = clip_meta[name]["length"]
            for i in range(math.ceil(duration*fps - .00001)+1):
                samples.append((name,round(min(duration,i/fps), 9)))
    return list(dict.fromkeys(samples))


def quality_checks(assets, bind, surfaces):
    mats = {asset:asset.matrices(bind) for asset in assets}
    for model in assets:
        for table in mats[model].values():
            error = np.max(np.abs(table - np.eye(4)[None,:3]))
            assert error < 2e-5, (model.path,error)
    for s in surfaces.values():
        s.update(bind,mats)
        if s.socket is None:
            error = np.linalg.norm(s.xyz-s.source, axis=1).max()
            assert error < .00002, error
    a = [(0,0,0),(1,0,0),(0,1,0)]
    b = [(.1,.1,-1),(.1,.1,1),(.9,.3,1)]
    c = [(.8,.8,-1),(.8,.8,1),(.9,.9,1)]
    def tree(x):
        return BVHTree.FromPolygons(x,[(0,1,2)],all_triangles=True)
    assert tree(a).overlap(tree(b)) and not tree(a).overlap(tree(c))


def summary(rows, labels, pairs):
    d = {}
    for a,b in pairs:
        key = a+"/"+b
        n = {k:rows[k]["overlap"][key]["faces"] for k in labels if key in rows[k]["overlap"]}
        if n:
            d[key] = dict(samples=len(n), max_face_pairs=max(n.values()), worst=max(n,key=n.get))
    return d


def grouped(rows, labels, underneath):
    hair = {"Reef_Crest", "Reef_Strands"}
    groups = {
        "any": lambda a,b: True,
        "visible": lambda a,b: b not in underneath,
        "ranged_any": lambda a,b: a=="ranged",
        "ranged_hair": lambda a,b: a=="ranged" and b in hair,
        "ranged_cloak": lambda a,b: a=="ranged" and b=="armor_back",
        "cloak_hair": lambda a,b: a=="armor_back" and b in hair,
        "cloak_plate": lambda a,b: a=="armor_back" and b in {"armor_legs","armor_feet","armor_waist"},
        "cloak_hidden_legs": lambda a,b: a=="armor_back" and b in underneath,
        "shoulder_head": lambda a,b: a=="armor_shoulder",
        "axe_head": lambda a,b: a=="axe" and b!="armor_legs",
        "axe_legs": lambda a,b: a=="axe" and b=="armor_legs",
    }
    if not underneath:
        del groups["cloak_hidden_legs"]
    return {
        key:sum(any(test(*pair.split("/")) for pair in rows[k]["overlap"]) for k in labels)
        for key,test in groups.items()
    }


def capture_assets(folder, expected):
    log = folder/"drive.out"
    if not log.exists():
        if (folder/"poses").is_dir() and (folder/"wide").is_dir():
            return False
        raise ValueError("Expected a Chrome capture with drive.out or the critic's poses and wide shots")
    for line in reversed(log.read_text().splitlines()):
        try:
            values = json.loads(line).get("value")
        except (json.JSONDecodeError, AttributeError):
            continue
        if isinstance(values,dict) and "warrior_armor.glb" in values:
            mismatch = [k for k,v in expected.items() if values.get(k) != v]
            if mismatch:
                raise ValueError("Capture assets differ from input GLBs or skeleton. Check " + ", ".join(mismatch))
            return True
    raise ValueError("No GLB hashes in drive.out")


def main():
    start = time.monotonic()
    args = argparse.ArgumentParser()
    args.add_argument("--name", default="current")
    args.add_argument("--assets", type=Path, default=out)
    args.add_argument("--frame", type=Path, default=out)
    args.add_argument("--sweep", default="")
    args.add_argument("--fps", type=int, default=60)
    args.add_argument("--distance", action="store_true")
    args.add_argument("--legs", action="store_true", help="Also test cape against unequipped underlying leg and hip surfaces")
    args.add_argument("--coat", action="store_true")
    args.add_argument("--zones", action="store_true", help="Include bind-space overlap zones at every sampled time")
    args.add_argument("--indices", action="store_true", help="Dump GLB vertex and triangle indices per surface, ordered by primitive")
    args.add_argument("--strict", action="store_true")
    args.add_argument("--project", action="store_true", help="Compute whole-prop projected overlap in named held views")
    args.add_argument("--shots", type=Path, help="Chrome shot folder for diagnostic overlays")
    opt = args.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    assert opt.name.replace("-","").replace("_","").isalnum()
    assert opt.fps > 0
    dest = here / opt.name
    dest.mkdir(exist_ok=True)
    def manifest(base,name):
        path = base/"manifest.d"/(name+".json")
        if not path.exists():
            path = base/(name+".json")
        if not path.exists():
            path = base/"manifest.json"
        return json.loads(path.read_bytes())["assets"]
    armor = manifest(opt.assets,"armor")
    body = manifest(opt.frame,"body")["warriorBody"]
    motion = manifest(opt.frame,"clips")["warriorClips"]
    samples = checked_poses(motion["clips"], opt.sweep, opt.fps)
    clips = opt.frame / motion["path"]
    skeleton = opt.frame / "skeleton.json"
    sampled_hashes = {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (clips,skeleton)}
    result = subprocess.run(["node",str(here/"sample.mjs"),str(clips),str(skeleton)], input=json.dumps(samples).encode(),stdout=subprocess.PIPE,check=True)
    assert sampled_hashes == {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (clips,skeleton)}, "Motion changed during sampling"
    iterator = iter(result.stdout.splitlines())
    header = json.loads(next(iterator))
    def transform(flat):
        return np.asarray(flat).reshape(-1,4,4).transpose(0,2,1)
    bind = transform(header["bind"])
    names = header["names"]
    mounts = header["mounts"]
    gear = GLB(opt.assets / armor["warriorArmor"]["path"])
    props = GLB(opt.assets / armor["weapons"]["path"])
    avatar = GLB(opt.frame / body["path"])
    sources = [gear,avatar,props]
    hashes = {m.path.name:m.sha for m in sources}
    hashes.update(sampled_hashes)
    verified = capture_assets(opt.shots,hashes) if opt.shots else None
    for model in sources:
        model.bind(names)
    assert armor["warriorArmor"]["bodySha256"] == avatar.sha
    slots = armor["warriorArmor"]["slots"]
    hidden = {m for p in slots.values() for r in p["hides"] for m in body["regions"][r]}
    worn = {p["model"]:len(names)+mounts.index(p["socket"]) for p in armor["weapons"]["slots"].values()}
    surfaces = {n:Surface(avatar,n) for n in avatar.meshes if n not in hidden}
    surfaces.update({p["mesh"]:Surface(gear,p["mesh"]) for p in slots.values()})
    surfaces.update({k:Surface(props,k,v) for k,v in worn.items()})
    pairs = pairs_for(surfaces)
    if opt.coat:
        pairs.extend(("armor_back",n) for n in ("armor_chest","armor_head","armor_shoulder"))
    underneath = []
    if opt.legs:
        underneath = [n for r in ("hips","thighs","shins","feet") for n in body["regions"][r] if n in hidden]
        surfaces.update({n:Surface(avatar,n) for n in underneath})
        pairs.extend(("armor_back",n) for n in underneath)
    quality_checks(sources,bind,surfaces)
    projection = {}
    if opt.project or opt.shots:
        sys.path.insert(0,str(here))
        import screen
    rows = {}
    aggregate = {}
    for i,(name,t) in enumerate(samples):
        world = transform(json.loads(next(iterator)))
        skin = {asset:asset.matrices(world) for asset in (gear,avatar)}
        window = motion["clips"][name].get("prop",{}).get("hideWeapon")
        active = dict(surfaces)
        if window and window[0] <= t < window[1]:
            active.pop("mace")
        for obj in active.values():
            obj.update(world,skin)
        label = name+"@"+format(t,".6f").rstrip("0").rstrip(".")
        row = dict(clip=name, second=t, mace_visible="mace" in active, overlap={})
        if opt.distance and i<len(poses):
            row["vertex_surface_upper_mm"] = {}
        for a,b in pairs:
            if a not in active or b not in active:
                continue
            key = a+"/"+b
            ids = aggregate.setdefault(name,{}).setdefault(key,(set(),set()))
            overlap = hit(active[a],active[b], i<len(poses) or opt.zones or opt.indices, opt.indices, ids)
            if overlap:
                row["overlap"][key]=overlap
            if opt.distance and i<len(poses):
                row["vertex_surface_upper_mm"][key] = 0 if overlap else vertex_gap(active[a],active[b])
        rows[label]=row
        if i<len(poses) and (opt.project or opt.shots):
            screen.check(dest,opt.shots,name,t,active,row["overlap"],projection)
        if i<len(poses):
            print(label,{k:v["faces"] for k,v in row["overlap"].items()},flush=True)
        if (i+1)%120==0:
            print("Samples",i+1,"of",len(samples), "elapsed",round(time.monotonic()-start,2),flush=True)
    assert next(iterator,None) is None and len(rows)==len(samples)
    if projection:
        assert len(projection)==len(screen.cases)
        (dest/"projected.json").write_text(json.dumps(projection,indent=1,sort_keys=True)+"\n")
    labels = list(rows)
    checks = {"critic":summary(rows, labels[:len(poses)], pairs)}
    sweep_labels = []
    if opt.sweep:
        swept = set(motion["clips"]) if opt.sweep=="all" else set(opt.sweep.split(","))
        sweep_labels = [k for k in rows if rows[k]["clip"] in swept and (abs(round(rows[k]["second"]*opt.fps)-rows[k]["second"]*opt.fps)<.00001 or abs(rows[k]["second"]-motion["clips"][rows[k]["clip"]]["length"])<.00001)]
        checks["sweep"] = summary(rows,sweep_labels,pairs)
    data = dict(three=header["three"], hashes=hashes, verified_capture=verified, hidden_legs=underneath,
                poses=len(poses), total=len(rows), sweep=opt.sweep, sweep_samples=len(sweep_labels), fps=opt.fps,
                pairs=[a+"/"+b for a,b in pairs], contacts=checks, frames=rows)
    data["affected_samples"] = {"critic":grouped(rows,labels[:len(poses)],underneath)}
    if opt.sweep:
        data["affected_samples"]["sweep"] = grouped(rows,sweep_labels,underneath)
    zones = {}
    for clip, contacts in aggregate.items():
        for key, (faces_a,faces_b) in contacts.items():
            if not faces_a:
                continue
            a,b = key.split("/")
            times = [r["second"] for r in rows.values() if r["clip"]==clip and key in r["overlap"]]
            zones.setdefault(clip,{})[key] = {
                "seconds": sorted(times),
                "a": surfaces[a].describe(list(faces_a), opt.indices),
                "b": surfaces[b].describe(list(faces_b), opt.indices),
            }
    data["elapsed"]=round(time.monotonic()-start,2)
    (dest/"zones.json").write_text(json.dumps(zones,indent=1)+"\n")
    (dest/"contacts.json").write_text(json.dumps(data,indent=1)+"\n")
    print("Pose and sweep totals", checks, flush=True)
    print("Affected samples",data["affected_samples"],flush=True)
    print("Total",len(rows),"elapsed", data["elapsed"],flush=True)
    if opt.strict and any(checks.values()):
        raise RuntimeError("Surface intersections found in sampled poses")


if __name__ == "__main__":
    main()
