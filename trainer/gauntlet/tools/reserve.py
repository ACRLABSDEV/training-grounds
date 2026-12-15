import argparse
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
import fcntl
import json
import math
import os
from pathlib import Path
import runpy
import signal
import subprocess
import sys
import tempfile
import time


QUEUE = runpy.run_path(str(Path(__file__).with_name("queue.py")))
LOCKS = QUEUE["LOCKS"]
SLOTS = ("job-0", "job-1")
cancelled = 0
waiting = False


def interrupt(number, frame):
    global cancelled
    cancelled = number
    if waiting:
        raise InterruptedError


def expire(number, frame):
    raise TimeoutError


@contextmanager
def bound(seconds):
    global waiting
    try:
        waiting = True
        if cancelled:
            raise InterruptedError
        signal.setitimer(signal.ITIMER_REAL, seconds)
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        waiting = False


def snapshot(slots):
    now = datetime.now(timezone.utc)
    busy = 0
    owned = 0
    for name in SLOTS:
        try:
            with (LOCKS / name).open("rb") as slot:
                fcntl.flock(slot, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except FileNotFoundError:
            continue
        except BlockingIOError:
            busy += 1
            if name in slots and os.path.samestat(os.fstat(slots[name]), (LOCKS / name).stat()):
                owned += 1
    queue = {"running": busy - owned, "reserved_slots": owned, "locked_slots": busy}
    for label, prefix in (("builder", "turn-"), ("critic", "critic-")):
        queue[label + "_waiting_groups"] = sum(
            QUEUE["waiting_since"](prefix + group) is not None for group in QUEUE["GROUPS"]
        )
    return {"utc": now.isoformat(), "unix_ms": int(now.timestamp() * 1000),
            "loadavg": list(os.getloadavg()), "logical_cpus": os.cpu_count(), "queue": queue}


def save(path, report):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        json.dump(report, stream, indent=2, sort_keys=True)
        stream.write("\n")
    os.replace(stream.name, path)


def stop_group(child):
    for sig in (signal.SIGTERM, signal.SIGKILL):
        child.poll()
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            return True
        except PermissionError:
            pass
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            child.poll()
            try:
                os.killpg(child.pid, 0)
            except ProcessLookupError:
                return True
            except PermissionError:
                pass
            time.sleep(0.05)
    return False


def launch(args, slots, report):
    env = dict(os.environ, GAUNTLET_RESERVED="1", GAUNTLET_RESERVATION_REPORT=str(args.report))
    started = time.monotonic()
    child = subprocess.Popen(args.command, env=env, start_new_session=True,
                             pass_fds=tuple(slots.values()))
    try:
        with bound(args.timeout):
            code = child.wait()
        return ("ok" if code == 0 else "failed"), code if code >= 0 else 128 - code
    except TimeoutError:
        return "timeout", 124
    finally:
        report["group_cleared"] = stop_group(child)
        report["duration_s"] = round(time.monotonic() - started, 3)


def reserve(args, stack, slots, report):
    started = time.monotonic_ns()
    try:
        with bound(args.wait_timeout):
            QUEUE["lock"](stack, "priority-entry", fcntl.LOCK_SH)
            QUEUE["lock"](stack, "entry")
            for name in SLOTS:
                slots[name] = QUEUE["lock"](stack, name)
                QUEUE["record"](slots[name], os.getpid(), started, time.monotonic_ns())
    except TimeoutError:
        return "drain_timeout", 124
    finally:
        report["wait_s"] = round((time.monotonic_ns() - started) / 10**9, 3)
    report["start"] = snapshot(slots)
    if report["start"]["queue"]["reserved_slots"] != 2:
        return "isolation_failed", 70
    report["status"] = "running"
    save(args.report, report)
    if cancelled:
        raise InterruptedError
    return launch(args, slots, report)


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--timeout", type=float, default=300)
    parser.add_argument("--wait-timeout", type=float, default=180)
    parser.add_argument("--report", type=Path, required=True)
    if "--" not in argv or argv.index("--") == len(argv) - 1:
        parser.error("provide -- COMMAND [ARG ...]")
    split = argv.index("--")
    args = parser.parse_args(argv[:split])
    args.command = argv[split + 1:]
    args.report = args.report.absolute()
    if any(not math.isfinite(s) or s <= 0 for s in (args.timeout, args.wait_timeout)):
        parser.error("timeouts must be positive and finite")
    if os.environ.get("GAUNTLET_RESERVED") == "1" or args.report.resolve().is_relative_to(LOCKS.resolve()):
        parser.error("nested reservations and reports inside the lock directory are unsupported")
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupt)
    signal.signal(signal.SIGALRM, expire)
    LOCKS.mkdir(parents=True, exist_ok=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        try:
            QUEUE["lock"](stack, "benchmark", QUEUE["NOWAIT"])
        except BlockingIOError:
            print("A benchmark reservation already exists.", file=sys.stderr)
            return 75
        slots = {}
        report = {"before": snapshot(slots), "status": "draining",
                  "timeout_s": args.timeout, "wait_timeout_s": args.wait_timeout}
        save(args.report, report)
        try:
            status, code = reserve(args, stack, slots, report)
        except InterruptedError:
            status, code = "interrupted", 128 + cancelled
        except OSError as error:
            status, code = "launch_error", 127 if isinstance(error, FileNotFoundError) else 126
        report["end"] = snapshot(slots)
        report["slots_held"] = all(report.get(key, {}).get("queue", {}).get("reserved_slots") == 2
                                   for key in ("start", "end"))
        if report.get("group_cleared") is False or (code == 0 and not report["slots_held"]):
            status, code = "isolation_failed", 70
        report.update(status=status, exit_code=code)
        save(args.report, report)
        return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
