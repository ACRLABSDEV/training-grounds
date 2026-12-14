# Engine and WebAssembly report

## Built

Manual and autopilot sessions share the simulator's event loop, attacks, item actions and utility casts. Batch simulation uses a zero-sized recorder. Live sessions own their player, support a replaceable queued GCD press, emit timed events, expose frame snapshots and run one scripted decision on a clone for advice. Both direct reactions and scheduled rotation calls are disabled in manual mode.

The web package in `trainer/engine-wasm/pkg/` implements the seven functions and Session class in `WASM_EXPORTS`. Expectations collect per-fight DPS sequentially with the batch chunk seeds. Analysis ranks positive source DPS gaps, then gives measured diagnostics with null DPS gaps.

### Commands

| ID | Spell name |
| --- | --- |
| `bloodthirst` | Bloodthirst |
| `whirlwind` | Whirlwind |
| `execute` | Execute |
| `overpower` | Overpower |
| `hamstring` | Hamstring |
| `rend` | Rend |
| `sunder_armor` | Sunder Armor |
| `heroic_strike` | Heroic Strike |
| `battle_stance` | Battle Stance |
| `berserker_stance` | Berserker Stance |
| `bloodrage` | Bloodrage |
| `berserker_rage` | Berserker Rage |
| `death_wish` | Death Wish |
| `reckless_swings` | Reckless Swings |
| `recklessness` | Recklessness |
| `battle_shout` | Battle Shout |
| `use_<i>` | Exact name of zero-based `player.on_use[i]` |

Rebuild the ID lookup with `commands(config)` after gear, race or consumable changes. The default Troll has `use_0` Blackhand's Breadth, `use_1` Berserking, `use_2` Mighty Rage Potion and `use_3` SAF-T Clever Dynamite. The generated Troll profile has `use_0` Berserking, `use_1` Mighty Rage Potion and `use_2` SAF-T Clever Dynamite.

Gear entries come first. The 14 current gear names are Thunderbrew's Boot Flask, Helm of Fire, Linken's Boomerang, Smokey's Lighter, Blackhand's Breadth, Cloak of Fire, Cloudkeeper Legplates, Ragged John's Neverending Cup, Molten Heart of the Mountain, Golden Banana, Weakness Analyzer, Everlook Pathcarver, Everlook Delivery Bot and Flamebreak Talisman. Next comes Blood Fury, Berserking or Elune's Light when built, then enabled Mighty Rage Potion, Goblin Sapper Charge and the configured dynamite name (SAF-T Clever Dynamite or Ez-Thro Dynamite II in the presets).

### Automatic prepull

- Reset draws duration with the configured variation, sets execute time to duration × (1 − executeFraction), clamps starting rage, enters Berserker Stance and schedules swings with reaction jitter.
- With prepull, raid Sunder starts at four stacks and the last application is at +1.5 s. Anger Management first ticks at +0.5 s if talented.
- At −4.5 s Berserker Rage grants the talented gain, if any, and starts its cooldown. It is ready at +25.5 s.
- At −3 s Bloodrage grants 10 × its talent multiplier and schedules ten one-second ticks worth that multiplier each. It is ready at +57 s. Own Battle Shout spends 10 rage if available and expires at +177 s. Three Bloodrage ticks through time zero are applied quietly, leaving seven. Quiet gains cap at 100 and bypass fight rage tallies.
- At −1.5 s talented Reckless Swings activates with four charges. It lasts through +6.5 s unless consumed and is ready at +13.5 s. No Charge or Intercept runs. No prepull GCD carries over.
- With prepull disabled, own Battle Shout's timer starts at 180 s without spending rage. Raid Sunder starts applying at zero, and talented Anger Management starts at +5 s. Both modes process events due at zero on start.

## How it was checked

Commands ran from the repo root unless shown otherwise.

- `CARGO_TARGET_DIR=trainer/.target/native cargo test --release` passed all 9 unchanged engine tests and 12 live tests. Seeds 1–20 matched batch DPS, seconds, every source's damage, count and crits, and Flurry uptime at 60 Hz and random uneven intervals. Summed damage events matched total damage exactly. Other checks cover inactivity, legality, queue replacement and timing, stance and rage, prepull, item lockouts, Heroic Strike, execute, early finish, advisor isolation and idle integration.
- `CARGO_TARGET_DIR=trainer/.target/native cargo test --release --manifest-path trainer/engine-wasm/Cargo.toml` passed 4 tests covering constructed reports, rank order, evidence, mismatch frequency, Rend casts vs ticks, batch seeds and quantiles.
- The first `./trainer/engine-wasm/build.sh` compiled Rust but wasm-pack could not create its install directory. `(cd trainer/engine-wasm && PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=trainer/.target/wasm cargo check --target wasm32-unknown-unknown)` passed. The revised `./trainer/engine-wasm/build.sh` passed using cached wasm-bindgen 0.2.130 in no-install mode. wasm-pack flagged optional package metadata and the absence of a crate-local license file.
- `node trainer/engine-wasm/test.mjs` passed. Seed 42 yielded 31,672.7 damage and 1,055.76 DPS in 30 s, with 30 snapshots, a 500-fight mean of 1,137.74 DPS and 12 findings. Manual queue, configuration, catalog and error checks passed.
- `node trainer/engine-wasm/check-commands.mjs trainer/profile/profile.json` passed. Checked every catalog item individually, cast all 14 modeled gear uses and verified immediate repeat denial and use counts. Loaded defaults for 10 races. The imported profile finished at 881.41 DPS on seed 1 with zero player-build warnings.
- `CARGO_TARGET_DIR=trainer/.target/native cargo clippy --release --tests -- -D warnings` and `CARGO_TARGET_DIR=trainer/.target/native cargo clippy --release --tests --manifest-path trainer/engine-wasm/Cargo.toml -- -D warnings` passed. `rustfmt --check --edition 2024 src/sim.rs src/run.rs tests/live.rs trainer/engine-wasm/src/lib.rs` and `git diff --check -- src tests` passed.

### Throughput

Before edits at d741b60 and again after edits, `CARGO_TARGET_DIR=trainer/.target/native cargo build --release --locked` passed. Saved the first binary with `cp trainer/.target/native/release/forever trainer/engine-wasm/bench-before`, then `mv trainer/engine-wasm/bench-before trainer/engine-wasm/trainer/.target/forever-before`. That local baseline is ignored by Git.

`python3 trainer/engine-wasm/benchmark.py trainer/engine-wasm/trainer/.target/forever-before trainer/.target/native/release/forever` passed. Each binary ran `validate --iterations 20000 --seed 1`, which selects the reference settings and gear. After two warmups each, 20 timed runs per binary alternated order. Median elapsed time was 0.070726 s before and 0.071425 s after, including CLI startup. Throughput went from 282,781 to 280,012 fights/s, down 0.98% within the 3% budget. All printed reports were byte-identical at 524.99 DPS.

## Gaps

- The simulator supports Battle and Berserker only. Defensive Stance, Charge, Intercept, Arms-only casts, Cleave, free-form equipment changes and Eureka! have no executable action here. Unknown IDs return `not_modeled`. Other unmodeled item effects remain player-build warnings.
- Swings, procs, raid debuffs, prepull and periodic ticks run automatically. There is no manual start/stop attack, cast cancel, Heroic Strike cancel, individual prepull sequencing or direct proc control. Dynamite applies its effect immediately and locks actions for its modeled cast time. A cast-time item clears pending Heroic Strike. Insufficient rage at swing time leaves an ordinary swing.
- The script can swap stance and strike inside one decision, chain off-GCD actions before flushing extras and react during attack resolution. Manual commands run individually and cannot interleave inside one engine step. Advice returns the first command of a combined decision.
- Battle Shout AP is built into stats by setup. Casting changes rage, GCD and its timer. Expiry does not subtract AP. Reckless Swings has no modeled health payment. No movement, range, live facing changes, incoming boss attacks, player health or target health pool. The display follows fight time.
- The fixed config has no area list or racial toggle. They retain CLI defaults. The catalog returns numeric quality codes as strings. Item slots use database categories, while equipped gear uses specific slots.

## Assumptions

- Standard Fury `30303213002-050530045122100231`, CLI pre-BiS gear, requested race, CLI raid and encounter defaults, 400 ms GCD queue, automatic prepull and no extra input latency. Both prepull switches must be true. Either front-facing switch enables it. Reaction must be at least 0.001 s to keep the scripted clock advancing.
- `statItems` and `dynamiteDamage` are JSON array strings to fit the scalar contract. The editor offers presets. Custom arrays work through config JSON. Dynamite name and damage are independent.
- Rotation policy switches, advisor reaction time and rage thresholds govern the script. Manual casts check actual windows, talents, stance, costs and timers. A newer queued GCD command replaces the previous one. Legality is checked again after engine events at GCD expiry. Failure emits a denial. Heroic Strike has a separate queue with the simulator's queue delay and emits its cast on the strike. Start and press events are delivered by the next advance.
- All in-fight manual GCD presses count for agreement, including denials and queued presses. No recommendation counts as a mismatch. Autopilot has no player decisions. A dodge while an Overpower window is open refreshes it. Idle integration splits at events and time-dependent decision boundaries. Early finish closes uptimes at elapsed time.
- Uptime and stance shares are fractions. Per-fight DPS distribution uses population SD and interpolated quantiles. Tally DPS and source gaps use damage over elapsed seconds. Severity thresholds are 5% and 1% of expected mean DPS. Passive sources show attack, tick or proc counts. Diagnostics carry no speculative DPS cost.

## Contract changes

No edits or required changes to shared contracts. Snapshots and reports also serialize optional `warnings` from player setup.

## Needs

No missing dependencies here. Rebuilding requires the locked wasm-bindgen CLI on PATH or in the wasm-pack cache. No packages were installed.

## Not done

No outstanding engine brief checks. Desktop integration, copying generated assets into the app and end-to-end UI acceptance belong to the coordinator. No commits or branch changes.
