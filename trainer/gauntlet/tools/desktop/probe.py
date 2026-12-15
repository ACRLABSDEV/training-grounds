import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import freeze
import publish

TRAINER = HERE.parents[2]
ROUND = TRAINER / "gauntlet/rounds/r5"
OUT = ROUND / "desktop"
SANDBOX = "/usr/bin/sandbox-exec"
SCRIPTS = {
    "main.cjs": "ece178ca38a461110bc6482f902a6255695da69aa94122156fe1ec3d9eccecb2",
    "preload.cjs": "16b915c188b6530b1350fe2697a73199cdaa1d199c5b4e1c185b66a639c84403",
    "shortcuts.cjs": "b99352a323d16c4a99934d04146e0dc99cce867b3f38447f6606fd3d9bf31790",
}


def source(name, sha):
    freeze.require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", name), "invalid freeze name")
    root = freeze.directory(ROUND / name, [ROUND])
    record = publish.receipt(root, sha)
    scripts = {k.removeprefix("app/electron/"): v for k, v in record["inputs"].items()
               if k.startswith("app/electron/")}
    freeze.require(scripts == SCRIPTS, "launcher changed, inspect it before extending the window adapter")
    return root


def policy(private):
    return ('(version 1)(allow default)'
            '(deny network* (remote ip "*:*") (local ip "*:*"))'
            '(deny file-write*)'
            f'(allow file-write* (subpath {json.dumps(str(private))}) (literal "/dev/null"))')


def prepare(root, sha, private):
    freeze.require(sys.platform == "darwin", "this probe requires macOS")
    record, exe = publish.preview_files(TRAINER, root, sha, private)
    fixture = private / "app"
    for name, expected in SCRIPTS.items():
        freeze.require(freeze.digest(freeze.plain(fixture / "electron" / name)) == expected,
                       "unexpected archived launcher")
    folders = ["home", "appData", "userData", "sessionData", "cache", "temp", "logs", "crashDumps"]
    for folder in folders:
        (private / folder).mkdir(mode=0o700)
    env = {
        "PATH": "/usr/bin:/bin",
        "LANG": "en_US.UTF-8",
        "HOME": str(private / "home"),
        "CFFIXED_USER_HOME": str(private / "home"),
        "XDG_CACHE_HOME": str(private / "cache"),
        "TMPDIR": str(private / "temp") + "/",
        "UV_THREADPOOL_SIZE": "4",
        "DESKTOP_PROBE": str(private),
    }
    switches = [
        "--headless", "--no-startup-window", "--no-first-run", "--no-default-browser-check",
        "--disable-background-networking", "--disable-component-update", "--disable-sync",
        "--host-resolver-rules=MAP * ~NOTFOUND", "--no-proxy-server", "--disable-notifications",
        "--disable-breakpad", "--disable-crash-reporter", "--use-mock-keychain",
        "--password-store=basic", "--mute-audio", "--enable-sandbox",
        "--disable-features=MediaRouter,OptimizationHints,NetworkTimeServiceQuerying,PreconnectToSearch",
        "--user-data-dir=" + str(private / "userData"),
        "--disk-cache-dir=" + str(private / "cache"),
    ]
    guard = [SANDBOX, "-p", policy(private)]
    subprocess.run(guard + ["/usr/bin/true"], env=env, cwd=private, check=True, timeout=5)
    node = subprocess.check_output(guard + ["node", "-p", "process.execPath"],
                                   cwd=TRAINER, text=True, timeout=10).strip()
    freeze.require(Path(node).is_absolute() and Path(node).is_file(), "installed Node required")
    entry = HERE / "renderer.cjs"
    for file in [entry, HERE / "session.cjs"]:
        subprocess.run(guard + [node, "--check", str(freeze.plain(file))],
                       env=env, check=True, timeout=10, cwd=private)
    metadata = {
        "freeze": root.name,
        "sha256": sha,
        "abi": record["abi"],
        "profileCapturedAt": record["profileCapturedAt"],
        "files": len(record["outputs"]) - 1,
        "electron": freeze.read_json(fixture / "node_modules/electron/package.json")["version"],
        "launcher": SCRIPTS,
        "probe": {file.name: freeze.digest(file) for file in [Path(__file__), entry, HERE / "session.cjs"]},
        "policy": "deny IP sockets and writes outside private temporary directory except /dev/null",
    }
    freeze.write_json(private / "verified.json", metadata)
    return metadata, guard + [str(exe), *switches, str(entry)], env, node


def run(root, sha, launch):
    OUT.mkdir(exist_ok=True, mode=0o700)
    freeze.directory(OUT, [ROUND])
    with tempfile.TemporaryDirectory(dir=OUT, prefix="p-") as work:
        private = Path(work)
        metadata, command, env, node = prepare(root, sha, private)
        result = {"preflight": metadata, "launched": False}
        if not launch:
            contract = freeze.plain(HERE / "contract.cjs")
            metadata["probe"][contract.name] = freeze.digest(contract)
            result["contract"] = json.loads(subprocess.check_output(
                [SANDBOX, "-p", policy(private), node, str(contract)],
                cwd=private, env=env, stdin=subprocess.DEVNULL, timeout=10))
            return result
        freeze.require(os.environ.get("GAUNTLET_DIST") == str(root / "dist"),
                       "set GAUNTLET_DIST to the pinned freeze dist")
        result["launched"] = True
        try:
            child = subprocess.run(command, cwd=private, env=env, stdin=subprocess.DEVNULL,
                                   capture_output=True, timeout=145)
            result["exitCode"] = child.returncode
            if child.stderr:
                result["stderr"] = {
                    "bytes": len(child.stderr),
                    "sha256": hashlib.sha256(child.stderr).hexdigest(),
                    "diagnostics": [line[:320] for line in child.stderr.decode(errors="replace").splitlines()
                                    if re.search(r"FATAL|sandbox|denied|Operation not permitted|failed to initialize", line, re.I)
                                    and "/Users/" not in line and "://" not in line][-6:],
                }
        except subprocess.TimeoutExpired:
            result["timeout"] = True
        report = private / "evidence.json"
        if report.is_file():
            result["renderer"] = freeze.read_json(freeze.plain(report))
        result["passed"] = result.get("exitCode") == 0 and result.get("renderer", {}).get("passed") is True
        return result


def main():
    parser = argparse.ArgumentParser(description="Verify a pinned private desktop fixture. No Electron launch by default.")
    parser.add_argument("name")
    parser.add_argument("sha")
    parser.add_argument("--renderer", action="store_true", help="run the no-window offline renderer")
    options = parser.parse_args()
    os.umask(0o077)
    root = source(options.name, options.sha)
    result = run(root, options.sha, options.renderer)
    prefix = options.name + ("-renderer-" if options.renderer else "-preflight-")
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", prefix=prefix, dir=OUT, delete=False) as stream:
        json.dump(result, stream, indent=2, allow_nan=False)
        stream.write("\n")
        print(Path(stream.name).relative_to(TRAINER), flush=True)
    if options.renderer and not result["passed"]:
        raise SystemExit("renderer evidence incomplete or failed")


if __name__ == "__main__":
    main()
