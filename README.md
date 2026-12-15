# Training Grounds

https://github.com/user-attachments/assets/3b682ac9-9907-4a4b-8d94-b7d6b5de2a17

*A 30-second tour. It starts muted, so turn the sound on. The "You" fight is a scripted example with deliberate mistakes, to show what the review catches.*

A practice yard for Fury warriors in World of Warcraft: Forever. You fight a level 63 training dummy with real key binds and macros, on the same combat rules as the damage simulator in this repository. When the fight ends, you see your damage next to what a scripted rotation averages with the same gear, and which moments cost you the most.

It runs on your own computer as a desktop window. It never connects to the game, reads a live session or sends key presses to it.

## Play

You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io/installation). It was built and tested on a Mac with Node.js 26 and pnpm 12; Windows and Linux are untested. The download is about 150 MB, because the 3D art and the built combat engine are included.

```sh
git clone https://github.com/ACRLABSDEV/training-grounds.git
cd training-grounds/trainer/app
pnpm install
pnpm build
pnpm run app
```

If `pnpm install` says some packages are awaiting approval, you can ignore it. The first `pnpm run app` may pause while it downloads Electron, the program that provides the window.

On a Mac you can instead double-click `trainer/Play Fury.command`, which runs the same steps and opens the window.

## Your first fight

1. On the start screen, open **Setup** to check the character, gear, buffs and fight length. A 30-second fight is a good first try.
2. Choose **Start practice**. The dummy is already selected, and the clock starts when you pull.
3. Fight. These are the main keys in Berserker Stance:

| Key | Action |
| --- | --- |
| W / S, A / D, Q / E | move, strafe, turn |
| 2 | Intercept (Charge in Battle Stance) |
| 4 | Whirlwind |
| 5 | Bloodthirst |
| 7 | Execute, in the last 20% of the fight |
| Mouse wheel up / down | queue Heroic Strike / Cleave |
| 1, X, G | Reckless Swings, Bloodrage, Berserker Rage |
| 3, 6 | Overpower, Rend: the first press changes to Battle Stance, the second attacks |
| Cmd+1, Cmd+2, Cmd+3 | Battle, Defensive, Berserker Stance |

4. Read the results. **Script average** is the average of 5,000 simulated fights with your setup, and **Practice next** lists the moments worth repeating.

**Watch the scripted rotation** plays a whole fight for you, which is the quickest way to see the rotation. The [practice guide](trainer/docs/PRACTICE.md) covers every control, the results screen and what is still unverified.

## Whose character is it?

The included profile is the author's: a level 60 Troll with a 17/34/0 Fury build, and their gear, key binds and macros. You can change gear, talents, buffs and the fight itself in **Setup**. Key binds and macros come from `trainer/profile/profile.json`, which `trainer/profile/build_profile.py` creates from a game installation that has the WoWState addon. That script was written for the author's setup, so expect to adapt it.

## The simulator

The combat engine is also a command-line damage simulator and gear optimizer. It needs [Rust](https://rustup.rs).

```sh
cargo build --release
./target/release/forever sim --gear results/horde.json --race orc
./target/release/forever optimize --race orc --out results/horde.json
```

`sim` estimates the damage of one gear set in a second or two. `optimize` searches for the best set available before raids, which takes about five minutes. [docs/simulator.md](docs/simulator.md) has the best-in-slot list, every option, how the engine works and how accurate it is.

## What is in the repository

| Path | Contents |
| --- | --- |
| `trainer/app` | the desktop app: 3D scene, interface, input, sound and results |
| `trainer/app/public` | the files the app loads: 3D art, built engine and character profile |
| `trainer/engine-wasm` | the Rust engine packaged for the app |
| `trainer/art` | the Blender scripts that generate the art |
| `trainer/profile` | the importer that turns game files into a profile |
| `src`, `data`, `tests` | the simulator, its item and spell data, and its tests |
| `results` | the optimizer's best sets for each faction |

## Develop

In `trainer/app`, `pnpm test` runs the app's tests and `pnpm typecheck` checks its types. At the root, `cargo test --release` tests the simulator.

After changing the engine in `src` or `trainer/engine-wasm/src`, rebuild it and copy it into the app. This needs Rust with the `wasm32-unknown-unknown` target, [wasm-pack](https://github.com/rustwasm/wasm-pack) and the `wasm-bindgen` version named in `trainer/engine-wasm/Cargo.lock`.

```sh
trainer/engine-wasm/build.sh
cp trainer/engine-wasm/pkg/forever_trainer_engine.js trainer/engine-wasm/pkg/forever_trainer_engine_bg.wasm trainer/app/public/engine/
```

## Credits

Item data, spell data and combat rules come from [wowsims/forever](https://github.com/wowsims/forever), MIT License, Copyright (c) 2022 wowsims team. This project is an independent implementation that reads their data and documentation; it shares no code with it. Their license text is in `data/LICENSE-wowsims`.

The trainer's models, textures, icons and sounds were made for this project, and none are copied from the game. This is a fan project with no connection to Blizzard Entertainment.

## License

MIT, see `LICENSE`.
