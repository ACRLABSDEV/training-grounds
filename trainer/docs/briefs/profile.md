# Brief: profile importer

Working directory: `/Users/quanta/forever/trainer/profile`. Write only here. You may read the game folder and run `wow-state` and `/Users/quanta/forever/target/release/forever`.

## Goal

`build_profile.py` (Python 3 standard library only) reads the player's real game files and writes `profile.json` in the shape of `Profile` in `../contracts/profile.ts`, with every assumption and every gap listed. Running it again after a new snapshot refreshes the profile.

## Sources

- `wow-state --only character,stats,talents`, `wow-state --section equipment`, `--section inventory`, `--section bank`, `--section actionBars`, `--section macros`, `--section spellbook`. Run the installed command directly. The snapshot time is `snapshot.capturedAt`. In a raw item `link`, the number after the item id (`Hitem:<item>:<enchant>:`) is the enchant id, empty when there is none.
- Game folder: `/Applications/World of Warcraft/_forever_`. Under `WTF/Account/<account>/`: `bindings-cache.wtf` (only the binds that differ from client defaults; lines `bind KEY COMMAND`), `config-cache.wtf`, `edit-mode-cache-account.txt`, `SavedVariables/ForeverWarriorHUD.lua`, `SavedVariables/SwingsmithForever.lua`. Under the character folder `<account>/<realm id>/Quanta-*/`: `config-cache.wtf`, `edit-mode-cache-character.txt`, `SavedVariables/KeybindMap.lua` (a saved report with `facts.offHands`). `WTF/Config.wtf` holds machine settings. `Interface/AddOns/KeybindMap/Data.lua` holds the layout rules: the `Strike` macro's `choices` per spec and where talent abilities sit.
- Never write the account folder's name into any output. Use `<account>`.

## Rules

- Binds: the file's binds are `origin: "bindings-file"`. Add the client defaults the file leaves out for `ACTIONBUTTON1` to `12` (keys `1 2 3 4 5 6 7 8 9 0 - =`) as `origin: "client-default"`, unless the file rebinds or clears that key. Resolve each bind to a slot with `SLOT_RULES` from the contract; `ACTIONBUTTON` binds are `paged: true` with `slot: null`.
- Stance pages: Battle 73, Defensive 85, Berserker 97 (`pageFirstSlot` in `Data.lua` confirms them; read it from there).
- Slots and macros: as saved. Do not rewrite the saved body. Trainer changes go in `trainerName`, `trainerBody` and `trainerReason`.
- The saved character is in an Arms build with a two-hander. The trainer is for Fury, so apply these conversions and record each one in `assumptions`:
  - Talents: `talents.saved` from the snapshot with its spec named; `talents.trainer` is the standard Fury build `30303213002-050530045122100231`, origin `assumed-standard-fury`.
  - `Strike` macro: `trainerBody` casts Bloodthirst, as `Data.lua` lists for a Fury build.
  - Reckless Swings and any other Fury ability missing from the saved bars: place it where `Data.lua` puts it for a character who knows it, if that can be read from the file with certainty. Otherwise leave it unbound and record a gap.
  - Gear for the trainer. No saved Fury set exists. For each slot use the piece from the player's stated plan (below) if an item with that name is in equipment, inventory or bank, with its real enchant, origin `planned-and-owned`. Otherwise the worn piece, origin `worn`. The off hand is the weapon named in `facts.offHands.dual` if owned, origin `off-hand-macro`. A two-handed main hand cannot stay with an off hand: if no planned one-hander is owned, record a gap and leave the main hand as worn. Plan: Lionheart Helm; Mark of Fordring; Spaulders of Heroism; Howler's Furs; Timbermaw Tunic; Battleborn Armbraces; Gauntlets of Heroism; Valiant's Waistguard; Legplates of Heroism; Battleboots of Heroism; Cutthroat's Signet; Don Julio's Band; Heart of Wyrmthalak; Darkmoon Card: Maelstrom; Persuader (main hand); Frostbite (off hand); Bloodseeker (ranged).
- Bars: one entry per bar. Decode positions from the Edit Mode cache files if their format can be read reliably; otherwise `position: null` and one gap.
- HUD: the active profile tables of the two addons, converted to JSON as they are.
- Client: window resolution, interface scale if set, and the settings that shape play if present (`SpellQueueWindow`, `ActionButtonUseKeyDown`, `countdownForCooldowns`, `enableFloatingCombatText`, `cameraDistanceMaxZoomFactor`, `nameplateShowEnemies`). A setting that is absent from the files is a gap, not a default you fill in.
- Also write `gear.json` in the simulator's gear-file form (`{"gear": [{"slot": "head", "id": 1, "enchant": 0}]}`, slot names are the `slotName` with its first letter lowercased; skip `Shirt` and `Tabard`) for the trainer set, run `/Users/quanta/forever/target/release/forever sim --gear gear.json --race troll`, and copy every note it prints about an effect it does not model into `gaps`. Save the full output as `sim-check.txt`.

## Checks

`python3 -m unittest` in this folder, with small fixture files you write: bind parsing and default filling (including a default key the file clears), slot resolution for each bar, enchant extraction from a link, the gear choice rule (planned and owned, worn fallback, two-hander conflict), and Lua table to JSON conversion. Then run the importer on the real files and report the counts: binds, slots, macros, assumptions, gaps.

## Report

Besides the common sections, print the trainer gear set slot by slot with each origin, and the full list of assumptions and gaps as they appear in `profile.json`.
