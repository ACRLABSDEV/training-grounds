import json
import os
import re
import subprocess
from pathlib import Path

from lua_tables import read_table


HERE = Path(__file__).resolve().parent
GAME = Path("/Applications/World of Warcraft/_forever_")
TARGET = Path(os.environ.get("CARGO_TARGET_DIR", HERE.parent / ".target/profile"))
USE_PREFIX = r"[ \t]+(?:\[@(?:cursor|player)\][ \t]*)?"
POTIONS = {5633: "Great Rage Potion", 13442: "Mighty Rage Potion"}
FURY = "30303213002-050530045122100231"
PLAN = {
    "head": "Lionheart Helm",
    "neck": "Mark of Fordring",
    "shoulder": "Spaulders of Heroism",
    "back": "Howler's Furs",
    "chest": "Timbermaw Tunic",
    "wrist": "Battleborn Armbraces",
    "hands": "Gauntlets of Heroism",
    "waist": "Valiant's Waistguard",
    "legs": "Legplates of Heroism",
    "feet": "Battleboots of Heroism",
    "finger1": "Cutthroat's Signet",
    "finger2": "Don Julio's Band",
    "trinket1": "Heart of Wyrmthalak",
    "trinket2": "Darkmoon Card: Maelstrom",
    "mainHand": "Persuader",
    "offHand": "Frostbite",
    "ranged": "Bloodseeker",
}
BARS = {
    "main": None, "bottomLeft": 61, "bottomRight": 49, "right": 25,
    "left": 37, "bar5": 145, "bar6": 157, "bar7": 169,
}
CVARS = ("SpellQueueWindow", "ActionButtonUseKeyDown", "countdownForCooldowns",
         "enableFloatingCombatText", "cameraDistanceMaxZoomFactor", "nameplateShowEnemies")


def note(key, text, used, confirm):
    return dict(id=key, text=text, usedInstead=used, howToConfirm=confirm)


def bars():
    return [dict(id=name, firstSlot=start, buttons=12, visible=None, position=None,
                 commandPrefix=f"MULTIACTIONBAR{i}BUTTON" if i else "ACTIONBUTTON")
            for i, (name, start) in enumerate(BARS.items())]


def resolve(command):
    for bar in bars():
        suffix = command.removeprefix(bar["commandPrefix"])
        if suffix != command and suffix.isdigit() and 1 <= int(suffix) <= 12:
            start = bar["firstSlot"]
            return (None, True) if start is None else (start + int(suffix) - 1, False)
    return None, False


def bindings(path):
    commands = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        parts = line.split()
        if parts and parts[0] == "bind":
            commands[parts[1]] = parts[2] if len(parts) > 2 else "NONE"
    defaults = {key: f"ACTIONBUTTON{i}" for i, key in enumerate("1234567890-=", 1)
                if key not in commands}
    result = []
    for key, command in (commands | defaults).items():
        slot, paged = resolve(command)
        result.append(dict(key=key, command=command, slot=slot, paged=paged,
                           origin="bindings-file" if key in commands else "client-default"))
    return result


def enchant(link):
    match = re.search(r"Hitem:\d+:(\d*):", link)
    if not match:
        raise ValueError("Malformed equipment link")
    return int(match[1] or 0)


def item(slot, raw, origin):
    return dict(slot=slot, id=raw["itemID"], name=raw["name"],
                enchant=enchant(raw["link"]), origin=origin)


def gear(equipment, inventory, bank, dual, assumptions, gaps):
    owned = {}
    for raw in equipment + inventory + bank:
        if raw.get("name"):
            owned.setdefault(raw["name"], raw)
    worn = {}
    for raw in equipment:
        name = raw["slotName"]
        slot = name[0].lower() + name[1:]
        worn[slot] = item(slot, raw, "worn")
    trainer = []
    confirm = "Confirm the Fury set in the gear editor."
    assumptions.append(note("gear", "There is no saved Fury set.",
                            "Use owned plan items, the dual off hand and worn fallbacks.", confirm))
    for slot, planned in PLAN.items():
        if slot == "offHand" and PLAN["mainHand"] not in owned:
            continue
        target, origin = planned, "planned-and-owned"
        if slot == "offHand" and dual in owned:
            target, origin = dual, "off-hand-macro"
        elif slot == "offHand" and dual != planned:
            gaps.append(note("dual", "The saved dual off hand is missing or unavailable.",
                             "Apply the gear plan and worn fallback.", confirm))
        if target in owned:
            chosen = item(slot, owned[target], origin)
            if worn.get(slot, {}).get("id") != chosen["id"]:
                previous = worn[slot]["name"] if slot in worn else "empty"
                source = "KeybindMap dual off hand" if origin == "off-hand-macro" else "owned Fury plan"
                assumptions.append(note(f"gear-{slot}", f"Saved {slot} is {previous}.",
                                        f"{target} from the {source}.", confirm))
        else:
            chosen = worn.get(slot)
            fallback = chosen["name"] if chosen else "empty"
            if slot == "mainHand":
                fallback += " with no off hand to avoid a two-handed conflict"
            gaps.append(note(f"gear-{slot}", f"{target} was not found in owned gear.",
                             f"Kept {fallback}.", confirm))
        if chosen:
            trainer.append(chosen)
    return dict(worn=list(worn.values()), trainer=trainer)


def save(name, value):
    (HERE / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def simulate(trainer, gaps, potion):
    save("gear.json", {"gear": [{k: row[k] for k in ("slot", "id", "enchant")}
                                for row in trainer if row["slot"] not in ("shirt", "tabard")]})
    result = subprocess.run(["cargo", "run", "--quiet", "--release", "--target-dir", TARGET,
                             "--manifest-path", HERE.parents[1] / "Cargo.toml", "--",
                             "sim", "--gear", "gear.json", "--race", "troll", "--rage-potion", potion],
                            cwd=HERE, stdout=subprocess.PIPE, text=True, check=True)
    (HERE / "sim-check.txt").write_text(result.stdout)
    for i, line in enumerate(result.stdout.splitlines()):
        if line.startswith("Note:"):
            gaps.append(note(f"sim-{i}", line, "Use the simulator as implemented.",
                             "Check simulator support and rerun the import."))
    return {name: float(count) for name, count in re.findall(
        r"(?m)^Use +(.+?) +(\d+\.\d+) per fight$", result.stdout)}


def bound_slots(profile):
    bound = {b["slot"] for b in profile["binds"] if b["slot"] is not None}
    for bind in profile["binds"]:
        if bind["paged"]:
            offset = int(bind["command"].removeprefix("ACTIONBUTTON")) - 1
            for stance in profile["stancePages"]:
                bound.add(profile["stancePages"][stance] + offset)
    return bound


def slot_actions(profile, slot):
    name = slot.get("trainerName", slot["name"])
    if slot["type"] == "macro":
        macro = profile["macros"].get(name)
        if macro:
            body = macro.get("trainerBody", macro["body"])
            return re.findall(r"(?im)^[ \t]*/(?:use|cast)" + USE_PREFIX + r"([^\r\n]+)", body)
    elif slot["type"] == "item":
        return [POTIONS.get(slot.get("id"), name)]
    elif slot["type"] == "spell":
        return [name]
    return []


def rage_potion(profile):
    bound = bound_slots(profile)
    order = sorted(profile["slots"], key=lambda k: (int(k) not in bound, int(k)))
    for key in order:
        for action in slot_actions(profile, profile["slots"][key]):
            name = action.strip()
            if name in POTIONS.values():
                return name.split()[0].lower()
            if name == "Rage Potion":
                return "mighty"
    return "none"


def bind_uses(profile, uses):
    replacements = {
        "Rage Potion": "Mighty Rage Potion",
        "Dense Dynamite": "SAF-T Clever Dynamite",
        "Ez-Thro Dynamite II": "SAF-T Clever Dynamite",
    }
    gear = {item["slot"]: item["name"] for item in profile["gear"]["trainer"]}
    trinkets = {"13": gear.get("trinket1"), "14": gear.get("trinket2")}
    bound = bound_slots(profile)
    reachable = set()
    for key, slot in profile["slots"].items():
        for action in slot_actions(profile, slot):
            saved = action.strip()
            target = replacements.get(saved)
            if target in uses and saved not in uses:
                reason = f"Slot {key} uses {saved}."
                if slot["type"] == "macro":
                    macro = profile["macros"][slot.get("trainerName", slot["name"])]
                    body = macro.get("trainerBody", macro["body"])
                    pattern = (r"(?im)^([ \t]*(?:/use|/cast|#showtooltip)" + USE_PREFIX + ")"
                               + re.escape(saved) + r"(?=[ \t]*\r?$)")
                    body = re.sub(pattern, rf"\g<1>{target}", body)
                    macro.update(trainerBody=body, trainerReason=reason)
                else:
                    slot.update(trainerName=target, trainerReason=reason)
                profile["assumptions"].append(note(f"consumable-{key}", reason,
                                                   f"The trainer uses {target} by default.",
                                                   "Compare the bar with the consumables in Setup."))
                saved = target
            if int(key) in bound:
                reachable.add(trinkets.get(saved, saved))

    for name, count in uses.items():
        if count > 0 and name not in reachable:
            profile["gaps"].append(note(f"unbound-{name}", f"The expectation includes {name} with no key bound.",
                                        "Leave it unbound.", "Check the in-game bindings and refresh the profile."))


def wow(*args):
    return json.loads(subprocess.check_output(["wow-state", *args], stderr=subprocess.PIPE))


def talents(raw, assumptions):
    nodes = [{k: row[k] for k in ("name", "rank", "maxRanks")} for row in raw["nodes"]]
    names = {row["name"] for row in nodes if row["rank"]}
    specs = [spec for talent, spec in (("Mortal Strike", "arms"), ("Bloodthirst", "fury"),
                                      ("Shield Slam", "protection")) if talent in names]
    spec = specs[0] if len(specs) == 1 else "mixed"
    assumptions.append(note("talents", f"Saved build is {spec}.", f"Standard dual-wield Fury {FURY}.",
                            "Confirm the Fury talent string or capture a Fury snapshot."))
    return dict(saved=dict(spec=spec, nodes=nodes),
                trainer=dict(string=FURY, origin="assumed-standard-fury"))


def actions(raw, layout, assumptions, gaps):
    slots = {}
    for row in raw["actionBars"]:
        kind = row["type"]
        if kind == "summonmount":
            kind = "mount"
        if kind not in ("mount", "macro", "item", "spell"):
            kind = "other"
        key = str(row["slot"])
        name = row.get("name") or row.get("text")
        if not name:
            name = f"{kind.title()} {row.get('id', key)}"
            gaps.append(note(f"name-{key}", f"Saved slot {key} has no name.", name,
                             "Check the slot in game."))
        slots[key] = dict(type=kind, name=name, id=row.get("id"))
    macros = {row["name"]: dict(body=row["body"]) for row in raw["macros"]}
    confirm = "Capture the bars and macros in Fury."
    choices = next((m["choices"] for m in layout["macros"] if m["name"] == "Strike"), [])
    strike = macros.get("Strike")
    if strike and "Bloodthirst" in choices and any(s["name"] == "Strike" for s in slots.values()):
        body, count = re.subn(r"(?m)^/cast (?:Mortal Strike|Shield Slam|Bloodthirst)(?=\r?$)",
                              "/cast Bloodthirst", strike["body"])
        if count == 1 and body != strike["body"]:
            reason = "KeybindMap lists Bloodthirst for the Fury Strike macro."
            strike.update(trainerBody=body, trainerReason=reason)
            assumptions.append(note("strike", reason, "Cast Bloodthirst through Strike.", confirm))
    else:
        count = 0
    if count != 1:
        gaps.append(note("strike", "Cannot verify Strike for Fury.", "Keep saved macros.", confirm))

    known = {spell["name"] for spell in raw["spellbook"]}
    for ability in ("Reckless Swings", "Death Wish"):
        rules = [r for r in layout["slots"] if r["kind"] == "spell" and r["value"] == ability]
        if not rules and not any(s["name"] == ability for s in slots.values()):
            gaps.append(note(ability, f"No verified slot for {ability}.", "Leave unbound.", confirm))
        for rule in rules:
            key = str(rule["slot"])
            saved = slots.get(key)
            if saved and saved["name"] == ability:
                continue
            reason = f"KeybindMap places {ability} at {rule['where']}."
            if not saved:
                saved = slots[key] = dict(type="other", name="", id=None)
            saved.update(trainerName=ability, trainerReason=reason)
            assumptions.append(note(f"slot-{key}", reason,
                                    f"Use {ability} in slot {key} over {saved['name'] or 'empty'}.", confirm))
        if rules and ability not in known and all("trainerName" not in slots[str(r["slot"])] for r in rules):
            assumptions.append(note(f"saved-{rules[0]['slot']}", f"{ability} is absent from the saved spellbook.",
                                    "Keep its saved slots for standard Fury.", confirm))
    return slots, macros


def client(paths, gaps):
    settings = {}
    for path in paths:
        for line in path.read_text().splitlines():
            match = re.fullmatch(r'SET\s+(\S+)\s+"(.*)"', line.strip(), re.I)
            if match:
                settings[match[1].lower()] = match[2]
    resolution = settings.get("gxwindowedresolution") or settings.get("gxresolution")
    scale = settings.get("uiscale")
    cvars = {key: settings[key.lower()] for key in CVARS if key.lower() in settings}
    for key, value in {"windowResolution": resolution, "uiScale": scale,
                       **{k: cvars.get(k) for k in CVARS}}.items():
        if value is None:
            gaps.append(note(f"client-{key}", f"{key} is absent from the saved settings.",
                             "Leave unset in the profile.", "Check the in-game setting."))
    return dict(windowResolution=resolution, uiScale=float(scale) if scale else None, cvars=cvars)


def build():
    state = wow("--only", "character,stats,talents")
    snapshot = state["snapshot"]
    character = {k: state["character"][k] for k in ("name", "race", "class", "level")}
    sections = "equipment inventory bank actionBars macros spellbook".split()
    raw = {key: wow("--section", key) for key in sections}
    if wow("--only", "character,stats,talents")["snapshot"] != snapshot:
        raise ValueError("Snapshot changed during import. Run again.")
    wtf = GAME / "WTF"
    char, = [p for p in wtf.glob(f"Account/*/*/{character['name']}-*") if p.is_dir()]
    account = char.parents[1]
    saved = account / "SavedVariables"
    layout = read_table(GAME / "Interface/AddOns/KeybindMap/Data.lua")
    facts = read_table(char / "SavedVariables/KeybindMap.lua")["report"]["facts"]
    hud = read_table(saved / "ForeverWarriorHUD.lua")
    active, = {v["profile"] for k, v in hud["chars"].items() if k.startswith(character["name"] + " - ")}
    assumptions, gaps = [], []
    build_talents = talents(state["talents"], assumptions)
    slots, macros = actions(raw, layout, assumptions, gaps)
    equipment = gear(raw["equipment"], raw["inventory"], raw["bank"],
                     facts["offHands"]["dual"], assumptions, gaps)
    caches = [path.read_text() for path in (account / "edit-mode-cache-account.txt",
                                            char / "edit-mode-cache-character.txt")]
    anchors = {bar["anchor"]["relativeTo"] for bar in layout["arrange"]["bars"]}
    relative = sorted(a for a in anchors if any(a in cache.split() for cache in caches))
    reason = "Cannot verify Edit Mode scale, rows and visibility."
    if relative:
        reason += " Relative anchors include " + ", ".join(relative) + "."
    gaps.append(note("layout", reason,
                     "Leave positions and visibility null for the standard layout.",
                     "Compare with an in-combat screenshot."))
    settings = client([wtf / "Config.wtf", account / "config-cache.wtf", char / "config-cache.wtf"], gaps)
    profile = dict(schema=1, capturedAt=snapshot["capturedAt"], bankCapturedAt=snapshot.get("bankCapturedAt"),
                   character=character, talents=build_talents, gear=equipment,
                   binds=bindings(account / "bindings-cache.wtf"),
                   stancePages=dict(zip(("battle", "defensive", "berserker"), layout["pageFirstSlot"], strict=True)),
                   slots=slots, macros=macros, bars=bars(),
                   hud=dict(foreverWarriorHud=hud["profiles"][active],
                            swingsmith=read_table(saved / "SwingsmithForever.lua")),
                   client=settings, assumptions=assumptions, gaps=gaps)
    profile["ragePotion"] = rage_potion(profile)
    uses = simulate(equipment["trainer"], gaps, profile["ragePotion"])
    bind_uses(profile, uses)
    for key, question, evidence, default, check in [
        ("repeat-heroic-strike", "Does a second Heroic Strike press cancel the first?",
         "The wheel can send several presses. The combat log shows hits, not individual presses.",
         "Repeating Heroic Strike keeps one strike queued.",
         "With enough rage, scroll up twice before one swing and check the queued highlight."),
        ("replace-queued-attack", "Does Cleave replace Heroic Strike, and does the reverse work?",
         "The reference simulator rejects a second queued attack.",
         "Keep the first attack. Use Stop before switching.",
         "With at least 20 rage, scroll up then down before a swing. Test the reverse order too."),
        ("stop-attack", "Does Stop clear the queued strike as well as stop both automatic swings?",
         "Stop runs /stopattack then /stopcasting. The wheel macros start attacking again.",
         "Stop turns off auto attack and clears Heroic Strike or Cleave. An accepted melee ability restarts attacks.",
         "Press Shift+= with a strike queued. Check the highlight and both swings, then try a bare melee ability."),
    ]:
        assumptions.append(note(key, evidence, default, check))
        gaps.append(note(key, question, default, check))
    assumptions.extend([
        note("approach", "Pull 1 has 505 ms between Charge and the first swing. The logs omit distance.",
             "Start 15 yards away. Walk at 7 yards per second or dash at 21. Swing on arrival at 4.5 yards.",
             "Compare another opening Charge from a measured distance and adjust Starting distance."),
        note("rage-decay", "The reference omits out-of-combat decay. Pull 4 shows Bloodrage ticking before contact.",
             "Pause decay during Bloodrage. After 3 seconds plus 1 per Lingering Rage rank, lose 1 rage each second.",
             "Record rage after Bloodrage ends outside combat, with and without Lingering Rage."),
    ])
    if account.name.casefold() in json.dumps(profile).casefold():
        raise ValueError("Private account identifier in profile")
    save("profile.json", profile)
    print(", ".join(f"{len(profile[k])} {k}" for k in ("binds", "slots", "macros", "assumptions", "gaps")))


if __name__ == "__main__":
    try:
        build()
    except OSError as error:
        raise SystemExit(f"Profile import failed on local input or output ({error.strerror})") from None
