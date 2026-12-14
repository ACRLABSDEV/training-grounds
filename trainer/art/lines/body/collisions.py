import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from collections import Counter


def crossing(obj):
    data = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    coords = [v.co[:] for v in data.vertices]
    polys = [p.vertices[:] for p in data.polygons]
    tree = BVHTree.FromPolygons(coords, polys, all_triangles=True)
    bad = [(a, b) for a, b in tree.overlap(tree) if a < b and set(polys[a]).isdisjoint(polys[b])]
    return bad, polys


def locations(obj):
    bad, polys = crossing(obj)
    if not bad:
        return
    xyz = np.array([v.co[:] for v in obj.data.vertices])[:, [0, 2, 1]] * [1000, 1000, -1000]
    center = xyz[np.array([polys[a] + polys[b] for a, b in bad])].mean(axis=1)
    print(len(bad), Counter(tuple(int(round(abs(a) * 0.1) * 10) for a in p) for p in center))
