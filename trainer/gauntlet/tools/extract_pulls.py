import json
import os
import sys
from datetime import datetime

log_path, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
ADVANCED = 19


def stamp(text):
    return datetime.strptime(text.split("-")[0].strip(), "%m/%d/%Y %H:%M:%S.%f")


def split_fields(body):
    fields, current, quoted = [], [], False
    for ch in body:
        if ch == '"':
            quoted = not quoted
        elif ch == "," and not quoted:
            fields.append("".join(current))
            current = []
            continue
        current.append(ch)
    fields.append("".join(current))
    return fields


def number(text):
    try:
        return float(text)
    except ValueError:
        return None


pulls, current, player = [], None, None
for line in open(log_path, errors="ignore"):
    head, _, body = line.rstrip("\n").partition("  ")
    if not body:
        continue
    f = split_fields(body)
    event = f[0]
    if event == "ENCOUNTER_START":
        current = {"boss": f[2].strip('"'), "start": stamp(head), "events": []}
        continue
    if event == "ENCOUNTER_END":
        if current:
            current["seconds"] = round((stamp(head) - current["start"]).total_seconds(), 3)
            pulls.append(current)
        current = None
        continue
    if current is None or len(f) < 9 or not f[2].startswith('"Quanta'):
        continue
    t = round((stamp(head) - current["start"]).total_seconds(), 3)
    row = {"t": t, "event": event, "onSelf": f[5] == f[1]}
    rest = f[9:]
    if event.startswith("SPELL"):
        row["spell"] = rest[1].strip('"')
        rest = rest[3:]
    if event in ("SWING_DAMAGE", "SPELL_DAMAGE", "SPELL_PERIODIC_DAMAGE", "SPELL_CAST_SUCCESS", "SPELL_ENERGIZE") and len(rest) >= ADVANCED:
        adv = rest[:ADVANCED]
        if adv[0] == f[1]:
            row["attackPower"] = number(adv[4])
            if adv[10] == "1" and number(adv[11]) is not None:
                row["rage"] = number(adv[11]) / 10
        rest = rest[ADVANCED:]
    if event in ("SWING_DAMAGE", "SPELL_DAMAGE", "SPELL_PERIODIC_DAMAGE") and len(rest) >= 10:
        row["amount"] = number(rest[0])
        row["crit"] = rest[7] == "1"
        row["glancing"] = rest[8] == "1"
    elif event in ("SWING_MISSED", "SPELL_MISSED") and rest:
        row["missType"] = rest[0]
        if event == "SWING_MISSED" and len(rest) > 1:
            row["offHand"] = rest[1] == "1"
    elif event == "SPELL_ENERGIZE" and rest:
        row["amount"] = number(rest[0])
    elif event.startswith("SPELL_AURA") and rest:
        row["auraType"] = rest[0]
    elif event == "SWING_DAMAGE_LANDED":
        continue
    current["events"].append(row)

index = []
for n, pull in enumerate(pulls, 1):
    name = f"pull_{n}.jsonl"
    with open(os.path.join(out_dir, name), "w") as out:
        for row in pull["events"]:
            out.write(json.dumps(row) + "\n")
    casts = {}
    for row in pull["events"]:
        if row["event"] == "SPELL_CAST_SUCCESS":
            casts[row["spell"]] = casts.get(row["spell"], 0) + 1
    index.append({"file": name, "boss": pull["boss"], "seconds": pull["seconds"], "events": len(pull["events"]), "casts": casts})
json.dump(index, open(os.path.join(out_dir, "index.json"), "w"), indent=1)
for row in index:
    print(row["file"], row["seconds"], "s", row["events"], "events", dict(sorted(row["casts"].items(), key=lambda kv: -kv[1])[:8]))
