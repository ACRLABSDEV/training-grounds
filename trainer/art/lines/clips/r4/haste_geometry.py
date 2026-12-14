import numpy as np
from asset import Glb, out
from contact import get_mesh


class Target:
    def __init__(self):
        dummy = Glb(out / "target.glb")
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
