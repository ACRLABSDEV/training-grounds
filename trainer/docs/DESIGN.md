# Fury rotation trainer: design and plan

Written 2026-12-14. Owner of this document: the coordinating agent. Agents read it before their brief.

## What it is

A desktop practice window where the player fights one target-dummy boss with their real key binds, macros and character, on the same combat rules the repo's simulator uses. A session ends with the player's numbers next to what the simulator expects for the same configuration, and a ranked list of what to fix.

Solo practice only. No raid encounters, no other players, no network play.

## Boundaries

- Combat rules, item data and talents come from this repo (`src/`, `data/`, derived from wowsims/forever under its licence). Forever differs from Classic; nobody states a rule from memory. Check `src/sim.rs`, `src/talents.rs` and the project `CLAUDE.md`.
- Key binds, bar contents, macros and interface settings come from the player's own game files.
- All art is original: models, textures, icons, interface skin, fonts and sounds are made for this project. Nothing is copied or extracted from the game client, and nothing imitates the game's character models, icons or interface art. The interface reproduces placement and behaviour (where bars sit, what a button shows while on cooldown), in our own visual style.
- Anything unknown is recorded as a gap with the default used in its place. No silent guesses.

## Inputs

| Input | Source | State on 2026-12-14 |
| --- | --- | --- |
| Character, stats, talents, worn gear, bags, bank | `wow-state` (WoWState addon snapshot) | Captured 09:31. Troll Warrior, level 60. Talents and weapon are the Arms two-hander setup |
| Key binds | `WTF/Account/<account>/bindings-cache.wtf` | 71 lines, last changed 2026-12-05. Holds only binds that differ from client defaults |
| Bar slots and macros | `wow-state --section actionBars`, `--section macros` | 97 filled slots, 54 macros |
| Layout rules by spec | `Interface/AddOns/KeybindMap/Data.lua` and its per-character saved report | Version 23. Says which spell the `Strike` macro casts per spec and which off hand each stance macro equips |
| Cue addons | `SavedVariables/ForeverWarriorHUD.lua`, `SwingsmithForever.lua` | Present |
| Bar positions | `edit-mode-cache-account.txt`, `edit-mode-cache-character.txt` | Present, format to be decoded |
| Client settings | `Config.wtf`, `config-cache.wtf` | Window 2886x1624, cooldown numbers on, combat text on |
| Rules and data | `src/`, `data/` | Engine builds to WebAssembly; 2,000 fights take 0.14 s there |

## Known gaps

1. Fury talents. The snapshot holds an Arms build. Default: the standard Fury build `30303213002-050530045122100231`. Fill: the player's Fury talent string, or a snapshot taken while in Fury.
2. Fury gear set. No saved set exists (ItemRack has no `Damage` set). Default: the player's stated plan of 2026-12-07 where the piece is owned, otherwise the worn piece. Fill: the player confirms the set in the gear editor.
3. Bars were saved while in Arms. `Strike` casts Mortal Strike; Bloodthirst and Reckless Swings have no confirmed slot. Default: the KeybindMap layout's rule for a Fury build. Fill: a snapshot taken in Fury.
4. Screen placement of bars and frames. The game was not running, so there is no capture of the real screen. Default: positions decoded from the Edit Mode cache if possible, otherwise a standard layout. Fill: one screenshot of the game in combat.
5. Cast-on-key-down, spell queue window and latency are not set in the saved client settings. Default: cast on key down, 400 ms queue window, no added latency, all adjustable. Fill: the player confirms.
6. Mechanics the engine does not model (listed by the engine per worn item, plus movement, range and facing). Default: shown as "not modeled" in the trainer. Fill: milestone 3.
7. Target health. The engine defines the execute phase by fight time, not by a health pool. The dummy's health bar therefore follows fight time. Kept on purpose so the session and the expectation use one rule.
8. What "for ChatGPT" means for packaging. Default: a desktop window, because the player's binds use Cmd plus number keys, which a browser tab reserves. A research task reports what an app inside ChatGPT can and cannot do.

## System design

```
game files ──> profile importer ──> profile.json ──┐
                                                    ├──> desktop app (Electron window)
repo engine (Rust) ──> live session ──> WebAssembly ┤      input → macros → commands
                        expectation, analysis       │      3D scene (three.js) + HUD (React)
Blender scripts ──> .glb models + manifest ─────────┘      results and analysis screens
```

- **Engine** (`src/live.rs`, `trainer/engine-wasm`). A live session wraps the existing `Sim`. Time advances in frame-sized slices; white swings, procs, ticks and auras run from the existing event loop; the scripted rotation is replaced by the player's presses, which go through the same cast functions. An autopilot mode runs the scripted rotation through the same path, which is how parity with the batch simulator is tested and how "watch the script play" works. The expectation is the batch simulator on the same configuration. An advisor answers "what would the script press now" by running one scripted decision on a copy of the state.
- **Contracts** (`trainer/contracts/engine.ts`, `profile.ts`). The only shared interface between workstreams. Field names are fixed; additions are allowed, renames are not.
- **Profile importer** (`trainer/profile`). Reads the game files and writes `profile.json` with every assumption and gap listed.
- **App** (`trainer/app`). Electron window (captures Cmd, Alt and wheel binds), React HUD, three.js scene. Input turns a key into a bar slot (paging by stance), a slot into a spell, item or macro, and a macro into engine commands through a small interpreter for the macro conditions the player uses.
- **Art** (`trainer/art`). Blender Python scripts generate every model and texture and export glTF. Rebuilding is one command.

Why these choices: WebAssembly keeps one rules implementation for the desktop window and any browser or ChatGPT surface. Electron is chosen over Tauri because Chromium gives dependable key capture, pointer lock and WebGL2, and the engine needs no native side. The HUD is hand-built because game action bars are not in any component registry; the configuration and results screens of milestone 2 use the owner's ReUI design system.

## Milestones

1. **First fight** (validation milestone). One 3-minute session in the desktop window: original yard, dummy boss and warrior; the player's binds and macros; engine-driven swings, rage, global cooldown, cooldowns, stances, Heroic Strike queue and execute phase; results with DPS and per-ability numbers against the expectation, and a findings list. Configuration comes from `profile.json` and defaults.
2. **Configure**. Editors for gear, enchants, buffs, debuffs, consumables, rotation settings and encounter basics; presets; re-import of the profile; expectation recomputed on every change.
3. **Feel**. Movement, range and facing; damage taken (for Enrage and rage from hits); simple encounter mechanics (forced downtime, movement windows); sounds; animation and camera polish.
4. **Coach**. Decision-by-decision comparison with the script, timeline replay, measured cost of each mistake by re-simulation, history across sessions, drills.
5. **Packaging**. App bundle, and the ChatGPT surface the research supports.

## Milestone 1 acceptance

- `cargo test --release` passes, including: autopilot through the live session reproduces `Sim::run` exactly for the same seed over many seeds and uneven time slices.
- The WebAssembly build passes its Node smoke script.
- App unit tests pass: key naming, slot paging by stance, and the player's real macros (for example `OPweave` swaps to Battle Stance on the first press and casts Overpower on the second).
- A headless run plays an autopilot session and a scripted-input manual session to the results screen and saves screenshots and the report JSON.
- The art build runs from scripts and its previews were reviewed.
- Every assumption and gap is visible on the start screen.

## Workstreams and owners

| Workstream | Folder it may write | Brief |
| --- | --- | --- |
| Engine and WebAssembly | `src/live.rs`, `src/sim.rs`, `src/lib.rs`, `tests/live.rs`, `trainer/engine-wasm/` | `briefs/engine.md` |
| Art | `trainer/art/` | `briefs/art.md` |
| App | `trainer/app/` | `briefs/app.md` |
| Profile importer | `trainer/profile/` | `briefs/profile.md` |
| ChatGPT research | `trainer/research/` | `briefs/research.md` |

The coordinator reviews every report, runs the checks outside the sandbox, copies art and engine outputs into the app, and owns the contracts.

## Designed for later: boss mechanics

Decided with the owner on 2026-12-14. The boundary of the first version stands: one place, one boss, solo, with full control of the character. After that works, the owner wants light boss mechanics: fire on the ground to move out of, a debuff on the player to react to, a cast to interrupt, and the like. None of it is built now. What is built now must not need a major refactor when it arrives, which means seven things hold from the moment movement is added:

1. Position is a place, not a distance. The warrior and the boss each have a position and a facing on the yard; distance, range and "in front or behind" are derived from them. Ground effects need places.
2. The fight is described as lists, not fixed slots. The engine's snapshot and events describe actors, the auras on each, casts in progress and areas on the ground as lists, even while a list holds one entry or none. The scene, the interface and the sound draw whatever the lists hold (a cast bar when the target casts, a marked area when one exists) instead of assuming one silent dummy.
3. The player can be hurt. The warrior has health and takes damage through one path, even though almost nothing uses it yet.
4. The encounter is data. A fight is the dummy plus a list of timed or health-triggered events, empty today, edited on Setup's Encounter tab and saved with the configuration. Adding a mechanic of an existing kind is a change to data, not to code.
5. The expectation plays the same fight. The batch simulator and the scripted player run the same encounter list with a stated reaction time, so the expected figure stays comparable when a mechanic forces movement or an interrupt.
6. Answers are real commands. Interrupts and reactive abilities the owner has bound, Pummel among them, are commands with their real costs, cooldowns and stance rules, not "not modelled".
7. The analysis speaks in obligations. A finding has one shape: the fight asked for something at a time, the player answered at a time or not at all, and it cost this much. A missed Whirlwind and three seconds standing in fire are the same kind of finding.

Today's engine contract is flat and has one silent target (`distance`, `targetHealthPct`, `auras`, `targetAuras`, no player health, no positions, no target casts, no areas). The movement work changes the first of these anyway; it should change it into the shape above.

