import argparse
import csv
import hashlib
import json
import math
import struct
from copy import deepcopy
from decimal import Decimal as D
from pathlib import Path

from frame import CHECKS, NEXT, OUT, put, read

DIGESTS = {
    "skeleton.json": "291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65",
    "warrior_rig.glb": "fa77fd09a5e42a28b3eaf74c4c641f6ca68d2952160addfadbc64e050b4124f2",
    "manifest.d/skeleton.json": "aa0792a3a15132f3e7ff482ee1c5aecee0464c104970d4ced7afc4d2a1222374",
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def decode(path):
    b = path.read_bytes()
    tag, ver, length, size, chunk = struct.unpack_from("<4sIII4s", b, 0)
    assert tag == b"glTF" and ver == 2 and length == len(b) and chunk == b"JSON"
    return json.loads(b[20 : 20 + size])


def dvec(a, b):
    return tuple(D(str(y)) - D(str(x)) for x, y in zip(a, b, strict=True))


def basis(b):
    v = dvec(b["head"], b["tail"])
    assert len(v) == 3 and all(x.is_finite() for x in v) and any(v)
    return v


def parallel(a, b):
    return (
        all(a[i] * b[(i + 1) % 3] == b[i] * a[(i + 1) % 3] for i in range(3))
        and sum(x * y for x, y in zip(a, b)) > 0
    )


def order(g):
    (skin,) = g["skins"]
    ids = skin["joints"]
    assert len(set(ids)) == len(ids) == 74
    nodes = g["nodes"]
    links = [(j, i) for i, n in enumerate(nodes) for j in n.get("children", [])]
    assert len(links) == len(dict(links))
    parents = dict(links)
    return {
        nodes[i]["name"]: (i, slot, parents[i], nodes[parents[i]]["name"] if parents[i] in ids else None)
        for slot, i in enumerate(ids)
    }


def compare(a, b, old, new):
    assert len(a["bones"]) == len(b["bones"]) == 74
    allowed = {"height", "proportions", "bones", "sockets", "ranges"}
    assert {k: v for k, v in a.items() if k not in allowed} == {k: v for k, v in b.items() if k not in allowed}
    assert set(a["sockets"]) == set(b["sockets"])
    for k, orig in a["sockets"].items():
        socket = b["sockets"][k]
        assert all(socket[x] == orig[x] for x in ("bone", "up", "forward"))
        assert len(socket["position"]) == 3 and all(map(math.isfinite, socket["position"]))
    x, y = order(old), order(new)
    assert set(x) == set(y) == {n["name"] for n in a["bones"]}
    rows = []
    for i, (p, q) in enumerate(zip(a["bones"], b["bones"], strict=True)):
        n = p["name"]
        assert n == q["name"], (i, n, q["name"])
        assert {k: v for k, v in p.items() if k not in ("head", "tail")} == {
            k: v for k, v in q.items() if k not in ("head", "tail")
        }, n
        assert parallel(basis(p), basis(q)), n
        assert x[n] == y[n] and p["parent"] == x[n][3], n
        node, slot, parent, _ = x[n]
        left, right = old["nodes"][node], new["nodes"][node]
        assert all("matrix" not in joint for joint in [left, right]), n
        assert all(left.get(k) == right.get(k) for k in ["name", "children", "rotation", "scale"]), n
        r = left.get("rotation", [0, 0, 0, 1])
        assert len(r) == 4 and abs(math.hypot(*r) - 1) < 0.000005
        t0, t1 = [e.get("translation", [0, 0, 0]) for e in [left, right]]
        assert all(map(math.isfinite, t1)) and len(t1) == 3
        row = {
            "index": i,
            "name": n,
            "parent": p["parent"],
            "glbNode": node,
            "skinSlot": slot,
            "parentNode": parent,
            "nameSame": True,
            "indexSame": True,
            "parentSame": True,
            "rollSame": True,
            "axisExactlyParallel": True,
            "localRotationIdentical": True,
            "restHeadMoved": p["head"] != q["head"],
            "tailMoved": p["tail"] != q["tail"],
            "localTranslationMoved": t0 != t1,
            "oldLength": math.dist(p["head"], p["tail"]),
            "newLength": math.dist(q["head"], q["tail"]),
            "roll": p["roll"],
        }
        for key, vec in [
            ("quat", r),
            ("oldHead", p["head"]),
            ("newHead", q["head"]),
            ("oldLocal", t0),
            ("newLocal", t1),
            ("deltaLocal", [float(v) for v in dvec(t0, t1)]),
        ]:
            row.update({key + ch: value for ch, value in zip("XYZW", vec)})
        rows.append(row)
    return rows


def controls(a, b, old, new):
    tests = {
        "name": lambda s, g: s["bones"][3].update(name="bad"),
        "index": lambda s, g: s["bones"].reverse(),
        "parent": lambda s, g: s["bones"][8].update(parent="root"),
        "roll": lambda s, g: s["bones"][5].update(roll=0.01),
        "axis": lambda s, g: s["bones"][6]["head"].__setitem__(0, 0.000001),
        "backwards": lambda s, g: s["bones"][0].update(tail=[0, -0.2, 0]),
        "rotation": lambda s, g: g["nodes"][0]["rotation"].__setitem__(0, 0.00000001),
        "nodeOrder": lambda s, g: g["nodes"].reverse(),
        "skinOrder": lambda s, g: g["skins"][0]["joints"].reverse(),
    }
    for name, mutate in tests.items():
        s, g = deepcopy(b), deepcopy(new)
        mutate(s, g)
        try:
            compare(a, s, old, g)
        except (KeyError, AssertionError, ValueError):
            continue
        raise AssertionError("Missed " + name)
    return list(tests)


def check(folder=NEXT, baseline=OUT, evidence=CHECKS):
    assert __debug__, "Run without -O"
    expected = list(DIGESTS)
    assert all(sha(baseline / n) == DIGESTS[n] for n in expected), (
        "Published baseline changed. Use the frozen source folder for historical verification."
    )
    a, b = [read(f / "skeleton.json") for f in (baseline, folder)]
    old, new = [decode(f / "warrior_rig.glb") for f in (baseline, folder)]
    rows = compare(a, b, old, new)
    manifest = read(folder / "manifest.d" / "skeleton.json")["assets"]
    assert set(manifest) == {"skeleton", "warriorRig"}
    for asset in manifest.values():
        assert (folder / asset["path"]).stat().st_size == asset["bytes"]
        assert list(order(new)) == asset["bones"]
    assert manifest["skeleton"]["height"] == b["height"] == b["proportions"]["height"]
    assert manifest["skeleton"]["sockets"] == b["sockets"]
    statuses = [
        "nameSame",
        "indexSame",
        "parentSame",
        "rollSame",
        "axisExactlyParallel",
        "localRotationIdentical",
        "restHeadMoved",
        "tailMoved",
        "localTranslationMoved",
    ]
    summary = {
        "before": {n: sha(baseline / n) for n in expected},
        "after": {n: sha(folder / n) for n in DIGESTS},
        "joints": len(rows),
        "counts": {s: sum(row[s] for row in rows) for s in statuses},
        "rejectedNegativeControls": controls(a, b, old, new),
    }
    evidence.mkdir(parents=True, exist_ok=True)
    with (evidence / "contract.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    put(evidence / "contract.json", summary)
    return summary


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--old", type=Path, default=OUT)
    p.add_argument("--new", type=Path, default=NEXT)
    p.add_argument("--evidence", type=Path, default=CHECKS)
    args = p.parse_args()
    print(json.dumps(check(args.new, args.old, args.evidence), indent=2))
