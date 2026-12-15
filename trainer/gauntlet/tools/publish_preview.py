import argparse
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import freeze
from freeze import plain, require
from publish import pin


CHOICE = freeze.ROUND / "release/preview-choice.json"


def selection(name, sha):
    require(freeze.FILE.fullmatch(name), "invalid checkpoint name")
    return {"name": name, "sha256": pin(sha)}


def current():
    choice = freeze.read_json(plain(CHOICE))
    require(choice == selection(choice["name"], choice["sha256"]), "invalid preview choice")
    return choice


def command(choice):
    return ["./integrate.sh", "preview", choice["name"], choice["sha256"]]


def select(choice):
    with plain(CHOICE).open("rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        old = current()
        subprocess.run([*command(choice), "--prepare-only"], cwd=freeze.TRAINER, check=True)
        if old != choice:
            with tempfile.TemporaryDirectory(dir=CHOICE.parent) as temp:
                staged = Path(temp) / "selection.json"
                with staged.open("x") as stream:
                    json.dump(choice, stream, indent=2)
                    stream.write("\n")
                    stream.flush()
                    os.fsync(stream.fileno())
                require(os.path.samestat(os.fstat(lock.fileno()), plain(CHOICE).stat())
                        and old == current(), "preview choice changed during verification")
                os.replace(staged, CHOICE)
            print("Previous preview:", old["name"], old["sha256"])
        print("Selected temporary preview:", choice["name"], choice["sha256"])


def main():
    parser = argparse.ArgumentParser(description="Fury Finder preview")
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("open").add_argument("--prepare-only", action="store_true")
    switch = actions.add_parser("select", help="verify and select a lead-approved checkpoint")
    switch.add_argument("name")
    switch.add_argument("sha")
    args = parser.parse_args()
    if args.action == "select":
        select(selection(args.name, args.sha))
        return
    choice = current()
    print(f"Fury practice · {choice['name']} preview", flush=True)
    print("Settings in this preview reset when you quit. Keep this window open while playing.", flush=True)
    os.chdir(freeze.TRAINER)
    args = command(choice) + (["--prepare-only"] if args.prepare_only else [])
    os.execv(args[0], args)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"Fury preview: {error}")
