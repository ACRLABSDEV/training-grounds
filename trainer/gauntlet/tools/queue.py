from contextlib import ExitStack
import fcntl
import os
from pathlib import Path
import signal
import sys
import time


LOCKS = Path(__file__).resolve().parents[2] / ".runs" / "gauntlet-queue"
EXCLUSIVE = {"chrome", "rust", "blender"}
GROUPS = EXCLUSIVE | {"shared"}
CRITIC_LEAD_NS = 180 * 10**9
KINDS = EXCLUSIVE | {"test", "media", "build"}
THREAD_LIMITS = (
    "CARGO_BUILD_JOBS", "RAYON_NUM_THREADS", "RUST_TEST_THREADS", "GOMAXPROCS",
    "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS", "NUMEXPR_NUM_THREADS", "UV_THREADPOOL_SIZE",
)
NOWAIT = fcntl.LOCK_EX | fcntl.LOCK_NB


def lock(stack, name, mode=fcntl.LOCK_EX):
    fd = os.open(LOCKS / name, os.O_CREAT | os.O_RDWR, 0o600)
    stack.callback(os.close, fd)
    fcntl.flock(fd, mode)
    return fd


def record(fd, *values):
    os.ftruncate(fd, 0)
    os.write(fd, " ".join(map(str, values)).encode())


def take_slot(start):
    for name in ("job-0", "job-1"):
        with ExitStack() as slot:
            try:
                fd = lock(slot, name, NOWAIT)
            except BlockingIOError:
                continue
            record(fd, os.getpid(), start, time.monotonic_ns())
            os.set_inheritable(os.dup(fd), True)
            return True
    return False


def waiting_since(name):
    try:
        with (LOCKS / name).open("rb") as head:
            try:
                fcntl.flock(head, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                stamp = head.read(32)
                return int(stamp) if stamp.isdigit() else 0
    except FileNotFoundError:
        pass
    return None


def rank(name, stamp):
    critic = name.startswith("critic-")
    return (stamp - CRITIC_LEAD_NS if critic else stamp, critic, name)


def older_ready(head, start):
    for group in GROUPS:
        for name in ("critic-" + group, "turn-" + group):
            if name == head:
                continue
            stamp = waiting_since(name)
            if stamp is None or rank(name, stamp) >= rank(head, start):
                continue
            if not stamp and head.startswith("critic-") and name.startswith("turn-"):
                continue
            if group in EXCLUSIVE:
                with ExitStack() as probe:
                    try:
                        lock(probe, "priority-" + group, NOWAIT)
                        lock(probe, group, NOWAIT)
                    except BlockingIOError:
                        break
            return True
    return False


def request(kind, head, start):
    gate = head is None
    mode = fcntl.LOCK_EX if gate else NOWAIT
    mark = fcntl.LOCK_SH if gate else NOWAIT
    with ExitStack() as locks:
        if not gate:
            lock(locks, "priority-entry", NOWAIT)
            lock(locks, "entry", NOWAIT)
            if older_ready(head, start):
                return False
        if kind in EXCLUSIVE:
            lock(locks, "priority-" + kind, mark)
            resource = lock(locks, kind, mode)
        if gate:
            lock(locks, "priority-entry", mark)
            lock(locks, "entry", mode)
        while not take_slot(start):
            if not gate:
                return False
            time.sleep(0.1)
        if kind in EXCLUSIVE:
            os.set_inheritable(os.dup(resource), True)
        return True


def admit(kind, priority):
    group = kind if kind in EXCLUSIVE else "shared"
    start = time.monotonic_ns()
    head = None
    with ExitStack() as turn:
        if priority != "gate":
            head = ("critic-" if priority == "critic" else "turn-") + group
            record(lock(turn, head), start)
        while True:
            try:
                if request(kind, head, start):
                    return
            except BlockingIOError:
                pass
            time.sleep(0.15)


def status():
    from collections import Counter
    import json
    import subprocess

    opened, parents = {}, {}
    if LOCKS.is_dir():
        scan = subprocess.run(["lsof", "-nP", "-R", "-FpnR", "+d", LOCKS],
                              text=True, capture_output=True)
        if scan.returncode not in (0, 1) or scan.stderr:
            print("queue.py: unable to inspect locks", file=sys.stderr)
            return 1
        for field in scan.stdout.splitlines():
            if field.startswith("p"):
                pid = int(field[1:])
                opened[pid] = set()
            elif field.startswith("R"):
                parents[pid] = int(field[1:])
            elif field.startswith("n"):
                opened[pid].add(Path(field[1:]).name)
    running, waiting, kinds = {}, Counter(), Counter()
    for pid, files in opened.items():
        kind = next((k for k in EXCLUSIVE if files & {k, "turn-" + k, "critic-" + k}), "shared")
        slots = files & {"job-0", "job-1"}
        if slots:
            for slot in slots - opened.get(parents.get(pid), set()):
                owner = {"pid": pid, "kind": kind}
                stamps = (LOCKS / slot).read_bytes().split()
                if len(stamps) == 3 and stamps[0] == str(pid).encode() and all(s.isdigit() for s in stamps):
                    now = time.monotonic_ns()
                    owner["held_s"] = (now - int(stamps[2])) // 10**9
                    owner["elapsed_s"] = (now - int(stamps[1])) // 10**9
                running[slot] = owner
        elif files & (EXCLUSIVE | {"entry"}) or any(f.startswith(("turn-", "critic-")) for f in files):
            builder = any(f.startswith("turn-") for f in files)
            priority = any(f.startswith(("priority-", "critic-")) for f in files)
            waiting["builder" if builder else "priority" if priority else "legacy"] += 1
            kinds[kind] += 1
    heads = {}
    for group in GROUPS:
        stamp = waiting_since("turn-" + group)
        if stamp is not None:
            heads[group] = (time.monotonic_ns() - stamp) // 10**9 if stamp else None
    print(json.dumps({"running": running, "waiting": sum(waiting.values()), "builder_wait_s": heads,
                      "by_kind": kinds, "by_priority": waiting}, sort_keys=True))
    return 0


def main(args):
    if args == ["--status"]:
        return status()
    if len(args) < 3 or args[0] not in KINDS or args[1] != "--":
        print("usage: queue.py {chrome,rust,blender,test,media,build} -- COMMAND [ARG ...]\n"
              "       queue.py --status",
              file=sys.stderr)
        return 2
    kind, _, *command = args
    if signal.getsignal(signal.SIGINT) is signal.default_int_handler:
        signal.signal(signal.SIGINT, signal.SIG_DFL)
    LOCKS.mkdir(parents=True, exist_ok=True)
    admit(kind, os.environ.get("GAUNTLET_PRIORITY"))
    for key in THREAD_LIMITS:
        if os.environ.get(key) not in {"1", "2", "3", "4"}:
            os.environ[key] = "4"
    for name in ("SIGPIPE", "SIGXFZ", "SIGXFSZ"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), signal.SIG_DFL)
    try:
        os.execvp(command[0], command)
    except OSError as error:
        print(f"queue.py: {command[0]}: {error.strerror}", file=sys.stderr)
        return 127 if isinstance(error, FileNotFoundError) else 126


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
