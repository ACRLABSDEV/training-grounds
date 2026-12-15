import hashlib
from pathlib import Path

import numpy as np

from frame import ART, SOURCE, read
from rigio import Binary


EXPECTED = {
    "skeleton.json": "5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af",
    "warrior_rig.glb": "c2ca822a6b84287c57656610a86eace4f7785b00279711ef3a5b830fc076f742",
    "manifest.d/skeleton.json": "09bfcc6f96a74eb7bbb4ea4b2f24078ec7af3ee7842c9c4c32c25c983d010fbb",
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def destination(arguments):
    if len(arguments) != 1 or not __debug__:
        raise ValueError("Run Blender in normal mode with -- r5 FRESH_PRIVATE_DIRECTORY")
    requested = Path(arguments[0])
    out = requested.resolve()
    if requested.is_symlink() or any(out.is_relative_to(base) for base in (
        ART / "out", ART / "next", ART.parent / "app/public", ART.parent / "app/dist",
    )):
        raise ValueError("Supply a private output directory")
    if digest(SOURCE / "skeleton.json") != "291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65":
        raise ValueError("Rest frame source differs")
    out.mkdir(parents=True, exist_ok=False)
    return out


def canonical_edges(rig):
    cage_vertices, cage_edges = 4536, 9166
    edge_end = cage_vertices + 3 * cage_edges
    primitive = rig.g["meshes"][0]["primitives"][0]
    faces = rig.array(primitive["indices"]).reshape(-1, 3)
    anchors = faces.min(axis=1)
    first = np.full(cage_edges, cage_vertices, np.int64)
    for corner in faces.T:
        select = (anchors < cage_vertices) & (corner >= cage_vertices) & (corner < edge_end)
        np.minimum.at(first, (corner[select] - cage_vertices) // 3, anchors[select])
    if first.max() >= cage_vertices:
        raise ValueError("Missing cage endpoint for subdivided edge")
    edges = np.argsort(first % 8, kind="stable")
    vertices = len(rig.array(primitive["attributes"]["POSITION"]))
    order = np.arange(vertices)
    order[cage_vertices:edge_end] = (cage_vertices + 3 * edges[:, None] + np.arange(3)).ravel()
    for index in primitive["attributes"].values():
        data = rig.array(index)
        data[:] = data[order]
    inverse = np.empty_like(order)
    inverse[order] = np.arange(vertices)
    faces[:] = inverse[faces]


def pin(path):
    pose = read(Path(__file__).with_name("rest.json"))
    rig = Binary(path)
    canonical_edges(rig)
    if len(pose) != 74 or list(pose) != rig.jointnames():
        raise ValueError("Exported joint names or order differ")
    for name, local in pose.items():
        node = rig.nodes[rig.index[name]]
        for key in ("rotation", "scale", "translation"):
            if key in local:
                node[key] = local[key]
            else:
                node.pop(key, None)
    world = rig.fk()
    rig.bind()[:] = np.linalg.inv(np.stack([world[name] for name in rig.jointnames()]))
    rig.save(path)


def verify(out):
    for name, expected in EXPECTED.items():
        actual = digest(out / name)
        if actual != expected:
            raise ValueError(f"{name} SHA-256 {actual}, expected {expected}")
        print("Verified", name, actual)
