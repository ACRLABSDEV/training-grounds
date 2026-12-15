# CLAUDE.md

Fury warrior practice trainer for World of Warcraft: Forever, with the damage simulator and pre-raid gear optimizer it runs on. `README.md` covers the trainer and the layout, and `docs/simulator.md` covers the simulator's commands and engine. This file covers two things the code does not tell you: how to read the player's real character, and how Forever's Fury warrior differs from Classic.

## The character's real state: WoWState

The WoWState addon (CurseForge project `wowstate`) saves the player's character to disk, and the `wow-state` command reads it. When a question depends on what the character really has (gear, talents, stats, bags, bank, gold, professions, quests, reputations, action bars, macros), read it before answering. Do not ask the user to list things, and do not treat `results/*.json` as their gear: those files are optimizer output.

```
wow-state --only character,stats,equipment,talents   # compact JSON, the usual call
wow-state --summary                                  # short text digest
wow-state --section equipment                        # one section, raw, with item links
wow-state --list                                     # characters in the file; * marks the default
wow-state --character NAME --only inventory,bank     # an alt, or other sections
```

- Run the installed `wow-state` directly. Do not use `uvx wow-state`: it downloads whatever version is newest on every call.
- It finds the saved file by itself (`_forever_/WTF/Account/<account>/SavedVariables/WoWState.lua`). The full output is about 35 KB, so pick sections with `--only`: character, location, stats, talents, equipment, inventory, bank, skills, recipes, quests, spellbook, actionBars, macros, buffs, debuffs, reputations, currencies, collections, pvp.
- Check freshness on every read. The game writes the file only on `/reload`, logout or exit, so the data is a snapshot. `snapshot.capturedAt` says when it was taken, and `snapshot.bankCapturedAt` covers the bank. If it is older than the question needs, ask the user to type `/wowstate` in game (it saves and reloads the interface, and does nothing during combat), then read again.
- `equipment` is whatever was worn at capture. That can be a tank set, a riding trinket or a fishing pole, with the damage pieces sitting in `inventory`. Say which pieces you counted as the damage set.
- Bank contents exist only after the bank was opened, and recipes only after each profession window was opened. Nothing records whether an item is soulbound, and there are no auction prices.
- Enchants appear only in the raw section. In `link`, the number after the item ID (`Hitem:<item>:<enchant>:`) is the enchant ID, and it is empty when there is none.
- `talents.nodes` lists each talent taken with its rank. To simulate that build, write the `--talents` string in the order `Talents::parse` uses in `src/talents.rs`. Without `--talents`, `sim` uses the standard Fury build.

To simulate the worn gear, turn `wow-state --section equipment` into a gear file in the scratch folder: `{"gear": [...]}` with one entry per item holding `slot` (the `slotName` with its first letter lowercased, such as `head`, `finger1`, `mainHand`; skip `Shirt` and `Tabard`), `id` (the `itemID`) and `enchant` (from the link, 0 when empty). Then run `./target/release/forever sim --gear FILE --race RACE`, where RACE is `character.race` in lowercase without spaces. `sim` prints a note for every worn effect it does not model.

## Fury warrior: what Forever changed from Classic

Forever launched on 2026-11-04, after the model's training data ends, and it rewrote much of Classic. Classic knowledge gives wrong answers here. Check a rule in `src/sim.rs`, `src/talents.rs` or the reference simulator [wowsims/forever](https://github.com/wowsims/forever) before stating it. This list was reviewed on 2026-12-09 against reference commit `b228273`, and game patches can move the numbers.

### Combat rules

- Rage from a swing depends on weapon speed, not damage: 3.46 x speed for a one-handed main hand, 4.5 x speed for a two-hander, and half the one-hand figure for the off hand, all doubled on a crit. In Classic, rage followed damage dealt, so a hard-hitting weapon earned more.
- Hit, crit, haste and expertise are ratings on gear: 10 hit, 14 crit, 10 haste and 10 expertise rating per 1%. Classic gear gave hit and crit as plain percent and had no haste or expertise. Expertise lowers the target's dodge and parry. Armor penetration is a rating too (5.92 per 1% of the target's armor).
- Abilities stop missing a level 63 boss at 8% hit (80 rating); Classic needed 9%. Dual-wield white swings keep gaining up to 27%.
- No race has a weapon skill bonus, so every warrior takes the same glancing blows on a boss: 40% of white swings, for 55 to 75% damage.
- Unchanged from Classic at 300 weapon skill: a boss removes 4.8% crit, dodges 6.5% of attacks from behind, and dual wielding adds 19% miss to white swings.
- A single-target strike (Bloodthirst, Heroic Strike, Overpower, Hamstring) that misses or is dodged or parried refunds 80% of its rage. Whirlwind refunds nothing. A failed Execute costs its full base rage but keeps the extra rage.

### Abilities

- Bloodthirst deals 45% of attack power plus 48 and gives 10% movement speed for 10 s. It no longer heals; the heal moved to the Gore Drinker talent.
- Whirlwind hits with both weapons. In Classic it used the main hand only.
- Battle Shout gives 116 attack power at rank 6 (trainer) or 140 at rank 7 (book), reaches the whole raid within 20 yards, and lasts 3 minutes. Classic: 193 or 232, party only, 2 minutes.
- Tactical Mastery is a baseline ability: 10 rage survives a stance change, or 25 with 3 points of Improved Tactical Mastery. Classic: none, or 25 with 5 talent points.
- Death Wish adds 5% damage taken instead of lowering armor and resistances.
- Rend scales with attack power: each tick adds 2% of it.
- Slam has a 15 s cooldown, which Classic did not have. Only the Arms rotation uses it.
- Victory Rush exists: after a kill, a free attack for 15% of attack power that heals 10% of maximum health.
- Windfury Totem at rank 3 gives a main-hand hit a 20% chance of an extra attack with 246 attack power, and reaches the whole raid within 30 yards. Classic: 315 attack power, party only.
- For tanking: Defensive Stance adds 80% threat (Classic 30%), Thunder Clap works in Defensive Stance, and the Vanguard talent allows Charge there.

### Talents

The trees hold 17 Arms, 18 Fury and 18 Protection talents. `src/talents.rs` has their order and rank limits.

- New in Fury: Reckless Swings (1 point; costs 25% of base health, 15 s cooldown, 1 s global cooldown; the next 4 melee swings within 8 s each give 5 extra rage), Furious Precision (3 points; 4, 7 or 10% off-hand hit), Improved Whirlwind (2 points; 1 or 2 s off the cooldown and 15 or 30% more damage to the closest enemy), Gore Drinker (2 points; small self-heals after Bloodthirst and rage cooldowns), Lingering Rage (5 points; slower rage decay out of combat).
- Changed in Fury: Flurry has 3 points for 10, 20 or 30% (Classic 5 points). Unbridled Wrath is 12% per point, 60% at 5 (Classic 40%). Enrage is 2% damage per point, 10% at 5, with a 30% chance after any damaging hit taken (Classic 25% damage, only after being crit). Dual Wield Specialization also adds 10% off-hand rage per point. Improved Execute takes 3 or 5 rage off. Booming Voice cuts shout cost by 5% per point instead of adding duration.
- Gone from Fury: Improved Battle Shout, Improved Demoralizing Shout and Improved Cleave. Improved Slam moved to Arms with 2 points.
- Arms: Weaponmaster (5 points) replaces the four weapon specializations: axes and polearms gain 1% crit per point, maces and staves ignore 3% armor per point, swords get a 1% per point chance of an extra attack. New: Spearing Strike (1 point; Battle Stance, 15 rage, 20 s cooldown, 75% weapon damage, doubled against giants, dragonkin and mounted targets) and Bloodthrill (2 points; a 10 or 20% chance for main-hand swings on a target with your Rend to open Overpower). Two-Handed Weapon Specialization is 3 points at 2% each. Improved Rend is 12, 23 or 35%.
- The standard dual-wield build is 17/34/0, `30303213002-050530045122100231`. Arms: Improved Heroic Strike 3, Improved Rend 3, Improved Tactical Mastery 3, Improved Overpower 2, Anger Management, Deep Wounds 3, Impale 2. Fury: Cruelty 5, Unbridled Wrath 5, Furious Precision 3, Enrage 4, Dual Wield Specialization 5, Reckless Swings, Improved Execute 2, Improved Berserker Rage 2, Death Wish, Improved Whirlwind 2, Flurry 3, Bloodthirst.

### Rotation

This is the reference's default for one target. Before the pull: Berserker Rage, Bloodrage, Battle Shout, Reckless Swings, then Charge or Intercept. After that, highest priority first:

1. Sunder Armor to 5 stacks, if nobody else applies it.
2. Death Wish, the racial and trinkets, timed so the last use ends with the fight.
3. Overpower after a dodge when rage is 40 or less, swapping to Battle Stance and back.
4. Execute below 20% health.
5. Whirlwind.
6. Bloodthirst.
7. Heroic Strike at 40 rage or more.
8. Rend from Battle Stance at 40 rage or less, outside execute range.
9. Hamstring, only to fish for Windfury Totem procs.
10. Reckless Swings whenever it is ready, then Bloodrage, Berserker Rage for its rage, and Battle Shout if nobody else keeps it up.

Whirlwind ranks above Bloodthirst, the reverse of Classic. Overpower and Rend weaving are part of the default because some rage now survives a stance change.

### Races

Racial abilities were reworked and none gives weapon skill. Human: 1% crit. Dwarf: 1% hit and 5% damage to beasts. Orc: Blood Fury, 10% attack power for 15 s every 2 minutes. Troll: Berserking, a flat 10% attack speed for 15 s every 3 minutes, and 5% damage to beasts. Night Elf: Elune's Light, 10% crit for 15 s every 3 minutes. Gnome: Eureka!, 10% ability damage and 10% lower rage costs for 8 s every 2 minutes. Forever adds two races, High Order Skyborne (Alliance) and Windshaper Skyborne (Horde), each with 2% haste and 5% damage to elementals.
