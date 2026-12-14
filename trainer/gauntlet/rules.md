# Gauntlet rules

## Goal

The owner plays their own troll Fury warrior the way they play it in World of Warcraft Forever, and it has to be better than playing it there. They move, turn, strafe, jump and steer with their keys and mouse, hold the game's camera, press their real key binds and macros, read their own interface, and fight one target-dummy boss on the game's combat rules, alone. Anything a player does with their character in a boss fight in the game can be done here, and each part of it has to feel better than it does in the game. A session ends with their numbers next to what the simulator expects for the same configuration, and a clear list of what to fix.

Basics come before polish. A build in which a basic of playing is missing is broken: the character cannot be moved, the camera cannot be steered, the charge does not cross the ground, a blow makes no sound. No piece counts as won on a broken build, however well its own slice measures. The first judgement of every round is a full session played the way the owner plays, from the pull to the results.

The boundary of this version: one place, one boss, solo. Later the owner wants light boss mechanics (fire on the ground to move out of, a debuff to react to, a cast to interrupt). Nobody builds those now, and nobody builds a wall against them either: `trainer/docs/DESIGN.md`, section "Designed for later: boss mechanics", lists what must hold so they can be added without a major refactor.

## The bar

World of Warcraft Forever as the owner actually plays it. The bar is put in front of every builder and critic as files, never as memory:

- `trainer/gauntlet/bar/combat/`: the owner's own events from five real boss pulls fought as Fury on 2026-12-13 (`index.json`, `pull_1.jsonl` to `pull_5.jsonl`). Each row has the time in seconds from the pull, the event, the spell, damage, crit and glancing flags, miss type, and for most rows the owner's rage and attack power at that instant. The log does not say which hand a damaging swing came from. The attack power column is known to read about 750 too high. Raid buffs, the boss's armor, movement and deaths in those pulls are unknown.
- `trainer/gauntlet/bar/screens/`: the owner's interface as it is now, captured from the live game window on 2026-12-14 at 3456x2234 (the window is 1728x1117 points). `live_combat_a.jpg`, `live_combat_b.jpg` and `live_combat_c.jpg` are in a fight, `live_out_of_combat.jpg` is between fights, and `live_crop_action_bars.jpg`, `live_crop_center_cues.jpg` and `live_crop_unit_frames.jpg` are full-size crops of the first. The owner has said this is what the trainer's interface should look like. A grey rectangle hides the chat window. In these captures the character is in an Arms build with a two-handed weapon and is fighting open-world monsters, so the abilities on the buttons differ from the Fury set; the layout, sizes, key labels and behaviour of the interface are the bar.
- `trainer/gauntlet/bar/motion/`: a screen recording of the live game window during real fights on 2026-12-14 (`game_live_1.mp4`, 30 frames a second) and frame sequences cut from it. It is the bar for how the game moves: swing and ability animation, hit feedback, floating numbers, button and cooldown feedback, camera.
- The owner's game files, read in place: key binds, bar slots and macros as imported in `trainer/profile/profile.json` (the saved bodies are the game's; `trainer*` fields are the trainer's Fury conversions).
- The repo's batch simulator (`forever sim`), which is checked against the reference simulator for this game.

The recording shows Arms with a two-handed weapon, not Fury with two weapons. Dual-wield swing animation has no recording yet.

## Lines

The look and feel of the fight is judged in narrow lines, each with its own builder and its own blind critic: the warrior's skeleton and proportions; the warrior's body; armor and weapons; animation clips; animation playback and strike timing; the target and its reactions; the yard and horizon; lighting and rendering; combat effects; camera; hit feedback and combat text. The remaining lines are combat rules, keys and macros, HUD, results and coaching, and setup. `trainer/gauntlet/lines/VISUAL.md` holds the working rules shared by the look-and-feel lines.

## Rules

1. The standard is to exceed the bar, not to match it. The owner's words on 2026-12-14: "The bar is literally WoW Forever, it needs to exceed that. It should exceed what it feels like to play WoW Forever." Ours beats the bar on a piece only when a person who plays the real game, shown both side by side on that piece, prefers ours: at least as correct, and visibly better to look at, clearer to read and better to the hand. "As good" is a loss. A critic who cannot say ours is better names what still makes the real game better.
2. The interface is matched in structure and the artwork stays original. Match the bar on what is where and how it behaves: which elements exist, their position and size as fractions of the window, their grouping and order, key labels, numbers, states (ready, cooling down, unusable, highlighted), timing and motion. Do not reproduce the game's own artwork: its character models, creatures, icon pictures, interface textures, fonts or sounds. Icons, frames and models are the trainer's own designs placed where the game places its own. A gap that could only be closed by copying artwork is out of bounds; name the craft problem behind it instead (lighting, contrast, silhouette, hierarchy, spacing, timing).
3. Game rules come from the bar files and the repo (`src/sim.rs`, `src/talents.rs`, `CLAUDE.md`), never from memory. This game differs from Classic.
4. A critic judges only what is in front of it: the running product, its real pixels, its test results, its output files. A critic reads no builder report, note or log.
5. A critic's verdict has four parts: which side is better on this piece and why; the single biggest remaining gap, stated so a builder can act on it; the evidence (file, number, screenshot region); and what would prove the gap closed.
6. A builder fixes the named gap and nothing else, inside its own folder, and says what it changed. No code comments. No git commits.
7. Unknowns are recorded as gaps with the default used. No silent guesses.
