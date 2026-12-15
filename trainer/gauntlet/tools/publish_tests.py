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
import publish
from freeze import digest, plain, read_json, require
from publish_slots import ART, PKG


SOURCES = ("app/", "contracts/")
TEST = re.compile(r"\.(test|spec)\.[cm]?[jt]sx?$")
MINIMUM = 46


def put(work, name, data):
    require(all(freeze.FILE.fullmatch(k) for k in name.split("/")), f"invalid input path {name}")
    target = work / name
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as stream:
        stream.write(data)


def source_files(record):
    inputs = record["inputs"]
    missing = set(freeze.TEST_INPUTS) - inputs.keys()
    require(not missing, f"freeze lacks test fixtures: {', '.join(sorted(missing))}")
    files = {k: v for k, v in inputs.items() if k.startswith(SOURCES) or k in freeze.TEST_INPUTS}
    tests = {k for k in files if k.startswith("app/") and TEST.search(k)}
    require(len(tests) >= MINIMUM, f"expected at least {MINIMUM} archived app test files, got {len(tests)}")
    return files, tests


def stage(source, sha, work):
    record = publish.receipt(source, sha)
    expected, tests = source_files(record)
    require(freeze.verify(source) == record, "freeze changed during verification")
    assets = publish.runtime(source / "dist", record)
    companions = publish.engine_archive(source, record, True)
    parts = publish.fragments(source, record)
    required = {"manifest.d/" + name + ".json" for name in (*freeze.RIG, "target", "environment")}
    require(required <= parts.keys(), "missing staged art fragments")
    with tarfile.open(plain(source / "source.tgz"), "r:gz") as archive:
        names = [name for name in archive.getnames() if name.startswith(SOURCES) or name in freeze.TEST_INPUTS]
        require(sorted(names) == sorted(expected), "source archive inventory mismatch")
        for name in names:
            put(work, name, publish.archived(archive, name, expected[name]))
    freeze.check_test_inputs(work)
    profile = "profile/profile.json"
    publish.copy_file(source / "dist" / profile, work / profile)
    expected[profile] = record["inputs"][profile]
    slots = publish.expected_files(record, assets, True, True)
    for folder, extra, base in ((ART, parts, "assets"), (PKG, companions, "engine")):
        for name, value in slots[folder].items():
            relative = f"{folder}/{name}"
            if name in extra:
                put(work, relative, extra[name])
            else:
                publish.copy_file(source / "dist" / base / name, work / relative)
            expected[relative] = value
    scene = read_json(work / ART / "manifest.json")["assets"]
    require({"warrior", "dummy_boss"} <= scene.keys(), "yard tests require both legacy models")
    for line, keys in freeze.RIG.items():
        for name in [f"manifest.d/{line}.json", *(scene[key]["path"] for key in keys)]:
            path = "art/next/" + name
            (work / path).parent.mkdir(parents=True, exist_ok=True)
            os.link(work / ART / name, work / path)
            expected[path] = slots[ART][name]
    return record, expected, tests


def dependencies(work, installed, link):
    app = work / "app"
    lock = app / "pnpm-lock.yaml"
    require(digest(plain(installed / ".pnpm/lock.yaml")) == digest(plain(lock)),
            "installed pnpm lock differs from the archived lock")
    package = read_json(app / "package.json")
    require(package["scripts"]["typecheck"] == "tsc --noEmit" and package["scripts"]["test"] == "vitest run",
            "archived package commands changed")
    importer = lock.read_text().split("\npackages:", 1)[0]
    versions = {}
    for name in package["dependencies"] | package["devDependencies"]:
        require(re.fullmatch(r"(?:@[\w.-]+/)?[\w-][\w.-]*", name), "invalid package name")
        dep = installed / name
        info = read_json(dep / "package.json")
        pattern = (r"(?m)^      '?" + re.escape(name) + r"'?:\n        specifier: [^\n]+\n        version: "
                   + re.escape(info["version"]) + r"(?:\(|$)")
        require(info["name"] == name and re.search(pattern, importer), f"installed dependency differs: {name}")
        versions[name] = info["version"]
        target = app / "node_modules" / name
        if link:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.symlink_to(dep, target_is_directory=True)
        require(target.is_symlink() and target.resolve() == dep.resolve(), f"dependency link changed: {name}")
    return versions


def verify(work, expected):
    actual = {}
    for folder, dirs, files in os.walk(work):
        base = Path(folder)
        if base == work / "app" and "node_modules" in dirs:
            dirs.remove("node_modules")
        require(not any((base / name).is_symlink() for name in dirs), "unexpected linked directory")
        for name in files:
            path = plain(base / name)
            actual[path.relative_to(work).as_posix()] = digest(path)
    drift = sorted(k for k in expected.keys() | actual.keys() if actual.get(k) != expected.get(k))
    require(not drift, f"private test inputs differ: {drift[:4]}")


def node_path(record):
    version = record["versions"]["node"]
    require(re.fullmatch(r"v\d+\.\d+\.\d+", version), "invalid Node version")
    found = shutil.which("node")
    require(found, "Node is not installed")
    node = Path(found)
    if node.resolve().name == "vp":
        node = node.parent.parent / "js_runtime/node" / version[1:] / "bin/node"
    node = node.resolve()
    require(node.name == "node" and node.is_file() and os.access(node, os.X_OK),
            f"cached Node {version} executable required")
    return str(node.parent) + os.pathsep + os.environ["PATH"]


def environment(work, record):
    env = {k: os.environ[k] for k in ("PATH", "UV_THREADPOOL_SIZE", "RAYON_NUM_THREADS", "GOMAXPROCS",
                                      "OMP_NUM_THREADS") if k in os.environ}
    home, temp = work.parent / "home", work.parent / "tmp"
    home.mkdir()
    temp.mkdir()
    return dict(env, PATH=node_path(record), HOME=str(home), TMPDIR=str(temp), XDG_CACHE_HOME=str(home / "cache"), CI="1",
                COREPACK_ENABLE_NETWORK="0", npm_config_offline="true", TRAINER_TEST_ENGINE=str(work / PKG),
                TRAINER_WASM_DIR=str(work / PKG), TARGET_GLB=str(work / ART / "target.glb"))


def results(work, tests, report):
    rows = report["testResults"]
    observed = {Path(row["name"]).relative_to(work).as_posix() for row in rows}
    require(len(rows) == len(tests) and observed == tests,
            f"Vitest file mismatch: {sorted(observed ^ tests)}")
    cases = [case for row in rows for case in row["assertionResults"]]
    require(all(row["status"] == "passed" and row["assertionResults"] for row in rows)
            and all(case["status"] == "passed" for case in cases)
            and report["success"] and len(cases) == report["numPassedTests"] == report["numTotalTests"]
            and not any(report[key] for key in ("numFailedTests", "numPendingTests", "numTodoTests")),
            "Vitest reported failed, empty, skipped or incomplete cases")
    print(f"Verified {len(rows)} test files and {len(cases)} passing cases, no skipped tests.", flush=True)


def vitest(work, env, tests, filters=()):
    output = work.parent / "results.json"
    args = ["node", "node_modules/vitest/vitest.mjs", "run", "--maxWorkers=2", "--no-color",
            "--reporter=default", "--reporter=json", f"--outputFile.json={output}", *filters]
    subprocess.run(args, cwd=work / "app", env=env, check=True)
    results(work, tests, read_json(plain(output)))


def run(action, source, sha):
    with tempfile.TemporaryDirectory(prefix="fury-check-") as temp:
        work = Path(temp).resolve() / "trainer"
        installed = freeze.TRAINER / "app/node_modules"
        record, expected, tests = stage(source, sha, work)
        versions = dependencies(work, installed, True)
        env = environment(work, record)
        node = subprocess.check_output(["node", "--version"], cwd=work / "app", env=env, text=True).strip()
        require(node == record["versions"]["node"] and versions["vite"] == record["versions"]["vite"],
                "Node or Vite differs from freeze")
        verify(work, expected)
        basis = hashlib.sha256(json.dumps(expected, sort_keys=True).encode()).hexdigest()
        print(json.dumps({
            "action": action, "freeze": sha, "archive": record["outputs"]["source.tgz"], "staged": basis,
            "testFiles": len(tests), "node": node, "tsc": versions["typescript"], "vitest": versions["vitest"],
            "vite": versions["vite"], "abi": record["abi"], "assets": record["art"]["assets"],
            "inputs": {k: expected[k] for k in ("app/pnpm-lock.yaml", "profile/profile.json", *freeze.TEST_INPUTS,
                                                ART + "/manifest.json", *(PKG + "/" + f for f in publish.PAIR))},
        }, sort_keys=True), flush=True)
        try:
            if action == "vitest":
                vitest(work, env, tests)
            elif action == "typecheck":
                subprocess.run(["node", "node_modules/typescript/bin/tsc", "--noEmit"],
                               cwd=work / "app", env=env, check=True)
        finally:
            verify(work, expected)
            require(dependencies(work, installed, False) == versions, "installed dependencies changed")
        print(f"Passed {action} for {sha}. Private inputs verified.", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Check a pinned R5 freeze in a private app directory")
    parser.add_argument("action", choices=("inspect", "typecheck", "vitest"))
    parser.add_argument("name", help="checkpoint under gauntlet/rounds/r5")
    parser.add_argument("sha", help="independently recorded SHA-256 of freeze.json")
    args = parser.parse_args()
    run(args.action, freeze.destination(args.name), args.sha)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError, tarfile.TarError, subprocess.CalledProcessError) as error:
        sys.exit(f"frozen tests: {error}")
