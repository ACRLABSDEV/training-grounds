from pathlib import Path
import json
import sys

sys.path[:0] = [str(p) for p in Path(__file__).resolve().parents[:2]]
sys.dont_write_bytecode = True

import numpy as np
from mathutils.bvhtree import BVHTree
from asset import Glb, out
from contact import get_mesh
from haste_geometry import Target


source = json.load(sys.stdin)
gear = Glb(out / "weapons.glb")
dummy = Target()
arms = {}
for hand, name in zip(("main", "off"), source["names"]):
    vertices, triangles = get_mesh(gear, name)
    arms[hand] = (np.c_[vertices, np.ones(len(vertices))], triangles.tolist())

faces = dummy.faces


def sample(frame, hand, probes=None):
    state = source["frames"][str(frame)]
    v, triangles = arms[hand]
    transforms = probes or [state["hands"][hand]]
    blades = v @ np.array(transforms).reshape(-1, 4, 4)[:, :, :3]
    low = blades.min(axis=(0, 1))
    high = blades.max(axis=(0, 1))
    points = dummy.deform(state["matrices"])
    code = np.zeros(len(points), dtype=np.uint8)
    for i in range(3):
        code[points[:, i] < low[i]] |= 1 << i
        code[points[:, i] > high[i]] |= 8 << i
    partial = faces[(code[faces[:, 0]] & code[faces[:, 1]] & code[faces[:, 2]]) == 0]
    if not len(partial):
        return [0] * len(transforms)
    unique, mapped = np.unique(partial.ravel(), return_inverse=True)
    target = BVHTree.FromPolygons(points[unique].tolist(), mapped.reshape(-1, 3).tolist(), all_triangles=True)
    return [len(BVHTree.FromPolygons(blade.tolist(), triangles, all_triangles=True).overlap(target)) for blade in blades]


results = [[sample(hit["f"] + d, hit["hand"])[0] for d in (-1, 0, 1, 2)] for hit in source["hits"]]
fit = {}
for name, probes in source["probes"].items():
    hits = [h for h in source["hits"] if h["id"] == name]
    rest = next(h for h in hits if h["f"] < 0)
    static = sample(rest["f"], rest["hand"], probes)
    moving = [sample(h["f"], h["hand"], probes) for h in hits if h.get("damaging")]
    fit[name] = {
        "restOverlapMSBeforeC": [ms for ms, pairs in zip(source["probeMS"], static) if pairs],
        "damagingEvents": len(moving),
        "idealPoseVsMoving": np.count_nonzero(moving, axis=0).tolist() if moving else [],
    }
print("CONTACT", json.dumps({"overlaps": results, "fit": fit}))
