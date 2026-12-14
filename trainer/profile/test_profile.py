import json
import unittest
from pathlib import Path

from build_profile import actions, bind_uses, bindings, enchant, gear, rage_potion, resolve
from lua_tables import read_table


FIXTURES = Path(__file__).parent / "fixtures"


class ProfileTests(unittest.TestCase):
    def test_defaults_respect_clears_and_rebindings(self):
        rows = bindings(FIXTURES / "bindings.wtf")
        by_key = {b["key"]: b for b in rows}
        self.assertEqual(len(rows), 15)
        self.assertEqual(by_key["1"]["command"], "NONE")
        self.assertFalse(by_key["1"]["paged"])
        self.assertEqual(by_key["2"]["slot"], 151)
        self.assertEqual(by_key["ALT--"]["origin"], "bindings-file")
        self.assertEqual(by_key["ALT--"]["slot"], 35)
        self.assertTrue(by_key["MOUSEWHEELUP"]["paged"])
        self.assertEqual(by_key["="], dict(key="=", command="ACTIONBUTTON12", slot=None,
                                            paged=True, origin="client-default"))
        self.assertEqual(by_key["0"]["command"], "ACTIONBUTTON10")
        self.assertEqual(by_key["-"]["command"], "ACTIONBUTTON11")

    def test_slots(self):
        self.assertEqual(resolve("ACTIONBUTTON1"), (None, True))
        for index, expected in enumerate((72, 60, 36, 48, 156, 168, 180), 1):
            with self.subTest(index=index):
                self.assertEqual(resolve(f"MULTIACTIONBAR{index}BUTTON12"), (expected, False))
        for command in ("ACTIONBUTTON13", "MULTIACTIONBAR1BUTTON0", "TOGGLEAUTORUN", "NONE"):
            self.assertEqual(resolve(command), (None, False))

    def test_rage_potion_follows_the_item_or_use_line_and_prefers_a_bound_slot(self):
        profile = dict(
            binds=[dict(slot=52, paged=False)],
            slots={"52": dict(type="macro", name="Drink"),
                   "22": dict(type="item", name="Great Rage Potion", id=5633)},
            macros={"Drink": dict(body="#showtooltip Mighty Rage Potion\n/use Major Healing Potion\n")},
            gear=dict(trainer=[]), assumptions=[], gaps=[])
        self.assertEqual(rage_potion(profile), "great")
        bind_uses(profile, {"Great Rage Potion": 1})
        self.assertEqual([g["id"] for g in profile["gaps"]], ["unbound-Great Rage Potion"])
        profile["macros"]["Drink"]["body"] = "/use [@player] Mighty Rage Potion\n"
        self.assertEqual(rage_potion(profile), "mighty")
        profile["slots"]["52"] = dict(type="item", name="Mighty Rage Potion", id=13442)
        self.assertEqual(rage_potion(profile), "mighty")
        profile["slots"].clear()
        self.assertEqual(rage_potion(profile), "none")

    def test_links(self):
        self.assertEqual(enchant("|cnIQ3:|Hitem:11:123:456::::|h[Item]|h|r"), 123)
        self.assertEqual(enchant("|Hitem:11::456::::|h[Item]|h|r"), 0)

    def setUp(self):
        self.items = json.loads((FIXTURES / "items.json").read_text())
        self.gaps = []

    def choose(self):
        result = gear(**self.items, dual="Frostbite", assumptions=[], gaps=self.gaps)
        return {x["slot"]: (x["id"], x["enchant"], x["origin"]) for x in result["trainer"]}

    def test_owned_and_fallback(self):
        selected = self.choose()
        self.assertEqual(selected["head"], (12640, 1508, "planned-and-owned"))
        self.assertEqual(selected["neck"], (2, 42, "worn"))
        self.assertEqual(selected["mainHand"], (22384, 1900, "planned-and-owned"))
        self.assertEqual(selected["offHand"], (19103, 1900, "off-hand-macro"))

    def test_two_hander_blocks_off_hand(self):
        self.items["inventory"].pop(0)
        selected = self.choose()
        self.assertEqual(selected["mainHand"], (19323, 75, "worn"))
        self.assertNotIn("offHand", selected)
        self.assertTrue(any(g["id"] == "gear-mainHand" for g in self.gaps))

    def test_lua(self):
        settings = read_table(FIXTURES / "settings.lua")
        self.assertEqual(settings["Default"], dict(enabled=True, hidden=False, label='Line\n"B"',
                         point=["CENTER", -5.25, 0], ids=[99, 101], spells={"123": ["Ability"]}, empty={}))

    def test_overrides_preserve_saved_actions(self):
        raw = dict(actionBars=[dict(slot=73, type="spell", name="Slam", id=42),
                               dict(slot=77, type="macro", name="Strike")],
                   macros=[dict(name="Strike", body="/startattack\n/cast Mortal Strike\n")], spellbook=[])
        layout = dict(macros=[dict(name="Strike", choices=["Mortal Strike", "Bloodthirst"])],
                      slots=[dict(kind="spell", slot=73, value="Reckless Swings", where="key 1")])
        slots, macros = actions(raw, layout, [], self.gaps)
        self.assertEqual(macros["Strike"]["body"], "/startattack\n/cast Mortal Strike\n")
        self.assertEqual(macros["Strike"]["trainerBody"], "/startattack\n/cast Bloodthirst\n")
        self.assertEqual(slots["73"]["name"], "Slam")
        self.assertEqual(slots["73"]["trainerName"], "Reckless Swings")
        self.assertTrue(any(g["id"] == "Death Wish" for g in self.gaps))

    def test_consumables_follow_items_and_macro_actions_instead_of_keys(self):
        body = "#showtooltip Dense Dynamite\n/use [@cursor] Dense Dynamite\n"
        profile = dict(
            binds=[dict(slot=33, paged=False), dict(slot=34, paged=False)],
            slots={"33": dict(type="item", id=5633, name="Great Rage Potion"),
                   "34": dict(type="macro", name="Throw"),
                   "35": dict(type="item", name="Goblin Sapper Charge")},
            macros={"Throw": dict(body=body)}, gear=dict(trainer=[]), assumptions=[], gaps=[])
        bind_uses(profile, {"Mighty Rage Potion": 2, "SAF-T Clever Dynamite": 3})
        potion = profile["slots"]["33"]
        self.assertEqual((potion["name"], potion["id"]), ("Great Rage Potion", 5633))
        self.assertNotIn("trainerName", potion)
        self.assertNotIn("trainerName", profile["slots"]["35"])
        macro = profile["macros"]["Throw"]
        self.assertEqual(macro["body"], body)
        self.assertEqual(macro["trainerBody"],
                         "#showtooltip SAF-T Clever Dynamite\n/use [@cursor] SAF-T Clever Dynamite\n")
        notes = {row["id"]: row for row in profile["assumptions"]}
        self.assertNotIn("consumable-33", notes)
        self.assertIn("Dense Dynamite", notes["consumable-34"]["text"])
        self.assertIn("SAF-T Clever Dynamite", notes["consumable-34"]["usedInstead"])
        self.assertEqual([g["id"] for g in profile["gaps"]], ["unbound-Mighty Rage Potion"])

    def test_missing_uses_distinguish_binds_from_slots_tooltips_and_zero_counts(self):
        profile = dict(
            binds=[dict(slot=None, paged=True, command="ACTIONBUTTON10"),
                   dict(slot=52, paged=False), dict(slot=68, paged=False)],
            stancePages=dict(battle=73, defensive=85, berserker=97),
            slots={"106": dict(type="spell", name="Berserking"),
                   "52": dict(type="macro", name="Second"),
                   "68": dict(type="macro", name="Grenade"),
                   "61": dict(type="item", name="Great Rage Potion")},
            macros={"Second": dict(body="#showtooltip\n/use 14\n"),
                    "Grenade": dict(body="#showtooltip Dense Dynamite\n/use [@cursor] Thorium Grenade\n")},
            gear=dict(trainer=[dict(slot="trinket2", name="Linken's Boomerang")]),
            assumptions=[], gaps=[])
        bind_uses(profile, {"Berserking": 1, "Linken's Boomerang": 1, "Mighty Rage Potion": 2,
                            "SAF-T Clever Dynamite": 3, "Goblin Sapper Charge": 0})
        self.assertEqual([gap["id"] for gap in profile["gaps"]],
                         ["unbound-Mighty Rage Potion", "unbound-SAF-T Clever Dynamite"])
        self.assertEqual(len(profile["binds"]), 3)
        self.assertNotIn("trainerBody", profile["macros"]["Grenade"])
