import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import probe
from freeze import digest, plain, read_json, require, write_json


REQUIRED = [
    "headless", "no-startup-window", "no-first-run", "no-default-browser-check", "enable-sandbox",
    "disable-background-networking", "disable-component-update", "disable-sync", "no-proxy-server",
    "disable-notifications", "disable-breakpad", "disable-crash-reporter", "use-mock-keychain",
    "disable-domain-reliability", "metrics-recording-only", "disable-pings", "disable-quic",
    "disable-component-extensions-with-background-pages", "disable-default-apps", "disable-extensions",
    "dns-prefetch-disable", "disable-spell-checking", "mute-audio",
]
FEATURES = [
    "MediaRouter", "OptimizationHints", "NetworkTimeServiceQuerying", "PreconnectToSearch",
    "AutofillServerCommunication", "CertificateTransparencyComponentUpdater", "DialMediaRouteProvider",
]


def prepare(root, pin, private):
    info, _, env, node = probe.prepare(root, pin, private)
    record = probe.publish.receipt(root, pin)
    exe = probe.publish.launcher(private, record).resolve()
    guard = [probe.SANDBOX, "-p", probe.policy(private), node]
    paths = [name[5:] for name in record["outputs"] if name.startswith("dist/")]
    for name in paths:
        if name.endswith(".js"):
            bundle = plain(private / "app/dist" / name).read_text()
            require(not re.search(r"\b(?:RTCPeerConnection|WebTransport|WebSocket|EventSource|sendBeacon)\b", bundle),
                    "review newly present network API before running")
    info.update(mode="detached-offline", inventory=paths, requiredSwitches=REQUIRED,
                policy="OS network and write restrictions for Node preflight only. Electron uses native sandbox, offline session, pinned resource allowlist and no debug listeners.")
    files = ("offline.py", "offline.cjs", "network.cjs", "contract.cjs")
    for name in files:
        file = plain(HERE / name)
        info["probe"][name] = digest(file)
        if name.endswith(".cjs"):
            subprocess.run(guard + ["--check", str(file)], cwd=private, env=env, check=True, timeout=10)
    write_json(private / "verified.json", info)
    for key, script in [("rules", "network.cjs"), ("contract", "contract.cjs")]:
        info[key] = json.loads(subprocess.check_output(
            guard + [str(HERE / script)], cwd=private, env=env, stdin=subprocess.DEVNULL, timeout=10))
    command = [
        str(exe), *("--" + name for name in REQUIRED),
        "--host-resolver-rules=MAP * ~NOTFOUND", "--password-store=basic",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--disable-features=" + ",".join(FEATURES),
        "--user-data-dir=" + str(private / "userData"),
        "--disk-cache-dir=" + str(private / "cache"),
        str(HERE / "offline.cjs"),
    ]
    require(not any("no-sandbox" in arg or "remote-debugging" in arg or "inspect" in arg for arg in command),
            "unexpected Electron flags")
    return info, command, env


def run(root, pin, renderer):
    probe.OUT.mkdir(exist_ok=True, mode=0o700)
    probe.freeze.directory(probe.OUT, [probe.ROUND])
    with tempfile.TemporaryDirectory(dir=probe.OUT, prefix="p-") as work:
        private = Path(work)
        info, command, env = prepare(root, pin, private)
        result = {"preflight": info, "launched": renderer}
        if not renderer:
            return result
        require(os.environ.get("GAUNTLET_DIST") == str(root / "dist"),
                "set GAUNTLET_DIST to the verified freeze dist")
        try:
            run = subprocess.run(command, cwd=private, env=env, stdin=subprocess.DEVNULL,
                                 capture_output=True, timeout=145)
            result["exitCode"] = run.returncode
            if run.stderr:
                result["diagnostics"] = [line[:320] for line in run.stderr.decode(errors="replace").splitlines()
                                         if re.search(r"FATAL|sandbox|denied|Operation not permitted|failed", line, re.I)
                                         and "/Users/" not in line and "://" not in line][-6:]
        except subprocess.TimeoutExpired:
            result["timeout"] = True
        for key, name in [("renderer", "evidence.json"), ("network", "network.json")]:
            if (private / name).is_file():
                result[key] = read_json(plain(private / name))
        status = result.get("network", {})
        result["passed"] = (result.get("exitCode") == 0 and result.get("renderer", {}).get("passed") is True
                            and status.get("guarded") is True and status.get("activeBeforeLoad") is True
                            and status.get("sandboxed") is True and status.get("blocked") == []
                            and status.get("views") == 1 and status.get("navigations") == 1
                            and status.get("nativeWindows") == 0 and sum(status.get("requests", {}).values()) > 0)
        return result


def main():
    parser = argparse.ArgumentParser(description="Check a detached offline fixture. Electron stays off by default.")
    parser.add_argument("name")
    parser.add_argument("pin")
    parser.add_argument("--renderer", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = probe.source(args.name, args.pin)
    data = run(root, args.pin, args.renderer)
    prefix = args.name + ("-detached-" if args.renderer else "-offline-check-")
    with tempfile.NamedTemporaryFile(mode="w", prefix=prefix, suffix=".json", dir=probe.OUT, delete=False) as output:
        json.dump(data, output, indent=2, allow_nan=False)
        output.write("\n")
        print(Path(output.name).relative_to(probe.TRAINER), flush=True)
    if args.renderer and not data["passed"]:
        raise SystemExit("detached renderer failed or missing isolation evidence")


if __name__ == "__main__":
    main()
