# Frozen session checks

Run these commands from `trainer`. Use a fresh name for every capture and recheck. Replace the example build with the frozen distribution under review.

```sh
node gauntlet/tools/session/run.mjs gauntlet/rounds/r5/trial06/dist passage-30 --seconds 30 --seed 7 --pass-through --compare
node gauntlet/tools/session/run.mjs gauntlet/rounds/r5/trial06/dist passage-180 --seconds 180 --seed 19 --pass-through --compare
```

The runner queues Chrome and media itself. It first drives one uninterrupted manual-mode session using automated browser key and mouse events. It starts in preparation, presses Command+1 and 2, then advances the frozen simulation one frame at a time at 60 Hz. The first 22 seconds follow the local pull’s successful casts with additional control exercises. Later inputs follow a fixed schedule. `--compare` starts a separate scripted session only after the manual fight produces its report.

**Q/E turn left and right. A/D strafe left and right.** The owner confirmed these mappings and that a player can pass through a stationary dummy during combat. The route assumes W forward, S backward, Space to jump, left drag to orbit, right drag to steer and both mouse buttons to run. These other movement defaults and the initial camera heading remain unverified against the owner's setup. Shift+wheel adjusts zoom. The unmodified wheel attempts Heroic Strike.

Use `--pass-through` to check the crossing. Starting straight ahead, the runner holds both buttons from frames 942 to 994, releases them, attempts Sunder Armor while facing away, turns with right drag and returns with W from frames 1030 to 1082. It releases W, turns back and checks that the player is in melee range behind the target again. Omitting the flag preserves the earlier baseline, including a 12-frame both-button hold. Use that route on a historical build to reproduce its solid-dummy behavior. The flag changes the inputs only. Both routes include a deliberate out-of-range press. Compare damage between matching routes and seeds.

For a build designed around **0.9144 metres per yard**, add `--true-yard`. The default retains the historical scale of 2.32 metres per 4.5 yards. The verifier compares rendered positions with the chosen scale without modifying the build or inferring a scale from the scene. With both `--true-yard` and `--pass-through`, it additionally records every frame of Charge through frame 37 and all 52 frames of each crossing. It checks the straight-ahead approach, projected player and target positions, uninterrupted movement, stationary dummy and frozen simulation clock. The additional samples leave the input schedule unchanged.

## Trial06 observations

Both runs used the same frozen distribution, with SHA-256 beginning `9f46ce96`. Each manual session came first, followed by a scripted comparison with the same configuration and seed. The mean comes from 5,000 scripted fights at seed 42. These local records are excluded from source control.

| Saved run | Duration and seed | Verified frames per mode | Manual input events | Passed | Manual DPS | Script DPS | Script mean |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [trial06-first](../../rounds/r5/probe/trial06-first/summary.json) | 30 s, seed 7 | 1,800 | 103 | 57/57 | 685.6 | 637.2 | 857.1 |
| [trial06-full](../../rounds/r5/probe/trial06-full/summary.json) | 180 s, seed 19 | 10,800 | 242 | 57/57 | 622.5 | 850.9 | 767.9 |

Both runs crossed the dummy twice. Sunder Armor was denied for facing away at 16.75 s. After the return and turn, the player stood behind the dummy within 0.011 yards of the starting point of the crossing. Results finished calculating in both runs. The recommended Death Wish drill in the short run matched a measured gain on that seed. The Bloodthirst drill in the long run matched a script comparison.

**Trial03 had a separate keyboard failure.** The earlier 45/45 and 36/36 session checks omitted the sound prompt. In the focused trial03 check, clicking Sound left W unresponsive. The player stayed 15 yards away after one second. The trial04 follow-up verified movement and stance changes with the dialog open and dismissal with Escape. The session route still leaves that interaction to a separate focus test. Local evidence is in [trial03, tag sound-w](../../rounds/r5/results/trial03.log) and [trial04 focus checks](../../rounds/r5/setup/joint/drive.jsonl).

## Reading and rechecking a run

Results land under `gauntlet/rounds/r5/probe/<name>`. Open `summary.json` for check outcomes and evidence, `manual/session.json` for observations and `manual/steps.json` for the exact driver plan. The frame strip in `manual/frames.jpg` shows Charge, movement, camera and range. Rows five and six, when present, show the two crossings. The report checks compare displayed scores, the frozen engine’s expectation and the recorded configuration. When Results offers a drill, the verifier checks the corresponding finding, its window and any measured effect. Audio measurements cover the game’s output meter. Headless runs leave physical speakers, system shortcuts, latency and subjective quality unverified.

For a saved run with the original build still present, apply the current checks without reopening Chrome or replacing any capture.

```sh
python3 gauntlet/tools/queue.py test -- node gauntlet/tools/session/recheck.mjs passage-180 passage-180-recheck
node --test gauntlet/tools/session/session.test.mjs
```

The offline recheck reproduces the expectation with the frozen engine and reuses the archived observations and pixel counts. Its `recheck` section records the time, source files, hashes, script comparison and verifier versions. A baseline from before the owner confirmed movement keys cannot establish current control behavior. Exit 0 means every applied check passed. Exit 1 means a failure or missing observation. An interrupted capture returns 2.
