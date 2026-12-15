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
import offline
import probe
from freeze import digest, plain, read_json, require, write_json


TRIAL = "trial09"
PIN = "853c7f8b1493910a459f917fa6cc1e73cc0c4bcc5cf07eed5e6b930c776aec06"
OBSERVERS = [HERE.parent / "pacing" / name for name in
             ("benchmark.cjs", "observer.cjs", "route.cjs", "metrics.cjs")]
TIMEOUT = {"smoke": 120, "full": 520}
DISPLAY = {"width": 1728, "height": 1117, "scale": 2}
REMOVE = {"headless", "no-startup-window", "mute-audio"}


def validate(name, pin, mode, native, launch):
    require(name == TRIAL and pin == PIN, "foreground benchmark requires reviewed trial09")
    require(mode in TIMEOUT and native, "select --mode smoke or full and --native-display")
    if launch:
        require(os.environ.get("GAUNTLET_RESERVED") == "1" and os.environ.get("GAUNTLET_RESERVATION_REPORT"),
                "a lead-only exclusive benchmark reservation is required")
        report = Path(os.environ["GAUNTLET_RESERVATION_REPORT"]).absolute()
        require(report.is_relative_to(probe.ROUND), "expected a local R5 reservation report")
        state = read_json(plain(report))
        require(state.get("status") == "running" and state["start"]["queue"]["reserved_slots"] == 2,
                "two running reservation slots required")
    return probe.source(name, pin)


def prepare(root, pin, private, mode, diagnostic=None):
    info, original, env = offline.prepare(root, pin, private)
    node = subprocess.check_output([probe.SANDBOX, "-p", probe.policy(private), "node", "-p", "process.execPath"],
                                   cwd=probe.TRAINER, text=True, timeout=10).strip()
    guard = [probe.SANDBOX, "-p", probe.policy(private), node]
    entry = plain(HERE / "foreground.cjs")
    observers = [file for file in OBSERVERS if file.exists()]
    info.update(mode="foreground-offline", scenario=mode, display=DISPLAY, timeout=TIMEOUT[mode],
                requiredSwitches=[name for name in offline.REQUIRED if name not in REMOVE],
                observer=observers == OBSERVERS, audio="WebContents muted", reservationRequired=True)
    if diagnostic is not None:
        require(mode == "smoke", "diagnostic mode is separate from the full benchmark")
        source = plain(probe.ROUND / "render/native.js")
        require(digest(source) == diagnostic, "diagnostic SHA-256 mismatch")
        script = private / "diagnostic.cjs"
        script.write_text('require("electron").contextBridge.executeInMainWorld({func: () => {\n'
                          'if (location.href !== "trainer://local/index.html") return;\n'
                          + source.read_text() + "\n}});\n")
        info["diagnostic"] = {"source": diagnostic, "preload": digest(script)}
        subprocess.run(guard + ["--check", str(script)], cwd=private, env=env, check=True, timeout=10)
    for file in [plain(HERE / "foreground.py"), entry, *observers]:
        info["probe"][file.name] = digest(plain(file))
        if file.suffix == ".cjs":
            subprocess.run(guard + ["--check", str(file)], cwd=private, env=env, check=True, timeout=10)
    require(original[-1] == str(HERE / "offline.cjs"), "unexpected detached entry")
    command = [arg for arg in original[:-1] if arg not in {"--" + name for name in REMOVE}] + [str(entry)]
    flags = {arg.split("=", 1)[0] for arg in command[1:-1]}
    require("--enable-sandbox" in flags and not flags.intersection({
        "--no-sandbox", "--disable-gpu", "--disable-gpu-sandbox", "--headless", "--mute-audio",
        "--force-device-scale-factor", "--disable-frame-rate-limit", "--disable-gpu-vsync",
        "--remote-debugging-port", "--remote-debugging-pipe", "--inspect", "--no-startup-window",
    }), "invalid native benchmark settings")
    write_json(private / "verified.json", info)
    return info, command, env


def execute(root, pin, mode, launch, diagnostic=None):
    probe.OUT.mkdir(exist_ok=True, mode=0o700)
    probe.freeze.directory(probe.OUT, [probe.ROUND])
    with tempfile.TemporaryDirectory(dir=probe.OUT, prefix="p-") as work:
        private = Path(work)
        info, command, env = prepare(root, pin, private, mode, diagnostic)
        result = {"preflight": info, "launched": False}
        if not launch:
            return result
        require(info["observer"], "missing benchmark observer")
        env["GAUNTLET_RESERVED"] = "1"
        result.update(launched=True, reservation=Path(os.environ["GAUNTLET_RESERVATION_REPORT"]).name)
        try:
            child = subprocess.run(command, cwd=private, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                                   timeout=TIMEOUT[mode] + 12)
            result["exitCode"] = child.returncode
            if child.stderr:
                result["diagnostics"] = [line[:250] for line in child.stderr.decode(errors="replace").splitlines()
                                         if re.search(r"FATAL|sandbox|denied|Operation not permitted|failed", line, re.I)
                                         and "/Users/" not in line and "://" not in line][-6:]
        except subprocess.TimeoutExpired:
            result["timeout"] = True
        for key in ("native", "benchmark", "diagnostic"):
            file = private / (key + ".json")
            if file.is_file():
                result[key] = read_json(plain(file))
        status = result.get("native", {})
        evidence = result.get("benchmark", {})
        result["passed"] = (result.get("exitCode") == 0 and status.get("passed") is True
                            and status.get("sandboxed") is True and status.get("blocked") == []
                            and status.get("nativeWindows") == 1 and status.get("navigations") == 1
                            and status.get("verifiedDimensions") is True and status.get("muted") is True
                            and ("diagnostic" in result) == bool(diagnostic)
                            and evidence.get("passed") is True and evidence.get("mode") == mode)
        return result


def main():
    parser = argparse.ArgumentParser(description="Preflight trial09. Only the lead can run a reserved native benchmark.")
    parser.add_argument("name")
    parser.add_argument("pin")
    parser.add_argument("--mode", choices=TIMEOUT, required=True)
    parser.add_argument("--native-display", action="store_true")
    parser.add_argument("--launch", action="store_true")
    parser.add_argument("--diagnostic", metavar="SHA256")
    args = parser.parse_args()
    os.umask(0o077)
    root = validate(args.name, args.pin, args.mode, args.native_display, args.launch)
    data = execute(root, args.pin, args.mode, args.launch, args.diagnostic)
    label = "diagnostic" if args.diagnostic else args.mode
    prefix = TRIAL + "-native-" + label + ("-" if args.launch else "-check-")
    with tempfile.NamedTemporaryFile(mode="w", prefix=prefix, suffix=".json", dir=probe.OUT, delete=False) as output:
        json.dump(data, output, indent=2, allow_nan=False)
        output.write("\n")
        print(Path(output.name).relative_to(probe.TRAINER), flush=True)
    if args.launch and not data["passed"]:
        raise SystemExit("native benchmark incomplete or failed")


if __name__ == "__main__":
    main()
