import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import shutil


TRAINER = Path(__file__).resolve().parents[4]
WORK = TRAINER / "gauntlet/rounds/r5/skeleton"
PUBLIC = TRAINER / "app/public/assets"
FRAGMENTS = {
    "skeleton": {"skeleton": "skeleton.json", "warriorRig": "warrior_rig.glb"},
    "body": {"warriorBody": "warrior_body.glb"},
    "armor": {"warriorArmor": "warrior_armor.glb", "weapons": "weapons.glb"},
    "clips": {"warriorClips": "warrior_clips.glb"},
    "locomotion": {"warriorLocomotion": "warrior_locomotion.glb"},
}
LIB = ctypes.CDLL(None, use_errno=True)
RENAME_SWAP = 2


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    with path.open("x") as f:
        json.dump(data, f, indent=1)
        f.write("\n")


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def inventory(directory):
    records = {}
    for file in sorted(directory.rglob("*")):
        require(not file.is_symlink(), f"Unexpected symlink {file}")
        if file.is_file():
            records[str(file.relative_to(directory))] = sha(file)
    return records


def clone(source, dest):
    source, dest = Path(source), Path(dest)
    require(not dest.exists() and not source.is_symlink(), f"Unsafe copy {source} -> {dest}")
    if not hasattr(LIB, "clonefile") or LIB.clonefile(os.fsencode(source), os.fsencode(dest), 0):
        shutil.copy2(source, dest)
    return dest


def exchange(a, b):
    require(a.is_dir() and b.is_dir() and not a.is_symlink() and not b.is_symlink(), "Invalid asset roots")
    require(a.stat().st_dev == b.stat().st_dev, "Atomic exchange needs one volume")
    require(hasattr(LIB, "renamex_np"), "This switch requires macOS renamex_np")
    if LIB.renamex_np(os.fsencode(a), os.fsencode(b), RENAME_SWAP):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def fragments(directory):
    combined = {}
    for owner, expected in FRAGMENTS.items():
        assets = read(directory / f"manifest.d/{owner}.json")["assets"]
        require({k: v["path"] for k, v in assets.items()} == expected, f"Wrong asset keys or paths for {owner}")
        for item in assets.values():
            require((directory / item["path"]).stat().st_size == item["bytes"], f"Wrong length {item['path']}")
        combined.update(assets)
    require(combined["warriorArmor"]["bodySha256"] == sha(directory / "warrior_body.glb"), "Stale armor fit")
    return combined


def snapshot(bundle):
    source = TRAINER / "art/next"
    dest = bundle / "assets"
    fragments(source)
    (dest / "manifest.d").mkdir(parents=True)
    for owner, assets in FRAGMENTS.items():
        for name in [f"manifest.d/{owner}.json", *assets.values()]:
            clone(source / name, dest / name)
    fragments(dest)
    for name, digest in inventory(dest).items():
        require(sha(source / name) == digest, f"Asset changed during snapshot {name}")
    print(dest)


def validated(bundle, token):
    receipt = bundle / "check.json"
    if token:
        require(sha(receipt) == token, "Check receipt digest differs")
    checked = read(receipt)
    require(checked["complete"] and checked["slots"] == 17 and checked["motion"]["summary"]["plants"] > 0,
            "Full check.mjs receipt required")
    if token:
        summary = checked["motion"]["summary"]
        require(checked["tracks"]["warriorClips"]["clips"] >= 45 and checked["tracks"]["warriorLocomotion"]["clips"] >= 24,
                "Incomplete animation set")
        require(max(summary[k] for k in ("combatBallDrift", "gaitBallDrift", "chargeUniformTravelDrift")) < .005,
                "Foot plant regression")
    require(inventory(bundle / "assets") == checked["files"], "Bundle differs from verified files")
    assets = fragments(bundle / "assets")
    for asset in assets.values():
        asset["sha256"] = checked["files"][asset["path"]]
    return assets, checked["files"]


def switch(bundle, path, record, token):
    assets, verified = validated(bundle, token)
    require(path.resolve() == path and record.resolve() == record, "Unexpected symlink in exchange path")
    before = inventory(path)
    manifest = read(path / "manifest.json")
    old = manifest["assets"]
    filenames = {a["path"] for a in assets.values()}
    require(not any(v.get("path") in filenames for k, v in old.items() if k not in assets), "Unrelated asset path collision")
    old.update(assets)
    other = record / "other"
    other.mkdir(parents=True)
    for file in path.iterdir():
        if file.name in filenames or file.name == "manifest.json":
            continue
        if file.is_dir():
            shutil.copytree(file, other / file.name, copy_function=clone)
        else:
            clone(file, other / file.name)
    for file in filenames:
        clone(bundle / "assets" / file, other / file)
    write(other / "manifest.json", manifest)
    after = inventory(other)
    expected = {**before, **{k: verified[k] for k in filenames}, "manifest.json": after["manifest.json"]}
    require(after == expected and read(other / "manifest.json") == manifest, "Prepared assets failed verification")
    require(inventory(bundle / "assets") == verified and read(bundle / "check.json")["files"] == verified,
            "Candidate changed during preparation")
    write(record / "transaction.json", dict(before=before, after=after, destination=str(path), receipt=sha(bundle / "check.json")))
    require(inventory(path) == before, "Destination changed during preparation")
    exchange(path, other)
    if inventory(path) != after or inventory(other) != before:
        exchange(path, other)
        raise SystemExit("Exchange verification failed, restored original")
    print(f"Verified seven files and one merged manifest at {path}. Prior directory at {other}")


def restore(path, record):
    state = read(record / "transaction.json")
    other = record / "other"
    require(str(path) == state["destination"], "Unexpected rollback destination")
    require(inventory(path) == state["after"], "Destination changed since switch, preserving newer work")
    require(inventory(other) == state["before"], "Saved directory changed")
    exchange(path, other)
    require(inventory(path) == state["before"] and inventory(other) == state["after"], "Rollback verification failed")
    print(f"Verified exact restore at {path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["snapshot", "preview", "restore-preview", "install", "restore"])
    parser.add_argument("name")
    parser.add_argument("argument", nargs="?")
    args = parser.parse_args()
    require(re.fullmatch(r"[A-Za-z0-9_-]+", args.name), "Use a plain candidate name")
    bundle = WORK / args.name
    require(bundle.resolve() == bundle and not (bundle / "assets").is_symlink(), "Invalid bundle root")
    if args.action == "snapshot":
        return snapshot(bundle)
    private = args.action in ("preview", "restore-preview")
    path = bundle / "dist/assets" if private else PUBLIC
    record = bundle / ("preview-transaction" if private else "install-transaction")
    if args.action.startswith("restore"):
        return restore(path, record)
    if private:
        require(args.argument, "Supply a frozen source dist")
        source = Path(args.argument).resolve()
        require((source / "index.html").is_file() and (source / "assets/manifest.json").is_file(), "Invalid frozen build")
        require(not path.parent.exists() or not any(path.parent.iterdir()), "Use a fresh private build directory")
        shutil.copytree(source, path.parent, copy_function=clone, dirs_exist_ok=True)
        path.parent.chmod(0o755)
        path.chmod(0o755)
    else:
        require(args.argument and re.fullmatch(r"[a-f0-9]{64}", args.argument), "Supply the approved full check.json SHA-256")
    switch(bundle, path, record, None if private else args.argument)


if __name__ == "__main__":
    main()
