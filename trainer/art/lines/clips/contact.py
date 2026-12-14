from asset import Glb, out, spec, Matrix, V, np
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
        target = Glb(out / "target.glb")
        geometry = Glb(out / "weapons.glb")
        v, f = get_mesh(target, "Bellwether")
        v = v * [-1, 1, -1] + [0, 0, 2.32]
        self.tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
        self.weapons = {}
        self.tips = {}
        for s, key in [("l", "axe"), ("r", "mace")]:
            socket = spec["sockets"]["hand_" + s]
            forward, up = V(socket["forward"]), V(socket["up"])
            frame = Matrix((up.cross(forward), up, forward)).transposed().to_4x4()
            frame.translation = V(socket["position"])
            tip = next(
                n for n in geometry.nodes if n.get("extras", {}).get("model") == key and n["name"] == "trail_tip"
            )
            self.tips[s] = frame @ V(tip["translation"])
            v, f = get_mesh(geometry, key)
            self.weapons[s] = np.c_[v, np.ones(len(v))] @ np.array(frame).T, f.tolist()

    def overlaps(self, s, delta):
        points, faces = self.weapons[s]
        pos = points @ np.array(delta)[:3].T
        bvh = BVHTree.FromPolygons(pos.tolist(), faces, all_triangles=True)
        return len(bvh.overlap(self.tree))
