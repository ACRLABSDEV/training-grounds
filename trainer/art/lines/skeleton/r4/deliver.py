from contract_check import DIGESTS, check, sha
from frame import CHECKS, HERE, NEXT, OUT, SOURCE, read


def stage(folder, live=True):
    root = OUT if live else SOURCE
    assert folder.resolve() == (HERE / "trials/7").resolve()
    assert NEXT.resolve() != OUT.resolve()
    check(folder, root, folder)
    spec = read(folder / "skeleton.json")
    assert "ranges" in spec and len(spec["ranges"]["joints"]) == 15
    assert spec["height"] == 2.686635
    assert all((folder / n).is_file() for n in DIGESTS)
    files = ["warrior_rig.glb", "manifest.d/skeleton.json", "skeleton.json"]
    for n in files:
        f = NEXT / n
        assert not f.is_symlink() and f.resolve().is_relative_to(NEXT.resolve())
        if f.exists():
            assert sha(f) == sha(folder / n), f"Cannot replace a previously staged revision: {n}"
    for n in files:
        f = NEXT / n
        if not f.exists():
            f.parent.mkdir(exist_ok=True, parents=True)
            temp = folder / (n.replace("/", "-") + ".ready")
            temp.write_bytes((folder / n).read_bytes())
            temp.replace(f)
    result = check(NEXT, root, CHECKS)
    print("Verified staged assets", result["after"], flush=True)
