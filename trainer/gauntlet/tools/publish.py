import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import freeze
from freeze import digest, plain, read_json, require, write_json
from publish_slots import ACTIVE, ART, ASSETS, DIST, ENGINE, PKG, PROFILE
from publish_slots import activate, inventory, local, locked, rollback, transaction


PAIR = tuple(freeze.ABI4)
LAUNCHER = ("app/package.json", "app/pnpm-lock.yaml", "app/electron/main.cjs")
MOVEMENT = {"Q": "TURNLEFT", "E": "TURNRIGHT", "A": "STRAFELEFT", "D": "STRAFERIGHT"}


def pin(value):
    require(re.fullmatch(r"[0-9a-f]{64}", value), "supply the full reviewed SHA-256 of freeze.json")
    return value


def receipt(root, sha):
    data = plain(root / "freeze.json").read_bytes()
    require(hashlib.sha256(data).hexdigest() == pin(sha), "freeze.json SHA-256 mismatch")
    record = json.loads(data, object_pairs_hook=freeze.unique)
    require(record["schema"] == 1 and record["abi"] == 5 and record["developmentOnly"] is False,
            "release requires ABI 5 and a production freeze")
    art = record["art"]
    require(art["frame"] == "next" and art["locomotion"] is True, "next rig and locomotion required")
    return record


def launcher(trainer, record):
    inputs = record["inputs"]
    for name in LAUNCHER:
        require(digest(plain(trainer / name)) == inputs[name], f"launcher input changed: {name}")
    electron = {name.removeprefix("app/electron/"): sha for name, sha in inputs.items()
                if name.startswith("app/electron/")}
    require(inventory(trainer / "app/electron") == electron, "Electron launcher differs")
    package = read_json(trainer / "app/package.json")
    require(package["main"] == "electron/main.cjs" and package["scripts"]["app"] == "electron .",
            "unexpected app launch command")
    module = trainer / "app/node_modules/electron"
    version = read_json(module / "package.json")["version"]
    lock = (trainer / "app/pnpm-lock.yaml").read_text()
    require(re.search(r"(?m)^      electron:\n        specifier: [^\n]+\n        version: "
                      + re.escape(version) + "$", lock), "installed Electron version differs from lock")
    binary = (module / "path.txt").read_text().strip()
    require(binary in {"Electron.app/Contents/MacOS/Electron", "electron"}, "unexpected Electron path")
    exe = module / "dist" / binary
    require(exe.is_file() and os.access(exe, os.X_OK), "local Electron executable unavailable")
    return exe


def sources(trainer, record):
    inputs = record["inputs"]
    names = {k for k in inputs if k.startswith(("app/", "contracts/"))
             and ".test." not in k and k not in freeze.TEST_INPUTS}
    for name in sorted(names | {"profile/profile.json"}):
        require(all(freeze.FILE.fullmatch(part) for part in name.split("/")), "invalid source path")
        require(digest(plain(trainer / name)) == inputs[name], f"source changed since freeze: {name}")
    for folder in ("app/src", "contracts"):
        for path in (trainer / folder).rglob("*"):
            if path.suffix in freeze.SOURCE and ".test." not in path.name:
                require(path.relative_to(trainer).as_posix() in names, f"source added: {path.name}")


def archived(archive, name, expected):
    item = archive.getmember(name)
    require(item.isfile(), "non-file in source archive")
    data = archive.extractfile(item).read()
    require(hashlib.sha256(data).hexdigest() == expected, f"archive mismatch: {name}")
    return data


def engine_archive(root, record, sync):
    inputs, outputs, pkg = record["inputs"], record["outputs"], record["engine"]
    pair = {name: outputs[f"dist/engine/{name}"] for name in PAIR}
    require(pair == {name: inputs[f"{pkg}/{name}"] for name in PAIR}, "engine input mismatch")
    with tarfile.open(plain(root / "source.tgz"), "r:gz") as archive:
        for name in launcher_files(record):
            archived(archive, name, inputs[name])
        proof = json.loads(archived(archive, "engine-build.json", inputs[str(Path(pkg).parent / "engine-build.json")]),
                           object_pairs_hook=freeze.unique)
        require(proof["abi"] == 5 and proof["sha256"] == pair and proof["inputs"].items() <= inputs.items(),
                "archived engine proof mismatch")
        if not sync:
            return {}
        require(proof.get("companions") == {name: inputs[f"{pkg}/{name}"] for name in freeze.ENGINE_PACKAGE},
                "unverified engine package companions")
        return {name: archived(archive, f"engine-package/{name}", inputs[f"{pkg}/{name}"])
                for name in freeze.ENGINE_PACKAGE}


def fragment_sources(record):
    selected = {}
    for base in [ART, *record["overlays"]]:
        for name in record["inputs"]:
            if name.startswith(f"{base}/manifest.d/"):
                if (name == f"{ART}/manifest.d/sound.json" and record["inputs"][name] == freeze.SOUND_PROOF_SHA
                        and not any(f"dist/assets/{f}" in record["outputs"] for f in freeze.SOUND_PROOF.values())):
                    continue
                line = Path(name).stem
                require(freeze.FILE.fullmatch(line) and name == f"{base}/manifest.d/{line}.json",
                        "invalid fragment path")
                selected[line] = base
    require(freeze.RIG.keys() <= selected.keys() and len({selected[k] for k in freeze.RIG}) == 1,
            "all warrior fragments must share one rig")
    return {f"manifest.d/{line}.json": f"{base}/manifest.d/{line}.json" for line, base in selected.items()}


def fragments(root, record):
    result = {}
    rows = read_json(plain(root / "dist/assets/manifest.json"))["assets"]
    with tarfile.open(plain(root / "source.tgz"), "r:gz") as archive:
        for name, source in fragment_sources(record).items():
            data = archived(archive, source, record["inputs"][source])
            values = json.loads(data, object_pairs_hook=freeze.unique)["assets"]
            line = Path(name).stem
            if line in freeze.RIG:
                require(values.keys() == freeze.RIG[line], f"incomplete rig fragment: {name}")
            for key, value in values.items():
                row = rows[key]
                require(({"bytes": row["bytes"], "sha256": row["sha256"]} | value) == row,
                        f"mixed art metadata: {key}")
            result[name] = data
    return result


def runtime(dist, record):
    inputs, outputs = record["inputs"], record["outputs"]
    profile = plain(dist / "profile/profile.json")
    require(inputs["profile/profile.json"] == outputs["dist/profile/profile.json"]
            and freeze.check_profile(profile) == record["profileCapturedAt"], "profile stamp or hash mismatch")
    player = read_json(profile)
    gear = player["gear"]["trainer"]
    binds = [row for row in player["binds"] if row["key"] in MOVEMENT]
    require(player["talents"]["trainer"]["origin"] == "saved" and player["talents"]["saved"]["spec"] == "fury"
            and len(gear) == len({row["slot"] for row in gear}) == 17 and all(row["origin"] == "worn" for row in gear)
            and len(binds) == len(MOVEMENT) and {row["key"]: row["command"] for row in binds} == MOVEMENT,
            "saved Fury gear, talents and confirmed movement required")
    assets = read_json(plain(dist / "assets/manifest.json"))["assets"]
    warrior = set().union(*freeze.RIG.values())
    required = warrior | {"target", "yard", "horizon"}
    require(required <= assets.keys() and len(assets) == record["art"]["assets"], "incomplete scene")
    require(assets["skeleton"]["sha256"] == freeze.FRAME["next"]
            and assets["warriorRig"]["sha256"] == freeze.RIG_MODEL["next"]
            and len(assets["skeleton"]["bones"]) == 74
            and assets["warriorArmor"]["bodySha256"] == assets["warriorBody"]["sha256"],
            "warrior frame or armor mismatch")
    files = {"manifest.json": outputs["dist/assets/manifest.json"]}
    for key, row in assets.items():
        name, sha = row["path"], row["sha256"]
        require(freeze.FILE.fullmatch(name) and name not in files, "invalid asset path")
        require(outputs[f"dist/assets/{name}"] == sha and plain(dist / "assets" / name).stat().st_size == row["bytes"],
                f"asset mismatch: {name}")
        if key in required:
            require(any(inputs.get(f"{base}/{name}") == sha for base in record["overlays"]),
                    f"missing staged overlay for {key}")
        files[name] = sha
    require(all(entry["sidecar"] in files for entry in assets.values() if "sidecar" in entry),
            "missing asset sidecar")
    return files


def check(trainer, root, sha, sync=False, sync_art=False, initial=True):
    record = receipt(root, sha)
    require(freeze.verify(root) == record, "receipt changed during verification")
    launcher(trainer, record)
    if initial:
        sources(trainer, record)
    companions = engine_archive(root, record, sync)
    assets = runtime(root / "dist", record)
    parts = fragments(root, record) if sync_art else {}
    if sync_art:
        current = inventory(trainer / ART)
        allowed = assets.keys() | parts.keys()
        if isinstance(current, dict) and current.get("manifest.d/sound.json") == freeze.SOUND_PROOF_SHA:
            allowed.update(["manifest.d/sound.json", *freeze.SOUND_PROOF.values()])
        require(current is None or (isinstance(current, dict) and current.keys() <= allowed),
                "unknown files in art/out, omit --sync-art to leave that directory untouched")
    return record, assets, companions, parts


def copy_file(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    require(not dest.exists() and not dest.is_symlink(), "destination already exists")
    shutil.copyfile(plain(source), dest)


def retain(trainer, source, sha, record):
    package = local(trainer / "frozen" / pin(sha))
    if not package.exists():
        staged = Path(tempfile.mkdtemp(dir=package.parent, prefix="package-"))
        for name in ["freeze.json", *record["outputs"]]:
            require(all(freeze.FILE.fullmatch(part) for part in name.split("/")), "invalid output path")
            copy_file(source / name, staged / name)
        require(receipt(staged, sha) == freeze.verify(staged) == record, "retained package mismatch")
        for path in staged.rglob("*"):
            path.chmod(0o500 if path.is_dir() else 0o400)
        staged.rename(package)
    else:
        require(receipt(package, sha) == freeze.verify(package) == record, "retained package mismatch")
    return package


def expected_files(record, assets, sync, sync_art):
    dist = {name.removeprefix("dist/"): sha for name, sha in record["outputs"].items()
            if name.startswith("dist/")}
    engine = {name: dist[f"engine/{name}"] for name in PAIR}
    expected = {ASSETS: assets, ENGINE: engine, PROFILE: dist["profile/profile.json"], DIST: dist}
    if sync:
        pkg = record["engine"]
        expected[PKG] = engine | {name: record["inputs"][f"{pkg}/{name}"] for name in freeze.ENGINE_PACKAGE}
    if sync_art:
        expected[ART] = assets | {name: record["inputs"][src] for name, src in fragment_sources(record).items()}
    return expected


def verify(trainer, sha=None):
    active = read_json(plain(trainer / ACTIVE))
    require(sha is None or active["sha256"] == pin(sha), "another release is installed")
    sha, sync = pin(active["sha256"]), active["syncEngine"]
    package = local(trainer / "frozen" / sha)
    record = receipt(package, sha)
    exe = launcher(trainer, record)
    assets = runtime(trainer / DIST, record)
    for name, files in expected_files(record, assets, sync, active["syncArt"]).items():
        require(inventory(trainer / name) == files, f"installed files changed: {name}")
    print(f"Verified {sha}, ABI 5, {len(assets) - 1} assets, profile {record['profileCapturedAt']}.", flush=True)
    return exe


def install(trainer, source, sha, sync=False, sync_art=False, initial=True):
    record, assets, companions, parts = check(trainer, source, sha, sync, sync_art, initial)
    package = retain(trainer, source, sha, record)
    root = transaction(trainer)
    expected = {}
    directories = {DIST: "dist", ASSETS: "dist/assets", ART: "dist/assets", ENGINE: "dist/engine", PKG: "dist/engine"}
    for slot, files in expected_files(record, assets, sync, sync_art).items():
        if inventory(trainer / slot) == files:
            continue
        expected[slot] = files
        if slot == PROFILE:
            copy_file(package / "dist/profile/profile.json", root / slot)
            continue
        extra = {PKG: companions, ART: parts}.get(slot, {})
        for name in files:
            dest = root / slot / name
            if name in extra:
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(extra[name])
            else:
                copy_file(package / directories[slot] / name, dest)
    (root / ACTIVE).parent.mkdir()
    write_json(root / ACTIVE, {"sha256": sha, "syncEngine": sync, "syncArt": sync_art, "transaction": root.name})
    expected[ACTIVE] = digest(root / ACTIVE)

    def validate():
        if initial:
            sources(trainer, record)
        verify(trainer, sha)

    activate(trainer, root, expected, validate)


def launch_env():
    env = os.environ.copy()
    for key in ("TRAINER_DEV_URL", "ELECTRON_RUN_AS_NODE", "ELECTRON_OVERRIDE_DIST_PATH", "NODE_OPTIONS"):
        env.pop(key, None)
    return env


def play(trainer, sha):
    subprocess.run([verify(trainer, sha), "."], cwd=trainer / "app", env=launch_env(), check=True)


def launcher_files(record):
    files = set(LAUNCHER) | {k for k in record["inputs"] if k.startswith("app/electron/")}
    require(all(freeze.FILE.fullmatch(part) for k in files for part in k.split("/")), "invalid launcher path")
    return sorted(files)


def preview_files(trainer, root, sha, private):
    require(local(private).is_dir() and not any(private.iterdir()), "an empty private directory is required")
    record = receipt(root, sha)
    require(freeze.verify(root) == record, "receipt changed during verification")
    engine_archive(root, record, False)
    with tarfile.open(plain(root / "source.tgz"), "r:gz") as archive:
        for name in launcher_files(record):
            data = archived(archive, name, record["inputs"][name])
            dest = private / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open("xb") as stream:
                stream.write(data)
    (private / "app/node_modules").symlink_to(trainer / "app/node_modules", target_is_directory=True)
    exe = launcher(private, record).resolve()
    dist = {k[5:]: v for k, v in record["outputs"].items() if k.startswith("dist/")}
    for name in dist:
        require(all(freeze.FILE.fullmatch(part) for part in name.split("/")), "invalid dist path")
        copy_file(root / "dist" / name, private / DIST / name)
    require(inventory(private / DIST) == dist, "preview package changed during preparation")
    runtime(private / DIST, record)
    return record, exe


def preview(trainer, root, sha, prepare_only):
    with tempfile.TemporaryDirectory(prefix="fury-preview-") as directory:
        private = Path(directory).resolve()
        record, exe = preview_files(trainer, root, sha, private)
        data, cache, temp = private / "user-data", private / "cache", private / "tmp"
        for path in (data, cache, temp):
            path.mkdir(mode=0o700)
        env = dict(launch_env(), HOME=str(private), CFFIXED_USER_HOME=str(private), TMPDIR=str(temp),
                   XDG_CONFIG_HOME=str(data), XDG_CACHE_HOME=str(cache))
        command = [exe, f"--user-data-dir={data}", f"--disk-cache-dir={cache}",
                   "--disable-background-networking", "--disable-component-update", "."]
        print(f"Prepared private preview {sha}, ABI 5, {record['art']['assets']} assets, "
              f"profile {record['profileCapturedAt']}. Preview settings are temporary.", flush=True)
        if not prepare_only:
            subprocess.run(command, cwd=private / "app", env=env, check=True)


def rebuild(trainer, overlays, from_art_out):
    root = transaction(trainer)
    capture = freeze.Capture(root / "capture")
    if not (overlays or from_art_out) and local(trainer / ACTIVE).exists():
        sha = pin(read_json(plain(trainer / ACTIVE))["sha256"])
        package = local(trainer / "frozen" / sha)
        record = receipt(package, sha)
        require(record == freeze.verify(package), "retained art package mismatch")
        assets = runtime(package / "dist", record)
        for name in assets:
            copy_file(package / "dist/assets" / name, root / ASSETS / name)
        require(inventory(root / ASSETS) == assets, "rebuild art mismatch")
    else:
        art = [freeze.directory(path, [freeze.ROUND, trainer / "art/next"]) for path in overlays]
        freeze.stage_art(capture, art, root / ASSETS)
    capture.copy(trainer / "profile/profile.json", root / PROFILE)
    freeze.check_profile(root / PROFILE)
    env = dict(os.environ, CARGO_NET_OFFLINE="true", WASM_PACK_NO_UPDATE_CHECK="1",
               TRAINER_PKG_DIR=os.path.relpath(root / PKG, trainer / "engine-wasm"))
    subprocess.run(["./engine-wasm/build.sh", "--", "--offline", "--locked"],
                   cwd=trainer, env=env, check=True)
    for name in PAIR:
        copy_file(root / PKG / name, root / ENGINE / name)
    for name in freeze.ENGINE_PACKAGE:
        plain(root / PKG / name)
    capture.check()
    expected = {name: inventory(root / name) for name in (PKG, ASSETS, ENGINE, PROFILE)}

    def validate():
        for name, files in expected.items():
            require(inventory(trainer / name) == files, f"local rebuild mismatch: {name}")

    activate(trainer, root, expected, validate)
    print("Local package and public inputs ready. Run pnpm -C app build for a development dist.")
    print("A source build changes release files. Use restore with the reviewed SHA-256 to return to them.")


def main():
    parser = argparse.ArgumentParser(prog="./integrate.sh", description="Local Fury trainer releases")
    commands = parser.add_subparsers(dest="action", required=True)
    command = commands.add_parser("preview", help="open a verified checkpoint privately, without installing")
    command.add_argument("name", help="freeze name under gauntlet/rounds/r5")
    command.add_argument("sha", help="reviewed SHA-256 of freeze.json")
    command.add_argument("--prepare-only", action="store_true", help="check the private package without opening Electron")
    for action, help_text in (
        ("check", "verify an R5 freeze and local inputs without installing"),
        ("install", "retain and install the verified R5 freeze"),
        ("restore", "reinstall a retained package after local development"),
    ):
        command = commands.add_parser(action, help=help_text)
        if action != "restore":
            command.add_argument("name", help="freeze name under gauntlet/rounds/r5")
        command.add_argument("sha", help="reviewed SHA-256 of freeze.json")
        command.add_argument("--sync-engine", action="store_true", help="include engine-wasm/pkg for Node tests")
        command.add_argument("--sync-art", action="store_true", help="include art/out and selected fragments")
    for action in ("verify", "play"):
        command = commands.add_parser(action, help=f"{action} the installed version")
        command.add_argument("sha", nargs="?", help="expected SHA-256 of freeze.json")
    commands.add_parser("rollback", help="restore displaced originals").add_argument("transaction")
    command = commands.add_parser("rebuild", help="rebuild local WASM and refresh development inputs")
    command.add_argument("--from-art-out", action="store_true", help="use local art in place of retained release art")
    command.add_argument("--overlay", type=Path, action="append", default=[], help="staged art with manifest.d")
    args = parser.parse_args()
    trainer = freeze.TRAINER
    if args.action == "preview":
        preview(trainer, freeze.destination(args.name), args.sha, args.prepare_only)
        return
    if args.action == "check":
        record, assets, _, _ = check(trainer, freeze.destination(args.name), args.sha, args.sync_engine, args.sync_art)
        print(f"Checked {args.sha}, {len(assets)-1} assets, profile {record['profileCapturedAt']}.")
        return
    if args.action in {"verify", "play"}:
        require(local(trainer / ACTIVE).is_file(),
                "no release installed. Use ./integrate.sh preview NAME SHA to try a local checkpoint.")
    with locked(trainer):
        if args.action == "install":
            install(trainer, freeze.destination(args.name), args.sha, args.sync_engine, args.sync_art)
        elif args.action == "restore":
            install(trainer, trainer / "frozen" / pin(args.sha), args.sha,
                    args.sync_engine, args.sync_art, initial=False)
        elif args.action == "verify":
            verify(trainer, args.sha)
        elif args.action == "play":
            play(trainer, args.sha)
        elif args.action == "rollback":
            rollback(trainer, args.transaction)
        elif args.action == "rebuild":
            rebuild(trainer, args.overlay, args.from_art_out)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, IndexError, OSError, tarfile.TarError,
            subprocess.CalledProcessError) as error:
        sys.exit(f"integrate: {error}")
