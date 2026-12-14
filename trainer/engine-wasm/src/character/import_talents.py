import argparse
import gzip
import hashlib
import json
import re
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REFERENCE = json.loads((ROOT / "data/reference.json").read_text())


def read(path):
    repo = REFERENCE["source"].removeprefix("https://github.com/")
    url = f"https://raw.githubusercontent.com/{repo}/{REFERENCE['commit']}/{path}"
    with urlopen(url, timeout=30) as response:
        raw = response.read()
    return (gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw).decode()


def verify(trees, rust, proto):
    ranks = re.search(r"const MAX_RANKS:[^=]+=\s*(\[.*?\]);", rust, re.S)
    limits = json.loads(re.sub(r",\s*]", "]", ranks[1]))
    names = {(tree, int(pos)): field for field, tree, pos in
             re.findall(r"(\w+): ([afp])\[(\d+)\]", rust)}
    schema = re.findall(r"(\w+) = (\d+) \[\(talent_spell_id\) = (\d+)", proto)
    if [tree["name"] for tree in trees] != ["Arms", "Fury", "Protection"]:
        raise ValueError("Unexpected warrior tree order")
    offset = 0
    for tree, key, row in zip(trees, "afp", limits, strict=True):
        talents = tree["talents"]
        if [t["maxPoints"] for t in talents] != [rank for rank in row if rank]:
            raise ValueError(f"{tree['name']} limits differ from talents.rs MAX_RANKS")
        for i, t in enumerate(talents):
            field, index, spell = schema[offset]
            rust_name = names.pop((key, i), None)
            if ((rust_name is None and (key != "p" or i == 0)) or
                    (rust_name and rust_name != field) or
                    field.replace("_", "") != t["fieldName"].lower() or
                    (int(index), int(spell)) != (offset + 1, t["spellId"])):
                raise ValueError(f"{tree['name']} #{i} {t['fieldName']} disagrees with talents.rs or warrior.proto")
            offset += 1
    if names or offset != len(schema):
        raise ValueError("Warrior talent counts disagree")


def extract():
    trees = json.loads(read("ui/sim/talents/trees/warrior.json"))
    verify(trees, (ROOT / "src/talents.rs").read_text(), read("proto/warrior.proto"))
    rules = read("ui/sim/talents/broken_talents.ts")
    cost = int(re.search(r"const POINTS_PER_ROW = (\d+);", rules)[1])
    spells = json.loads(read("assets/db_inputs/spell_store_inputs.json"))
    result = []
    descriptions = []
    for tree in trees:
        nodes = []
        by_position = {}
        for i, t in enumerate(tree["talents"]):
            row, col = (t["location"][key] for key in ("rowIdx", "colIdx"))
            if (row, col) in by_position or (nodes and row < nodes[-1]["row"]):
                raise ValueError(f"Unexpected position for {t['fieldName']}")
            spell = str(t["spellId"])
            if spells["Names"][spell] != t["fancyName"]:
                raise ValueError(f"Wrong spell for {t['fieldName']}")
            descriptions.append(spells["Descriptions"][spell])
            node = dict(order=i, name=t["fancyName"], fieldName=t["fieldName"],
                        spellId=t["spellId"], maxRank=t["maxPoints"], row=row,
                        column=col, requiredPoints=row * cost)
            if parent := t.get("prereqLocation"):
                if parent["rowIdx"] >= row or parent["colIdx"] != col:
                    raise ValueError(f"Nonvertical link at {t['fieldName']}")
                node["prerequisite"] = by_position[parent["rowIdx"], parent["colIdx"]]
            nodes.append(node)
            by_position[row, col] = i
        result.append(dict(name=tree["name"], talents=nodes))
    if not all(descriptions):
        raise ValueError("Check missing spell descriptions before importing")
    return {
        "source": REFERENCE["source"], "commit": REFERENCE["commit"],
        "license": (ROOT / "data/LICENSE-wowsims").read_text().split("\n\n", 1)[1],
        "descriptionDigest": hashlib.sha256("\n".join(descriptions).encode()).hexdigest(),
        "trees": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    output = HERE / "warrior.json"
    payload = json.dumps(extract(), indent=2, ensure_ascii=False) + "\n"
    if options.check:
        if payload != output.read_text():
            raise SystemExit("Warrior data has changed. Review spell summaries and regenerate warrior.json.")
    else:
        output.write_text(payload)
    print(f"Warrior talents match talents.rs and wowsims/forever {REFERENCE['commit']}")
