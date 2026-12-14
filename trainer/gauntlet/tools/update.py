import json
import os
import subprocess
import sys
import time

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(here, "state.json")
state = json.load(open(path))
change = json.loads(sys.stdin.read())
for key in ("goal", "bar", "roles", "budget"):
    if key in change:
        state[key] = change[key]
for update in change.get("pieces", []):
    piece = next(p for p in state["pieces"] if p["id"] == update["id"])
    record = update.pop("record", None)
    piece.update(update)
    if record:
        piece.setdefault("history", []).append(record)
for text in change.get("log", []):
    state["log"].append({"time": time.strftime("%H:%M"), "text": text})
json.dump(state, open(path, "w"), indent=1)
subprocess.run([sys.executable, os.path.join(here, "tools", "render.py")], check=True)
