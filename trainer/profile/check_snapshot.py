import json
import subprocess
from pathlib import Path


def section(name):
    return json.loads(subprocess.check_output(["wow-state", "--section", name], stderr=subprocess.PIPE))


root = Path(__file__).resolve().parent
profile = json.loads((root / "profile.json").read_text())
saved = section("macros")
assert len(saved) == len(profile["macros"])
for macro in saved:
    assert profile["macros"][macro["name"]]["body"] == macro["body"]
actions = section("actionBars")
assert len(actions) == len(profile["slots"])
for action in actions:
    slot = profile["slots"][str(action["slot"])]
    assert slot["id"] == action.get("id")
    if action.get("name"):
        assert slot["name"] == action["name"]
    if slot["type"] == "macro":
        assert slot["name"] in profile["macros"]
assert profile["stancePages"] == {"battle": 73, "defensive": 85, "berserker": 97}
assert "/cast Bloodthirst" in profile["macros"]["Strike"].get("trainerBody", profile["macros"]["Strike"]["body"])
for key in ("73", "85", "97"):
    slot = profile["slots"][key]
    assert slot.get("trainerName", slot["name"]) == "Reckless Swings"
gear = json.loads((root / "gear.json").read_text())["gear"]
owned = section("equipment") + section("inventory") + section("bank")
for row in gear:
    assert any(x["itemID"] == row["id"] and int(x["link"].split("Hitem:")[1].split(":")[1] or 0)
               == row["enchant"] for x in owned)
assert len({row["slot"] for row in gear}) == len(gear) == 17
for account in Path("/Applications/World of Warcraft/_forever_/WTF/Account").glob("*"):
    if account.is_dir() and list(account.glob("*/Quanta-*/SavedVariables/KeybindMap.lua")):
        for name in ("gear.json", "profile.json", "sim-check.txt"):
            assert account.name.casefold() not in (root / name).read_text().casefold()
print("Saved actions, macros, Fury overrides, gear ownership, enchants and account privacy passed.")
