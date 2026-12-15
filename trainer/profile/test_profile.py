import json
import unittest
from copy import deepcopy
from pathlib import Path

from build_profile import (
    actions, add_snapshot_evidence, bind_uses, bindings, enchant, gear, owner_bindings, rage_potion, resolve,
    practice_assumptions, preserve_fury_comparison, selected_character, simulator_args, simulator_gear, simulator_uses, talents,
)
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

    def test_only_confirmed_movement_keys_fill_unbound_defaults(self):
        rows = bindings(FIXTURES / "bindings.wtf")
        merged = owner_bindings(rows)
        self.assertEqual(merged[:len(rows)], rows)
        self.assertEqual(merged[len(rows):], [
            dict(key=key, command=command, slot=None, paged=False, origin="owner-confirmed")
            for key, command in [("Q", "TURNLEFT"), ("E", "TURNRIGHT"), ("A", "STRAFELEFT"), ("D", "STRAFERIGHT")]])
        self.assertEqual(owner_bindings(merged), merged)

    def test_owner_controls_respect_cleared_and_reassigned_keys(self):
        rows = [dict(key="Q", command="NONE", slot=None, paged=False, origin="bindings-file"),
                dict(key="D", command="ACTIONBUTTON9", slot=None, paged=True, origin="bindings-file")]
        merged = owner_bindings(rows)
        self.assertEqual(merged[:2], rows)
        self.assertEqual([row["key"] for row in merged], ["Q", "D", "E", "A"])

    def test_owner_confirmation_covers_only_running_through_a_stationary_dummy_in_combat(self):
        archived = {row["id"]: row for row in practice_assumptions()}
        notes = {row["id"]: row for row in practice_assumptions(owner_bindings([]))}
        contact = notes["melee-contact"]
        self.assertEqual(contact["text"], "You confirmed you can run through the stationary dummy in combat. "
                         "The logs omit facing and melee reach.")
        self.assertEqual(contact["usedInstead"], archived["melee-contact"]["usedInstead"])
        self.assertIn("5 yards", contact["usedInstead"])
        self.assertIn("180°", contact["usedInstead"])
        self.assertNotIn("confirmed", archived["melee-contact"]["text"])

    def test_movement_note_only_fills_keys_absent_from_saved_bindings(self):
        def movement(rows):
            return next(note for note in practice_assumptions(owner_bindings(rows))
                        if note["id"] == "movement-controls")
        defaults = movement([])
        self.assertIn("trainer defaults", defaults["text"])
        self.assertIn("W moves forward. S moves back. Space jumps.", defaults["usedInstead"])
        cleared = movement([dict(key="W", command="NONE"), dict(key="SPACE", command="ACTIONBUTTON9")])
        self.assertNotIn("W moves", cleared["usedInstead"])
        self.assertNotIn("Space jumps", cleared["usedInstead"])
        for phrase in ("S moves back", "Left drag orbits", "Right drag steers", "both buttons to run",
                       "right mouse button makes turn keys strafe"):
            self.assertIn(phrase, cleared["usedInstead"])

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


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        items = json.loads((FIXTURES / "items.json").read_text())
        self.profile = dict(
            capturedAt="noon", bankCapturedAt="morning", gaps=[],
            gear=gear(**items, dual="Frostbite", assumptions=[], gaps=[]),
            slots={"25": dict(type="item", id=20, name="Drink"),
                   "30": dict(type="item", id=21, name="Snack"),
                   "73": dict(type="spell", name="Slam", trainerName="Reckless Swings"),
                   "74": dict(type="spell", name="Berserking")},
            macros={"Throw": dict(body="#showtooltip Ignore\n/use [@cursor] Original",
                                  trainerBody="/use [@cursor] Practice"),
                    "Backup": dict(body="/use [@player] Drink\n/use 13\n/use [combat] Kit; Snack"),
                    "Equip": dict(body="/equipslot [noequipped:Two-Hand] 17 Frostbite"),
                    "Strike": dict(body="/cast Mortal Strike", trainerBody="/cast Bloodthirst"),
                    "Combo": dict(body="/cast [stance:2] Shield Bash; Pummel\n/castsequence reset=2 Revenge, Taunt")})
        self.state = dict(
            snapshot=dict(capturedAt="noon", bankCapturedAt="morning"),
            inventory=dict(totalItems=11, distinctItems=4, items=[
                dict(itemID=20, name="Drink", count=2), dict(itemID=20, name="Drink", count=3),
                dict(itemID=22, name="Unrelated", count=4),
                *(dict(row, count=1) for row in items["inventory"])]),
            equipment=items["equipment"],
            bank=dict(totalItems=7, distinctItems=2, items=[
                dict(itemID=21, name="Snack", count=6), dict(items["bank"][0], count=1)]),
            spellbook=dict(General=["Berserking (Racial)", "Unrelated"],
                           Arms=["Slam (Rank 5)", "Mortal Strike (Rank 4)"],
                           Protection=["Revenge (Rank 6)", "Taunt", "Shield Bash (Rank 3)", "Pummel (Rank 2)"]))

    def test_counts_cover_both_macro_bodies_and_only_bags(self):
        add_snapshot_evidence(self.profile, self.state)
        self.assertEqual(self.profile["itemCounts"], {
            "Drink": 5, "Snack": 0, "Original": 0, "Practice": 0, "Kit": 0, "Frostbite": 1})

    def test_gear_source_is_independent_of_selection_and_preserves_worn(self):
        before = deepcopy(self.profile["gear"]["worn"])
        add_snapshot_evidence(self.profile, self.state)
        actual = {p["slot"]: (p["origin"], p["source"], p["enchant"]) for p in self.profile["gear"]["trainer"]}
        self.assertEqual(actual, {
            "head": ("planned-and-owned", "bank", 1508), "neck": ("worn", "equipment", 42),
            "mainHand": ("planned-and-owned", "inventory", 1900), "offHand": ("off-hand-macro", "inventory", 1900)})
        self.assertEqual(self.profile["gear"]["worn"], before)

    def test_saved_spells_track_all_branches_without_granting_fury(self):
        saved = deepcopy(self.profile)
        add_snapshot_evidence(self.profile, self.state)
        self.assertEqual(self.profile["savedSpells"],
                         ["Berserking", "Mortal Strike", "Pummel", "Revenge", "Shield Bash", "Slam", "Taunt"])
        self.assertEqual(self.profile["slots"], saved["slots"])
        self.assertEqual(self.profile["macros"], saved["macros"])
        recorded = deepcopy(self.profile)
        add_snapshot_evidence(self.profile, self.state)
        self.assertEqual(self.profile, recorded)

    def test_partial_or_missing_inventory_does_not_invent_zero(self):
        add_snapshot_evidence(self.profile, self.state)
        for inventory in (None, {}, dict(self.state["inventory"], totalItems=12),
                          dict(self.state["inventory"], distinctItems=3),
                          dict(items=[dict(itemID=21, count=1)], totalItems=1, distinctItems=1)):
            with self.subTest(inventory=inventory):
                add_snapshot_evidence(self.profile, dict(self.state, inventory=inventory))
                self.assertNotIn("itemCounts", self.profile)
                self.assertFalse(any(x.get("source") == "inventory" for x in self.profile["gear"]["trainer"]))

    def test_unknown_identity_and_unrecorded_bank_or_spells_remain_unknown(self):
        self.profile["slots"]["25"]["id"] = 99
        self.profile["bankCapturedAt"] = self.state["snapshot"]["bankCapturedAt"] = None
        self.state.pop("spellbook")
        add_snapshot_evidence(self.profile, self.state)
        self.assertNotIn("Drink", self.profile["itemCounts"])
        self.assertEqual(self.profile["itemCounts"]["Snack"], 0)
        self.assertNotIn("savedSpells", self.profile)
        self.assertFalse(any(x.get("source") == "bank" for x in self.profile["gear"]["trainer"]))

    def test_never_merge_different_snapshots(self):
        for field in ("capturedAt", "bankCapturedAt"):
            with self.subTest(field=field):
                before = deepcopy(self.profile)
                state = deepcopy(self.state)
                state["snapshot"][field] = "another capture"
                with self.assertRaisesRegex(ValueError, "Snapshot changed"):
                    add_snapshot_evidence(self.profile, state)
                self.assertEqual(self.profile, before)


class FuryTests(unittest.TestCase):
    def test_saved_fury_uses_exact_talent_positions_for_three_trees(self):
        nodes = [
            dict(name="Bloodthirst", rank=1, maxRanks=1),
            dict(name="Improved Bloodrage", rank=2, maxRanks=2),
            dict(name="Dual Wield Specialization", rank=5, maxRanks=5),
            dict(name="Cruelty", rank=5, maxRanks=5),
            dict(name="Improved Rend", rank=1, maxRanks=3),
            dict(name="Improved Heroic Strike", rank=2, maxRanks=3),
        ]
        notes = []
        build = talents(dict(nodes=nodes), notes)
        self.assertEqual(build["saved"], dict(spec="fury", nodes=nodes))
        self.assertEqual(build["trainer"], dict(string="201-050000005000000001-2", origin="saved"))
        self.assertEqual(notes, [])

    def test_unmapped_fury_nodes_and_arms_retain_explicit_fallback(self):
        bloodthirst = dict(name="Bloodthirst", rank=1, maxRanks=1)
        for nodes in ([dict(name="Mortal Strike", rank=1, maxRanks=1)],
                      [bloodthirst, dict(name="Unrecognized", rank=1, maxRanks=1)],
                      [bloodthirst, bloodthirst],
                      [bloodthirst, dict(name="Flurry", rank=4, maxRanks=4)]):
            with self.subTest(nodes=nodes):
                notes = []
                result = talents(dict(nodes=nodes), notes)
                self.assertEqual(result["trainer"], dict(string="30303213002-050530045122100231",
                                                         origin="assumed-standard-fury"))
                self.assertEqual(result["saved"]["nodes"], nodes)
                self.assertEqual([n["id"] for n in notes], ["talents"])

    def test_fury_preserves_saved_buttons_even_when_layout_disagrees(self):
        raw = dict(actionBars=[dict(slot=73, type="spell", name="Slam", id=42),
                               dict(slot=77, type="macro", name="Strike", id=17)],
                   macros=[dict(name="Strike", body="/cast Custom\n"), dict(name="Empty", body="")])
        layout = dict(macros=[dict(name="Strike", choices=["Bloodthirst"])],
                      slots=[dict(kind="spell", slot=73, value="Reckless Swings", where="key 1")])
        notes, gaps = [], []
        slots, macros = actions(raw, layout, notes, gaps, saved_fury=True)
        self.assertEqual(slots["73"], dict(type="spell", name="Slam", id=42))
        self.assertEqual(macros["Strike"], dict(body="/cast Custom\n"))
        self.assertEqual(macros["Empty"], dict(body=""))
        self.assertEqual(notes + gaps, [])

    def test_refresh_keeps_previous_worn_gear_distinct_from_plan(self):
        def snapshot(time, helm, enchant):
            head = dict(slot="head", id=helm, enchant=enchant, origin="worn")
            return dict(character=dict(name="Fixture"), capturedAt=time, talents=dict(saved=dict(spec="fury")),
                        gear=dict(trainer=[head], worn=[head, dict(slot="shirt", id=34, enchant=0)],
                                  planned=[dict(slot="chest", id=12, enchant=42)]))

        old = snapshot("2026-12-14 18:47:38", 16731, 0)
        fresh = snapshot("2026-12-14 20:04:23", 12640, 2543)
        repeated = deepcopy(fresh)
        planned = deepcopy(old["gear"]["planned"])
        preserve_fury_comparison(fresh, old)
        expected = dict(capturedAt=old["capturedAt"], worn=old["gear"]["trainer"])
        self.assertEqual(fresh["gear"]["previous"], expected)
        preserve_fury_comparison(repeated, fresh)
        self.assertEqual(repeated, fresh)
        self.assertEqual(fresh["gear"]["planned"], planned)
        self.assertEqual(simulator_gear(fresh)["gear"], [dict(slot="head", id=12640, enchant=2543)])
        for source in (dict(old, character=dict(name="Different")), dict(old, talents=dict(saved=dict(spec="arms"))),
                       dict(old, capturedAt="2026-12-15 04:30:00"), snapshot("2026-12-14 16:30:00", 12640, 2543)):
            target = snapshot("2026-12-14 20:04:23", 12640, 2543)
            preserve_fury_comparison(target, source)
            self.assertNotIn("previous", target["gear"])

    def test_worn_fury_preserves_plan_without_adding_owned_items_to_worn_set(self):
        items = json.loads((FIXTURES / "items.json").read_text())
        items["equipment"].append(dict(slotName="Shirt", name="Shirt", itemID=34, link="|Hitem:34::::"))
        notes = []
        selection = gear(**items, dual="Frostbite", assumptions=notes, gaps=[], saved_fury=True)
        self.assertEqual(notes, [])
        self.assertEqual([p["id"] for p in selection["planned"]], [12640, 2, 22384, 19103])
        self.assertEqual([p["id"] for p in selection["worn"]], [1, 2, 19323, 34])
        self.assertEqual(simulator_gear(dict(gear=selection)), dict(gear=[
            dict(slot="head", id=1, enchant=0), dict(slot="neck", id=2, enchant=42),
            dict(slot="mainHand", id=19323, enchant=75)]))

    def test_native_check_uses_captured_supplies_and_exact_talents(self):
        profile = dict(character=dict(race="Troll"), ragePotion="great", talents=dict(trainer=dict(string="201-05")))
        empty = dict(items=[], distinctItems=0, totalItems=0)
        self.assertEqual(simulator_args(profile, dict(inventory=empty)), [
            "sim", "--gear", "gear.json", "--race", "troll", "--talents", "201-05", "--rage-potion", "none",
            "--variation", "0", "--no-dynamite", "--starting-rage", "0", "--iterations", "5000", "--seed", "42"])
        full = dict(items=[dict(itemID=5633, count=2, name="Great Rage Potion"),
                           dict(itemID=18, count=1, name="SAF-T Clever Dynamite")], distinctItems=2, totalItems=3)
        args = simulator_args(profile, dict(inventory=full))
        self.assertEqual(args[args.index("--rage-potion") + 1], "great")
        self.assertNotIn("--no-dynamite", args)
        self.assertEqual(profile["ragePotion"], "great")

    def test_practice_mapping_does_not_invent_a_simulated_use(self):
        profile = dict(slots={"27": dict(type="macro", name="Throw")}, binds=[dict(slot=27, paged=False)],
                       macros={"Throw": dict(body="/use [@cursor] Dense Dynamite")},
                       gear=dict(trainer=[]), assumptions=[], gaps=[])
        uses = simulator_uses("Note: Unsupported trinket\nUse  Diamond Flask   1.00 per fight\n", profile["gaps"])
        bind_uses(profile, uses, practice={"SAF-T Clever Dynamite"})
        self.assertEqual(profile["macros"]["Throw"]["body"], "/use [@cursor] Dense Dynamite")
        self.assertEqual(profile["macros"]["Throw"]["trainerBody"], "/use [@cursor] SAF-T Clever Dynamite")
        self.assertIn("practice stock", profile["assumptions"][0]["usedInstead"])
        self.assertIn("@cursor", profile["assumptions"][0]["usedInstead"])
        self.assertEqual([g["id"] for g in profile["gaps"]], ["sim-0", "unbound-Diamond Flask"])
        self.assertEqual(uses, {"Diamond Flask": 1.0})

    def test_import_anchors_to_existing_character_when_default_changes(self):
        self.assertEqual(selected_character(FIXTURES / "character.json"), ("--character", "Example"))
        self.assertEqual(selected_character(FIXTURES / "no-profile-yet.json"), ())
