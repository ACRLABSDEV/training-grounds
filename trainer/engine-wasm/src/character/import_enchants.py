import argparse
import json
from import_talents import HERE, REFERENCE, ROOT, read


DETAILS = {
    36: "15% on hit for 9–13 Fire damage",
    37: "Disarm immunity",
    44: "2% on hit taken to absorb 10 damage",
    63: "5% on hit taken to absorb 25 damage",
    249: "+2 physical damage against beasts",
    464: "+4% mounted speed",
    803: "40 Fire damage on hit · 6 procs/min",
    853: "+6 physical damage against beasts",
    854: "+6 physical damage against elementals",
    912: "75–125 Holy damage and 5s stun against demons · rate unknown",
    1894: "Slow attacks by 25% and movement by 30% for 5s",
    1898: "Drain 30 health on hit · rate unknown",
    1899: "Target deals 15 less physical damage for 12s",
    1900: "+100 Strength for 15s and heal 75–125 · 1 proc/min",
    2523: "+3% ranged hit",
    2603: "+5 Fishing on a fishing pole",
    2621: "−2% threat",
    7210: "60–90 Nature damage against mechanical targets · rate unknown",
    7223: "Reflect 9 physical damage on melee hit · 5s cooldown",
    7940: "+120 Strength for 20s and heal 350–450 · rate unknown",
    7941: "Spell hit restores 400 mana and grants +140 spell power for 20s",
    7942: "Spell hit restores 400 mana and grants +70 spell power for 20s",
    7943: "+200 Strength for 20s and heal 350–450 · rate unknown",
    8216: "On spell cast, +100% Spirit for 10s",
    8217: "Class buff on spell cast · no warrior buff recorded",
    8220: "25% on hit taken to absorb 50 damage",
    8695: "Chance to find Death Lotus while gathering herbs in Hyjal",
    8720: "+2% ranged critical strike chance",
    8721: "Heal 5% of maximum health when dodged or parried · 10s cooldown",
    8726: "Bind ancient spirits to an unfinished masterwork",
    8737: "Increased movement speed",
}


def extract():
    raw = json.loads(read("assets/enchants/descriptions.json"))
    enchants = json.loads((ROOT / "data/enchants.json").read_text())
    items = json.loads((ROOT / "data/items.json").read_text())
    effects = {}
    for e in enchants:
        code = e["effectId"]
        effect = DETAILS.get(code, raw[str(code)])
        if code == 2618:
            effect = f"Agility +{e['stats']['agi']}"
        if code == 7645:
            ranks = set(e["stats"].values())
            if len(ranks) != 1:
                raise ValueError("Check Living Stats")
            effect = f"All Stats +{ranks.pop()}"
        if not effect or effects.setdefault(code, effect) != effect:
            raise ValueError(f"Missing or conflicting enchant effect {code}")
    if set(DETAILS) - effects.keys():
        raise ValueError("Stale enchant descriptions")
    scopes = [item["id"] for item in items if item["slot"] == "ranged"
              and item["rangedType"] in ("gun", "bow", "crossbow")]
    return {
        "source": REFERENCE["source"], "commit": REFERENCE["commit"],
        "license": (ROOT / "data/LICENSE-wowsims").read_text().split("\n\n", 1)[1],
        "scopes": sorted(scopes), "effects": effects,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    output = HERE / "enchants.json"
    payload = json.dumps(extract(), indent=2, ensure_ascii=False) + "\n"
    if parser.parse_args().check:
        if payload != output.read_text():
            raise SystemExit("Enchant data has changed. Review descriptions and regenerate enchants.json.")
    else:
        output.write_text(payload)
    print(f"Enchant data matches wowsims/forever {REFERENCE['commit']} and trainer items")
