# Profile importer

## Built

Run `python3 build_profile.py` from `trainer/profile` to refresh `profile.json`, `gear.json` and `sim-check.txt`. The importer uses the Python standard library, reads Lua tables without executing them and preserves the saved actions and macro bodies alongside trainer overrides.

Quanta, level 60 Troll Warrior. Snapshot 2026-12-14 09:31:15, bank 2026-12-14 06:17:04. Imported 83 binds (71 file entries including NONE clears and 12 client defaults), 97 slots, 54 macros, eight bars, 14 assumptions and five gaps. The HUD uses Quanta’s Default profile and Swingsmith’s single settings table. The client window is 2886x1624.

### Trainer gear

| Slot | Item | ID | Enchant | Origin |
| --- | --- | ---: | ---: | --- |
| head | Lionheart Helm | 12640 | 2543 | planned-and-owned |
| neck | Mark of Fordring | 15411 | 0 | planned-and-owned |
| shoulder | Spaulders of Heroism | 226858 | 0 | planned-and-owned |
| back | Howler's Furs | 272414 | 0 | planned-and-owned |
| chest | Timbermaw Tunic | 252484 | 928 | planned-and-owned |
| wrist | Battleborn Armbraces | 12936 | 927 | planned-and-owned |
| hands | Gauntlets of Heroism | 226861 | 927 | planned-and-owned |
| waist | Valiant's Waistguard | 272403 | 0 | planned-and-owned |
| legs | Legplates of Heroism | 226859 | 2543 | planned-and-owned |
| feet | Battleboots of Heroism | 226857 | 0 | planned-and-owned |
| finger1 | Cutthroat's Signet | 272408 | 0 | planned-and-owned |
| finger2 | Don Julio's Band | 19325 | 0 | planned-and-owned |
| trinket1 | Heart of Wyrmthalak | 22321 | 0 | planned-and-owned |
| trinket2 | Darkmoon Card: Maelstrom | 19289 | 0 | planned-and-owned |
| mainHand | Persuader | 22384 | 1900 | planned-and-owned |
| offHand | Frostbite | 19103 | 1900 | off-hand-macro |
| ranged | Bloodseeker | 19107 | 0 | planned-and-owned |

## How it was checked

All commands ran from `trainer/profile`.

- `python3 -m unittest` passed all seven fixture tests covering bindings, cleared defaults, all bar offsets, enchants, gear choices, two-handed conflict, Lua conversion and saved action preservation.
- `python3 build_profile.py` succeeded on the real files and printed `83 binds, 97 slots, 54 macros, 14 assumptions, 5 gaps`.
- The importer ran `/Users/quanta/forever/target/release/forever sim --gear gear.json --race troll`. It returned 906.01 DPS (+/- 0.71) over 20,000 fights of 180 seconds and printed no unmodeled-effect notes. Full output is in `sim-check.txt`.
- `python3 check_snapshot.py` passed comparisons against the live saved files for macro bodies, slot names and IDs, macro references, stance pages, Fury overrides, 17 owned items and enchants, and account privacy.
- `python3 check_contract.py` passed strict TypeScript checking of the generated literal against `../contracts/profile.ts` with no diagnostics.

## Gaps

| id | text | usedInstead | howToConfirm |
| --- | --- | --- | --- |
| name-38 | Saved slot 38 has no name. | Mount 38 | Check the slot in game. |
| layout | Cannot verify Edit Mode scale, rows and visibility. Relative anchors include MultiBarBottomLeft, MultiBarBottomRight, MultiBarRight, StanceBar. | Leave positions and visibility null for the standard layout. | Compare with an in-combat screenshot. |
| client-uiScale | uiScale is absent from the saved settings. | Leave unset in the profile. | Check the in-game setting. |
| client-SpellQueueWindow | SpellQueueWindow is absent from the saved settings. | Leave unset in the profile. | Check the in-game setting. |
| client-ActionButtonUseKeyDown | ActionButtonUseKeyDown is absent from the saved settings. | Leave unset in the profile. | Check the in-game setting. |

## Assumptions

| id | text | usedInstead | howToConfirm |
| --- | --- | --- | --- |
| talents | Saved build is arms. | Standard dual-wield Fury 30303213002-050530045122100231. | Confirm the Fury talent string or capture a Fury snapshot. |
| strike | KeybindMap lists Bloodthirst for the Fury Strike macro. | Cast Bloodthirst through Strike. | Capture the bars and macros in Fury. |
| slot-73 | KeybindMap places Reckless Swings at Battle Stance, key 1. | Use Reckless Swings in slot 73 over Slam. | Capture the bars and macros in Fury. |
| slot-85 | KeybindMap places Reckless Swings at Defensive Stance, key 1. | Use Reckless Swings in slot 85 over Slam. | Capture the bars and macros in Fury. |
| slot-97 | KeybindMap places Reckless Swings at Berserker Stance, key 1. | Use Reckless Swings in slot 97 over Slam. | Capture the bars and macros in Fury. |
| saved-83 | Death Wish is absent from the saved spellbook. | Keep its saved slots for standard Fury. | Capture the bars and macros in Fury. |
| gear | There is no saved Fury set. | Use owned plan items, the dual off hand and worn fallbacks. | Confirm the Fury set in the gear editor. |
| gear-head | Saved head is Helm of Valor. | Lionheart Helm from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-neck | Saved neck is Beads of Ogre Might. | Mark of Fordring from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-chest | Saved chest is Premier Mortarplate Armor. | Timbermaw Tunic from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-trinket1 | Saved trinket1 is Greater Insignia of the Horde. | Heart of Wyrmthalak from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-trinket2 | Saved trinket2 is Diamond Flask. | Darkmoon Card: Maelstrom from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-mainHand | Saved mainHand is The Unstoppable Force. | Persuader from the owned Fury plan. | Confirm the Fury set in the gear editor. |
| gear-offHand | Saved offHand is empty. | Frostbite from the KeybindMap dual off hand. | Confirm the Fury set in the gear editor. |

## Contract changes

None.

## Needs

No missing dependencies. Refresh requires the installed wow-state command, local game files and release simulator. The optional contract check uses the installed tsc.

## Not done

Exact bar geometry and visibility remain unresolved. The importer leaves absent client settings unset. Fury choices are provisional until confirmed in a Fury snapshot or gear editor. The Lua reader supports the observed data tables, not arbitrary Lua programs.
