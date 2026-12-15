from contextlib import contextmanager
import ctypes
import fcntl
import os
import re
import sys
import uuid

from freeze import digest, plain, read_json, require, write_json


PKG = "engine-wasm/pkg"
ART = "art/out"
ASSETS = "app/public/assets"
ENGINE = "app/public/engine"
PROFILE = "app/public/profile/profile.json"
ACTIVE = "frozen/active.json"
DIST = "app/dist"
ORDER = (PKG, ART, ASSETS, ENGINE, PROFILE, ACTIVE, DIST)


def local(path):
    require(path.resolve() == path and not path.is_symlink(), f"linked path {path.name}")
    return path


@contextmanager
def locked(trainer):
    store = local(trainer / "frozen")
    store.mkdir(exist_ok=True, mode=0o700)
    with local(store / ".publish.lock").open("a") as stream:
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("another install, verification or play session is active") from None
        yield


def inventory(path):
    if not local(path).exists():
        return None
    if path.is_file():
        return digest(path)
    require(path.is_dir(), f"unexpected file type at {path.name}")
    files = {}
    for item in path.rglob("*"):
        require(not item.name.startswith(".") or item.name == ".gitignore",
                f"unrecognized hidden entry in {path.name}")
        if not local(item).is_dir():
            files[item.relative_to(path).as_posix()] = digest(plain(item))
    return files


def exchange(left, right):
    local(left)
    local(right)
    if not left.exists():
        left, right = right, left
    require(left.exists(), "both sides of a move are missing")
    swap = right.exists()
    if not swap:
        right.parent.mkdir(parents=True, exist_ok=True)
    libc = ctypes.CDLL(None, use_errno=True)
    if sys.platform == "darwin":
        result = libc.renamex_np(os.fsencode(left), os.fsencode(right), 2 if swap else 4)
    elif sys.platform == "linux" and hasattr(libc, "renameat2"):
        result = libc.renameat2(-100, os.fsencode(left), -100, os.fsencode(right), 2 if swap else 1)
    else:
        raise ValueError("atomic directory exchange requires macOS or Linux with renameat2")
    if result:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def transaction(trainer):
    root = local(trainer / "frozen" / uuid.uuid4().hex)
    root.mkdir(mode=0o700)
    return root


def switch(trainer, root, undo=False):
    plan = read_json(plain(root / "plan.json"))
    require(plan and plan.keys() <= set(ORDER), "invalid rollback plan")
    changes = []
    for name in (reversed(ORDER) if undo else ORDER):
        if name not in plan:
            continue
        live, saved = trainer / name, root / name
        observed = [inventory(live), inventory(saved)]
        if undo and observed == plan[name]:
            continue
        expected = plan[name][::-1] if undo else plan[name]
        require(observed == expected, f"files changed at {name}, refusing exchange")
        changes.append((live, saved))
    for live, saved in changes:
        exchange(live, saved)


def activate(trainer, root, expected, validate):
    require(expected and expected.keys() <= set(ORDER), "unrecognized install target")
    plan = {}
    for name, after in expected.items():
        before = inventory(trainer / name)
        require(after is not None and inventory(root / name) == after, f"staging mismatch for {name}")
        if before != after:
            plan[name] = [before, after]
    if not plan:
        validate()
        return
    write_json(root / "plan.json", plan)
    print(f"Retained originals and rollback plan: ./integrate.sh rollback {root.name}", flush=True)
    try:
        switch(trainer, root)
        validate()
    except BaseException:
        switch(trainer, root, undo=True)
        raise


def rollback(trainer, identifier):
    require(re.fullmatch("[a-f0-9]{32}", identifier), "invalid transaction identifier")
    root = local(trainer / "frozen" / identifier)
    switch(trainer, root, undo=True)
    for name, pair in read_json(root / "plan.json").items():
        require(inventory(trainer / name) == pair[0], f"rollback mismatch at {name}")
    print(f"Restored previous files, transaction {identifier}.")
