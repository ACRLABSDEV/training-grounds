# Brief: engine live session and WebAssembly API

Working directory: `/Users/quanta/forever`. You may write `src/live.rs`, `src/sim.rs`, `src/lib.rs`, `src/run.rs` (only if needed for the wasm target), `tests/live.rs`, and everything under `trainer/engine-wasm/`. Nothing else.

Build with `CARGO_TARGET_DIR=trainer/.target/native cargo test --release` so the owner's `target/` folder is untouched.

## Goal

Let a person play the fight in real time on the existing engine, and expose that to JavaScript.

Today `Sim::run` plays a whole fight with a scripted rotation (`rotate`, `next_action`). Read `src/sim.rs` fully before designing: `next_event`, `step`, `prepull`, `reset`, the `cast_*` functions, `swap_stance`, `heroic_strike`, the on-use loop at the top of `next_action`.

## Part 1: `src/live.rs`

A `LiveSession` that wraps `Sim` and offers:

- Two modes. `Manual`: the scripted rotation never runs; the player's presses decide. `Autopilot`: the scripted rotation runs exactly as in `Sim::run`.
- `start()`, then `advance(seconds)`: process every engine event up to the new time in order, fire a queued press at the moment it becomes legal, and return the events that happened (shape: `CombatEvent` in `trainer/contracts/engine.ts`).
- `press(command)`: cast now, queue, or deny with a reason (`DenyReason` in the contract). A press on a global-cooldown ability that arrives within the queue window before the global cooldown ends is queued and fires when it ends. Only one press is queued; a newer one replaces it.
- Commands: every player action the engine models. At least Bloodthirst, Whirlwind, Execute, Overpower, Hamstring, Rend, Sunder Armor, Heroic Strike (queue on next swing), the stance changes the engine supports, Bloodrage, Berserker Rage, Death Wish, Reckless Swings, Recklessness, Battle Shout, the racial, and each on-use item, trinket, potion and explosive the built player carries. `commands()` lists them with name, spell names as the game spells them, rage cost, stance requirement, cooldown and whether they use the global cooldown.
- One source of truth. A manual cast must run the same code as the scripted cast: same cost, cooldown, refund, proc and aura handling. Refactor the scripted rotation to call shared functions; do not copy formulas into `live.rs`.
- The start of a manual fight matches the scripted fight under the same options: if the options ask for pre-pull actions, apply what `prepull()` applies. Report exactly what that is.
- The fight length and the start of the execute phase come from the same `reset` rule as the batch simulator. Target health percent for display is `1 - t / end`.
- `snapshot()`: the `Snapshot` shape in the contract, cheap enough to call every frame.
- `advise()`: the command the scripted rotation would choose at this instant, found by running one scripted decision on a clone of the state. `Sim` already derives `Clone`. Record the advised command beside every global-cooldown press.
- `finish()`: the `SessionReport` shape. `gcdIdleSeconds` is time with the global cooldown free during the fight; `castableIdleSeconds` is the part of it during which `advise()` named a global-cooldown ability.
- Event recording must cost nothing in the batch simulator. Measure `./target/release/forever sim` style throughput (20,000 fights of the reference player) before and after your change and report both numbers; a slowdown over 3% is a defect to fix.

## Part 2: tests in `tests/live.rs`

- Parity: an autopilot session advanced in 1/60 s slices, and again in uneven pseudo-random slices, gives exactly the same total damage, fight length and per-source tally as `Sim::run` with the same seed, for at least 20 seeds with the reference player (`reference::test_settings()`, `reference::test_gear()`).
- Manual with no presses for 60 s: ability sources have zero casts, white swings do not.
- Legality: Bloodthirst with too little rage is denied for rage; once rage allows, it casts, starts the global cooldown and its own cooldown; an immediate second press is denied for the global cooldown or queued, according to the queue window.
- Stance: Overpower in Berserker Stance is denied for stance; a stance change loses rage as the engine's rule says.
- Queue: a press 0.2 s before the global cooldown ends is reported as queued and its cast event carries the time the global cooldown ended.
- The nine existing tests in `tests/engine.rs` still pass unchanged.

## Part 3: `trainer/engine-wasm/`

A skeleton crate exists and builds (`./build.sh`, which uses the rustup toolchain and wasm-pack; if the sandbox blocks it, run `PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=trainer/.target/wasm cargo check --target wasm32-unknown-unknown` from the crate folder and say so). Replace `src/lib.rs` with the real API:

- Exports exactly as listed in `WASM_EXPORTS` in `trainer/contracts/engine.ts`. JSON strings in and out. Errors become JavaScript errors with a useful message.
- `TrainerConfig` maps onto `Settings`, `Gear` and `Encounter`. The keys inside `buffs`, `debuffs`, `consumables` and `rotation` are the Rust field names of `Buffs`, `Debuffs`, `Consumables` and `Options` in camelCase. `default_config(race)` returns a complete config with the same defaults the `forever sim` command uses and the standard Fury talents. `describe_config()` returns one `ConfigField` per editable field so an editor can be generated from it.
- `expectation`: run the batch simulator on the config. Rayon has no threads on this target; use a sequential path there. Return mean, standard deviation and the 10th, 50th and 90th percentile of per-fight DPS, and the per-fight average tally.
- `analyze(report, expectation)`: findings ranked by DPS gap. At least: each damage source where the player's DPS is below the expectation (with casts, yours and expected), rage wasted at the cap, idle global cooldown time, denied presses by reason, missed Overpower windows, Heroic Strike queue use, agreement with the advisor and the three most frequent mismatches. Each finding states numbers from the report, never a guess. Test it in Rust with constructed reports.
- `catalog()`: items with id, name, slot, item level and quality, enchants, and race names.
- `test.mjs`: a Node script that loads `pkg`, creates a session from the default config, autopilots 30 s in 1/60 s steps, takes a snapshot each second, finishes, runs `expectation` with 500 fights and `analyze`, and prints one summary line. It must exit non-zero on any thrown error or if total damage is zero.

## Report

Besides the common sections, list every command id with its game spell names, what the automatic pre-pull does, and every engine behaviour you found that a player-driven session cannot express yet.
