from asset import Glb, visual, spec, Matrix, V, np
from mathutils.bvhtree import BVHTree


def get_mesh(glb, key):
    node = glb.nodes[glb.ids[key]]
    mesh = glb.doc["meshes"][node["mesh"]]
    vertices, faces = [], []
    for p in mesh["primitives"]:
        faces.append(glb.read(p["indices"]).reshape(-1, 3).astype(np.int32) + sum(map(len, vertices)))
        vertices.append(glb.read(p["attributes"]["POSITION"]))
    return np.concatenate(vertices), np.concatenate(faces)


class Targets:
    def __init__(self):
        target = Glb(visual("target.glb"))
        geometry = Glb(visual("weapons.glb"))
        v, f = get_mesh(target, "Bellwether")
        v = v * [-1, 1, -1] + [0, 0, 2.32]
        self.tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
        self.weapons = {}
        self.striking = {}
        self.tips = {}
        for s, key in [("l", "axe"), ("r", "mace"), ("shield", "shield")]:
            socket = spec["sockets"]["hand_l" if s=="shield" else "hand_" + s]
            forward, up = V(socket["forward"]), V(socket["up"])
            frame = Matrix((up.cross(forward), up, forward)).transposed().to_4x4()
            frame.translation = V(socket["position"])
            tip = next(
                n for n in geometry.nodes if n.get("extras", {}).get("model") == key and n["name"] == "trail_tip"
            )
            self.tips[s] = frame @ V(tip["translation"])
            v, f = get_mesh(geometry, key)
            self.weapons[s] = np.c_[v, np.ones(len(v))] @ np.array(frame).T, f.tolist()
            mask = v[:,0] > .1 if s=="shield" else v[:,2] > (.496 if s=="r" else .298)
            self.striking[s] = f[mask[f].all(axis=1)].tolist()

    def overlaps(self, s, delta, head_only=False):
        points, faces = self.weapons[s]
        if head_only:
            faces = self.striking[s]
        pos = points @ np.array(delta)[:3].T
        bvh = BVHTree.FromPolygons(pos.tolist(), faces, all_triangles=True)
        return len(bvh.overlap(self.tree))


class Target:
    def __init__(self):
        dummy = Glb(visual("target.glb"))
        self.positions, self.faces = get_mesh(dummy, "Bellwether")
        parts = [p["attributes"] for p in dummy.doc["meshes"][0]["primitives"]]
        indices = np.concatenate([dummy.read(a["JOINTS_0"]) for a in parts])
        weights = np.concatenate([dummy.read(a["WEIGHTS_0"]) for a in parts])
        assert np.allclose(weights.sum(axis=1), 1, atol=1e-5)
        self.rig = []
        for i, joint in enumerate(dummy.doc["skins"][0]["joints"]):
            w = (weights * (indices == i)).sum(axis=1)
            selected = np.flatnonzero(w)
            self.rig.append((selected, np.c_[self.positions[selected], np.ones(len(selected))] * w[selected, None]))

    def deform(self, matrices):
        points = np.zeros_like(self.positions)
        for (sub, rest), mat in zip(self.rig, matrices, strict=True):
            points[sub] += rest @ np.array(mat).reshape(4, 4)[:, :3]
        return points
