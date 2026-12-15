import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile


TRAINER = Path(__file__).resolve().parents[2]
ROUND = TRAINER / "gauntlet/rounds/r5"
ART = TRAINER / "art/out"
ENGINE = TRAINER / "engine-wasm/pkg"
ENGINE_PACKAGE = ("package.json", "forever_trainer_engine.d.ts", "forever_trainer_engine_bg.wasm.d.ts")
ABI4 = {
    "forever_trainer_engine.js": "7b6555e4fbe37e618f859e9c821d1ef5abbf2d99f98cbc9025b3aba71a606532",
    "forever_trainer_engine_bg.wasm": "d78647d883d07d78ddd1461ce2c9947c3bfe51fcc879c6a77c99962ec69c4be4",
}
FRAME = {
    "current": "291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65",
    "next": "5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af",
}
RIG_MODEL = {
    "current": "fa77fd09a5e42a28b3eaf74c4c641f6ca68d2952160addfadbc64e050b4124f2",
    "next": "c2ca822a6b84287c57656610a86eace4f7785b00279711ef3a5b830fc076f742",
}
RIG = {
    "skeleton": {"skeleton", "warriorRig"},
    "body": {"warriorBody"},
    "armor": {"warriorArmor", "weapons"},
    "clips": {"warriorClips"},
    "locomotion": {"warriorLocomotion"},
}
SOUND_PROOF_SHA = "83f56603f44821dfc01f51bf66cc48b8eec345d8d86c214ea05cdfccd53da107"
SOUND_PROOF = {
    "soundMix": "sound-mix.wav",
    "soundMixEvents": "sound-mix.json",
    "soundFight": "sound-fight.wav",
    "soundFightEvents": "sound-fight.json",
    "soundIsolated": "sound-isolated.wav",
    "soundIsolatedEvents": "sound-isolated.json",
    "soundQuiz": "sound-quiz.wav",
    "soundQuizEvents": "sound-quiz.json",
    "soundStress": "sound-stress.wav",
    "soundStressEvents": "sound-stress.json",
    "soundComparison": "sound-proof.jpg",
}
FILE = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*")
SOURCE = {".ts", ".tsx", ".css", ".js", ".jsx", ".mjs", ".cjs", ".json", ".svg"}
TEST_INPUTS = ("app/public/profile/profile.sample.json", "engine-wasm/src/analysis/recorded-test.json")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def relative(path):
    return os.path.relpath(path, TRAINER)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON key")
    return obj


def read_json(path):
    return json.loads(path.read_bytes(), object_pairs_hook=unique)


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, sort_keys=True, allow_nan=False) + "\n")


def plain(path):
    require(path.resolve() == path and path.is_file(), f"missing or linked file {relative(path)}")
    return path


def directory(path, allowed):
    path = Path(os.path.abspath(path))
    require(any(path.is_relative_to(root) for root in allowed), "input outside permitted staging area")
    require(path.resolve() == path and path.is_dir(), "input directory missing or linked")
    return path


def destination(name):
    require(all(FILE.fullmatch(part) for part in name.split("/")), "invalid freeze name")
    path = ROUND / name
    require(path.resolve() == path, "linked output path")
    for parent in path.parents:
        if parent == ROUND:
            break
        require(not (parent / "freeze.json").exists(), "cannot write inside an existing freeze")
    return path


def sources():
    for name in ("index.html", "package.json", "pnpm-lock.yaml", "tsconfig.json", "vite.config.ts"):
        yield TRAINER / "app" / name
    for name in ("app/src", "app/electron", "contracts"):
        for path in sorted((TRAINER / name).rglob("*")):
            if path.suffix in SOURCE and all(FILE.fullmatch(p) for p in path.relative_to(TRAINER).parts):
                yield path
    for name in TEST_INPUTS:
        yield TRAINER / name
    yield TRAINER / "profile/profile.json"
    yield Path(__file__).resolve()


class Capture:
    def __init__(self, work):
        self.work = work
        self.hashes = {}
        self.trees = {}

    def copy(self, path, dest=None):
        dest = dest or self.work / relative(path)
        plain(path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        require(not dest.exists(), f"duplicate destination {dest.name}")
        shutil.copyfile(path, dest)
        self.hashes[relative(path)] = digest(dest)
        return dest

    def tree(self, files):
        paths = list(files())
        self.trees[files] = paths
        return paths

    def check(self):
        for files, previous in self.trees.items():
            require(list(files()) == previous, "input file set changed during capture")
        for name, expected in self.hashes.items():
            path = Path(os.path.abspath(TRAINER / name))
            require(digest(plain(path)) == expected, f"input changed during capture: {name}")


def check_profile(path):
    profile = read_json(path)
    character = profile["character"]
    require(profile["schema"] == 1 and profile["capturedAt"]
            and (character["race"], character["class"], character["level"]) == ("Troll", "Warrior", 60)
            and profile["talents"]["trainer"]["string"] and profile["gear"]["trainer"]
            and profile["client"] and profile["stancePages"], "invalid trainer profile")
    for key, kind in (("binds", list), ("slots", dict), ("macros", dict), ("bars", list)):
        require(isinstance(profile[key], kind) and profile[key], f"missing profile {key}")
    return profile["capturedAt"]


def check_test_inputs(work):
    sample, recorded = (read_json(work / name) for name in TEST_INPUTS)
    require(sample["schema"] == 1 and not sample["capturedAt"] and not sample["bankCapturedAt"],
            "expected a synthetic test profile without capture timestamps")
    require(recorded.keys() == {"config", "seed", "pull", "inputs"} and recorded["inputs"]
            and not (recorded["config"].keys() & {"character", "binds", "macros", "slots", "hud"}),
            "expected the recorded analysis fixture only")


def engine_package(capture, pkg, record):
    dest = capture.work / "engine-package"
    for name in ENGINE_PACKAGE:
        capture.copy(pkg / name, dest / name)
    if "companions" in record:
        actual = {name: capture.hashes[relative(pkg / name)] for name in ENGINE_PACKAGE}
        require(record["companions"] == actual, "engine package digest mismatch")
    package = read_json(dest / "package.json")
    require(package["name"] == "forever-trainer-engine" and package["type"] == "module"
            and package["main"] == "forever_trainer_engine.js" and package["types"] == ENGINE_PACKAGE[1],
            "wrong engine package metadata")
    wrapper = (dest / ENGINE_PACKAGE[1]).read_text()
    binary = (dest / ENGINE_PACKAGE[2]).read_text()
    require("export function engine_abi()" in wrapper and "motion(" in wrapper
            and "export const engine_abi:" in binary and "export const session_motion:" in binary,
            "missing ABI 5 engine declarations")


def engine_inputs(capture, pkg, dest, development):
    pair = {name: digest(capture.copy(pkg / name, dest / name)) for name in ABI4}
    if development:
        require(pair == ABI4, "development mode requires the known ABI 4 package")
        return 4
    contract = (capture.work / "contracts/engine.ts").read_text()
    version = re.search(r"export const ENGINE_ABI\s*=\s*(\d+)", contract)
    require(version and int(version[1]) == 5, "expected trainer engine ABI 5 contract")
    proof = pkg.parent / "engine-build.json"
    require(proof.is_file(), "missing engine-build.json above pkg. Use --engine gauntlet/rounds/r5/bridge/pkg")
    record = read_json(capture.copy(proof, capture.work / "engine-build.json"))
    require(record["abi"] == 5 and record["sha256"] == pair, "engine ABI or JS/WASM digest mismatch")
    inputs = record["inputs"]
    minimum = {"contracts/engine.ts", "engine-wasm/src/lib.rs", "../src/live.rs", "../src/sim.rs",
               "engine-wasm/Cargo.toml", "engine-wasm/Cargo.lock", "../Cargo.toml"}
    require(minimum <= inputs.keys(), "incomplete engine input list")
    for name, expected in inputs.items():
        require(name in minimum or re.fullmatch(
            r"(?:\.\./(?:src|data)|engine-wasm/src)/(?:[\w-]+/)*[\w.-]+\.(?:rs|json)", name),
            "unrecognized engine input")
        path = Path(os.path.abspath(TRAINER / name))
        require(capture.hashes.get(name, expected) == expected and digest(plain(path)) == expected,
                f"rebuild engine after changes to {name}")
        capture.hashes[name] = expected
    engine_package(capture, pkg, record)
    return record["abi"]


def fragment_files(root):
    folder = root / "manifest.d"
    if root == ART and not folder.exists() and not folder.is_symlink():
        return []
    files = sorted(directory(folder, [root]).glob("*.json"))
    require(root == ART or files, f"empty manifest.d in {relative(root)}")
    return files


def select_assets(capture, overlays):
    manifest = read_json(capture.copy(ART / "manifest.json"))
    fragments = {}
    for root in [ART, *overlays]:
        files = capture.tree(lambda root=root: fragment_files(root))
        lines = {file.stem for file in files}
        if root != ART and lines & RIG.keys() - {"locomotion"}:
            require(RIG.keys() <= lines, f"incomplete staged rig in {relative(root)}")
        for file in files:
            line = file.stem
            require(FILE.fullmatch(line), "invalid fragment name")
            require(line not in fragments or fragments[line][0] == ART, f"conflicting overlays for {line}")
            assets = read_json(capture.copy(file))["assets"]
            require(isinstance(assets, dict) and assets, f"empty fragment {line}")
            if file == ART / "manifest.d/sound.json" and capture.hashes[relative(file)] == SOUND_PROOF_SHA:
                require({key: row["path"] for key, row in assets.items()} == SOUND_PROOF, "unexpected sound proof")
                for key, name in SOUND_PROOF.items():
                    if manifest["assets"].get(key, {}).get("path") == name:
                        del manifest["assets"][key]
                continue
            if line in RIG:
                require(assets.keys() == RIG[line], f"unexpected {line} assets")
            if line == "environment":
                require({"yard", "horizon"} <= assets.keys(), "incomplete environment")
            fragments[line] = root, assets
    assets = manifest["assets"]
    owners = {}
    for line, (root, entries) in fragments.items():
        for key, entry in entries.items():
            require(key not in owners, f"duplicate fragment asset {key}")
            require(all(key not in keys or line == owner for owner, keys in RIG.items()), f"unexpected owner of {key}")
            owners[key] = root
            assets[key] = entry
    required = {"warriorRig", "warriorBody", "warriorArmor", "warriorClips", "weapons", "skeleton",
                "target", "yard", "horizon"}
    if "warriorLocomotion" in assets:
        required.add("warriorLocomotion")
    require(required <= owners.keys(), "required scene fragments missing")
    paths = {}
    for key, entry in assets.items():
        name = entry["path"]
        require(FILE.fullmatch(name) and Path(name).suffix in {
            ".glb", ".json", ".wav", ".jpg", ".png", ".hdr", ".ktx2", ".bin", ".exr"
        } and name != "manifest.json", f"invalid asset path for {key}")
        require(name not in paths, f"duplicate asset path {name}")
        paths[name] = owners.get(key, ART) / name
    for entry in assets.values():
        if "sidecar" in entry:
            side = paths.get(entry["sidecar"])
            require(side and side.parent == paths[entry["path"]].parent, "missing or mixed sidecar")
    return manifest, paths


def bind_pose(stream, doc, entry, skeleton):
    (skin,) = doc["skins"]
    nodes, joints = doc["nodes"], skin["joints"]
    names = {i: nodes[i]["name"] for i in joints}
    parents = {names[c]: names[i] for i in joints for c in nodes[i].get("children", []) if c in names}
    expected = {b["name"]: b["parent"] for b in skeleton["bones"]}
    require(len(joints) == len(set(names.values())) == len(entry["bones"]) == 74
            and set(entry["bones"]) == set(names.values()) == expected.keys()
            and all(parents.get(name) == parent for name, parent in expected.items()),
            f"joint mismatch in {entry['path']}")
    accessor = doc["accessors"][skin["inverseBindMatrices"]]
    view = doc["bufferViews"][accessor["bufferView"]]
    require(accessor["componentType"] == 5126 and accessor["type"] == "MAT4"
            and accessor["count"] == 74 and view.get("byteStride", 64) == 64, "invalid inverse bind data")
    stream.seek(view.get("byteOffset", 0) + accessor.get("byteOffset", 0), 1)
    return {names[i]: (stream.read(64), *(nodes[i].get(k) for k in ("rotation", "translation", "scale", "matrix")))
            for i in joints}


def glb(path, entry, skeleton=None):
    with path.open("rb") as stream:
        magic, version, size, length, chunk = struct.unpack("<4sIII4s", stream.read(20))
        require((magic, version, size, chunk) == (b"glTF", 2, path.stat().st_size, b"JSON")
                and length <= size - 28, f"invalid GLB header in {path.name}")
        doc = json.loads(stream.read(length), object_pairs_hook=unique)
        binary, chunk = struct.unpack("<I4s", stream.read(8))
        require(chunk == b"BIN\0" and binary == size - 28 - length and len(doc["buffers"]) == 1
                and 0 <= binary - doc["buffers"][0]["byteLength"] <= 3
                and all("uri" not in x for x in doc["buffers"] + doc.get("images", [])),
                f"missing or external GLB data in {path.name}")
        clips = doc.get("animations", [])
        times = entry.get("clipsSeconds", {})
        require(len(clips) == len(times) and {clip["name"] for clip in clips} == times.keys(),
                f"clip names mismatch in {path.name}")
        for clip in clips:
            duration = max(doc["accessors"][sampler["input"]]["max"][0] for sampler in clip["samplers"])
            require(abs(duration - times[clip["name"]]) < 1e-4, f"clip duration mismatch in {path.name}")
        if skeleton:
            return bind_pose(stream, doc, entry, skeleton)


def rig_frame(assets, paths):
    frame = next((name for name, sha in FRAME.items() if sha == assets["skeleton"]["sha256"]), None)
    require(frame and RIG_MODEL[frame] == assets["warriorRig"]["sha256"], "unrecognized skeleton or rig")
    if frame == "next":
        keys = set.union(*RIG.values())
        require(keys <= assets.keys() and len({paths[assets[key]["path"]].parent for key in keys}) == 1,
                "next rig requires all five fragments from one directory")
    return frame


def stage_art(capture, overlays, dest):
    manifest, paths = select_assets(capture, overlays)
    assets = manifest["assets"]
    for key, entry in assets.items():
        name = entry["path"]
        path = capture.copy(paths[name], dest / name)
        size = path.stat().st_size
        sha = capture.hashes[relative(paths[name])]
        if path.suffix == ".glb" or key == "skeleton":
            require(entry.get("bytes") == size, f"wrong byte count for {name}")
        require(size and entry.get("bytes", size) == size and entry.get("sha256", sha) == sha,
                f"asset mismatch for {name}")
        entry.update(bytes=size, sha256=sha)
    frame = rig_frame(assets, paths)
    info = assets["skeleton"]
    skeleton = read_json(dest / info["path"])
    require(len(info["bones"]) == len(skeleton["bones"]) == 74
            and set(info["bones"]) == {bone["name"] for bone in skeleton["bones"]}
            and info["height"] == skeleton["height"] and len(info["sockets"]) == 6
            and info["sockets"] == skeleton["sockets"], "inconsistent skeleton metadata")
    require(assets["warriorArmor"]["bodySha256"] == assets["warriorBody"]["sha256"],
            "armor fitted to another body")
    rig = assets["warriorRig"]
    reference = glb(dest / rig["path"], rig, skeleton)
    for key, entry in assets.items():
        path = dest / entry["path"]
        require(entry.get("skeletonSha256", info["sha256"]) == info["sha256"], f"wrong frame for {key}")
        if key in {"warriorClips", "warriorLocomotion"}:
            require(entry["clips"] and entry["clips"].keys() == entry["clipsSeconds"].keys(),
                    f"incomplete clip metadata for {key}")
        if key in {"warriorBody", "warriorArmor", "warriorClips", "warriorLocomotion"}:
            require(glb(path, entry, skeleton) == reference, f"mixed rig bind pose for {key}")
        elif path.suffix == ".glb" and key != "warriorRig":
            glb(path, entry)
    write_json(dest / "manifest.json", manifest)
    return {"frame": frame, "locomotion": "warriorLocomotion" in assets, "assets": len(assets)}


BUILD = """
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build, version } from 'vite';
const [dist, abi] = process.argv.slice(1);
const js = pathToFileURL(dist + '/engine/forever_trainer_engine.js');
const wasm = await import(js);
await wasm.default({ module_or_path: readFileSync(new URL('forever_trainer_engine_bg.wasm', js)) });
assert.equal(wasm.engine_abi?.() ?? 4, Number(abi), 'incompatible engine ABI');
const session = new wasm.Session(wasm.default_config('Troll'), 42, 'manual');
try {
  if (abi !== '4') {
    session.motion(JSON.stringify({forward: 1, strafe: 0, turn: 0}));
    session.advance(0.05);
    const frame = JSON.parse(session.snapshot());
    assert(frame.actors.some(a => a.id === 'player') && frame.actors.some(a => a.id === 'target'));
  }
  assert.equal(JSON.parse(session.snapshot()).phase, 'prepull');
} finally {
  session.free();
}
await build({configLoader: 'native', publicDir: false, envDir: false, cacheDir: '../vite-cache',
             logLevel: 'error', build: {outDir: dist, emptyOutDir: false, copyPublicDir: false}});
console.log(JSON.stringify({node: process.version, vite: version, engine: wasm.engine_version()}));
"""


def compile_app(work, dist, abi):
    app = work / "app"
    (app / "node_modules").symlink_to(TRAINER / "app/node_modules", target_is_directory=True)
    env = {key: os.environ[key] for key in ("PATH", "RAYON_NUM_THREADS", "UV_THREADPOOL_SIZE") if key in os.environ}
    result = subprocess.run(
        ["node", "--input-type=module", "-e", BUILD, str(dist), str(abi)],
        cwd=app, env=env, stdout=subprocess.PIPE, text=True, check=True,
    )
    require((dist / "index.html").is_file() and any((dist / "assets").glob("index-*.js")),
            "missing Vite entry point")
    return json.loads(result.stdout.splitlines()[-1])


def archive(work, output):
    with gzip.GzipFile(filename="", fileobj=output, mode="wb", mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w") as tar:
            for path in sorted(work.rglob("*")):
                if not path.is_file() or path == work / "profile/profile.json":
                    continue
                info = tarfile.TarInfo(path.relative_to(work).as_posix())
                info.size = path.stat().st_size
                with plain(path).open("rb") as src:
                    tar.addfile(info, src)


def output_hashes(root):
    dist = root / "dist"
    files = {"source.tgz": digest(plain(root / "source.tgz"))}
    for path in sorted(dist.rglob("*")):
        require(not path.is_symlink(), "links forbidden in frozen dist")
        if not path.is_dir():
            files[path.relative_to(root).as_posix()] = digest(plain(path))
    require("dist/index.html" in files, "missing dist")
    return files


def verify(root):
    record = read_json(plain(root / "freeze.json"))
    actual = output_hashes(root)
    expected = record["outputs"]
    for name in sorted(actual.keys() | expected.keys()):
        require(actual.get(name) == expected.get(name), f"freeze mismatch in {name}")
    return record


def freeze(root, overlays, pkg, development):
    require(not root.exists(), f"freeze destination already exists: {root.name}")
    root.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root.parent, prefix=".freezing-") as temporary:
        work = Path(temporary) / "source"
        ready = Path(temporary) / "ready"
        dist = ready / "dist"
        capture = Capture(work)
        for path in capture.tree(sources):
            capture.copy(path)
        profile = work / "profile/profile.json"
        captured = check_profile(profile)
        check_test_inputs(work)
        abi = engine_inputs(capture, pkg, dist / "engine", development)
        art = stage_art(capture, overlays, dist / "assets")
        capture.check()
        (dist / "profile").mkdir()
        shutil.copyfile(profile, dist / "profile/profile.json")
        with (ready / "source.tgz").open("xb") as output:
            archive(work, output)
        versions = compile_app(work, dist, abi)
        record = {
            "schema": 1, "abi": abi, "developmentOnly": development, "versions": versions,
            "profileCapturedAt": captured, "engine": relative(pkg), "art": art,
            "overlays": [relative(p) for p in overlays],
            "inputs": capture.hashes, "outputs": output_hashes(ready),
        }
        write_json(ready / "freeze.json", record)
        for path in ready.rglob("*"):
            path.chmod(0o555 if path.is_dir() else 0o444)
        require(not root.exists() and not root.is_symlink(), "destination appeared during build")
        ready.rename(root)
    return record


def main():
    parser = argparse.ArgumentParser(description="Create a private Round 5 trainer freeze through queue.py build")
    parser.add_argument("name", help="new directory relative to gauntlet/rounds/r5")
    parser.add_argument("--overlay", type=Path, action="append", default=[], help="staged art with manifest.d (repeatable)")
    parser.add_argument("--engine", type=Path, help="engine pkg directory with ../engine-build.json")
    parser.add_argument("--development-abi4", action="store_true", help="browser-only probe with the older engine")
    parser.add_argument("--verify", action="store_true", help="check an existing freeze without rebuilding")
    args = parser.parse_args()
    root = destination(args.name)
    if args.verify:
        require(not (args.overlay or args.engine or args.development_abi4), "--verify takes only a name")
        record = verify(root)
    else:
        pkg = directory(args.engine or ENGINE, [ROUND, ENGINE])
        overlays = [directory(path, [ROUND, TRAINER / "art/next"]) for path in args.overlay]
        record = freeze(root, overlays, pkg, args.development_abi4)
    if record["developmentOnly"]:
        print("DEVELOPMENT ONLY. ABI 4 does not support live movement. Do not evaluate this build.")
    print(f"ABI {record['abi']}, {record['art']}, {len(record['outputs'])} files. SHA256 {digest(root / 'freeze.json')}")
    print(f"GAUNTLET_DIST={root / 'dist'}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, IndexError, OSError, struct.error, subprocess.CalledProcessError) as error:
        sys.exit(f"freeze: {error}")
