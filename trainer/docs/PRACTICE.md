# Fury practice in the training yard

Start with the **worn Fury build** and a short manual pull. Practise getting back into melee after stepping away. Then repeat the same seed and check how long either hand waited to swing. That gives you a specific improvement to look for even when your damage rolls change.

This is local solo practice against one timed dummy. The character, controls and macro bodies come from a saved profile. The trainer does not read your live session or send inputs to the game.

## Open the yard

**On the development Mac, open `trainer` in Finder and double-click `Play Fury.command`.** Keep the Terminal window open while playing. It names the selected checkpoint. The trial09 [preview](#preview-a-checkpoint) uses the 20:04:23 save and has [two known retry test failures](#local-evidence-and-open-questions). **Settings reset when you quit.** Use **Save JSON** in Results to keep a report.

If a reviewed local release is installed, start that version from the repository root with

```sh
cd trainer
./integrate.sh play
```

The release launcher verifies the installed files and opens the local Electron window. In a fresh clone, `Play Fury.command` installs the app's packages, builds it from the art and engine in the repository, and opens it. Keep the profile, release copies and exported session data local.

## Check the setup

1. In **Training yard**, look for **Matches Fury snapshot**, level 60 Troll, 17/34/0, Persuader and Frostbite. A sample profile or stand-in engine makes the comparison unsuitable for measuring your own performance. Check the date even if the badge matches.
2. Choose **Review gear**. **Use worn gear** restores the 17 items from that package’s saved profile. In trial06 and trial07 this is the 18:47:38 set. In trial08 and trial09 it is the later 20:04:23 set. **Use 18:47:38 gear** in the newer setup restores the earlier set. **Use planned gear** changes five slots from the earlier set or four from the later one.
3. In **Setup**, check **Character**, **Buffs and debuffs** and **Consumables**. The saved talent code is `30303213002-050530045122100231`. Enabled raid effects are simulated. The bags held eight Great Rage Potions and no dynamite or Sapper charges. Practice supplies are separate. Stock resets on a fresh pull and nothing leaves your bags.
4. Under **Encounter**, try 30 seconds, zero variation, 15 yd behind the level 63 dummy, with **Automatic pre-pull** off. The normal practice duration is 180 seconds. **Rotation** controls the comparison script, including its preparation and reaction time. Start with zero rage and the default 100 ms script reaction. The 400 ms spell queue is a separate setting. The trainer acts on key down and adds no artificial latency.
5. In the installed app, valid edits persist when local storage is available. A previous setup can carry over to a newer capture. **Reset to practice defaults** clears those choices. Check **Assumptions**, **Gaps** and the updated estimate in the yard. Use **Sound** to check volume, mute and the **10 s fight** preview before you pull.

### Which gear does this represent?

| December 2026 | What we know |
| --- | --- |
| December 13, five Fury pulls | You confirmed Persuader, Frostbite and both +1% haste enchants on helm and legs for all five. Other equipment and active buffs remain uncertain. |
| December 14, 18:47:38 · trial06 and trial07 default | Persuader and Frostbite, unenchanted Helm of Valor and +1% haste on the legs. The sheet showed 2.77 and 2.67 seconds per swing. |
| December 14, 20:04:23 · separate sheet check | Persuader and Frostbite, Lionheart Helm and legs with both +1% enchants. The sheet showed 2.01% gear haste, 17.31% active melee haste and swings of 2.39 and 2.30 seconds. Warchief’s Blessing and Rallying Cry were present at this check. |
| December 14, 20:04:23 · later profile import | Trial08 and trial09 use this save. Only the helm changed among the 17 worn pieces. All 97 occupied slots and 87 bindings stayed the same. |

The later sheet cannot identify the rest of the outfit or the buffs on December 13. Practice excludes Warchief’s Blessing and Rallying Cry. Check **Buffs and debuffs** before comparing numbers.

## Make the first pull

Choose **Start practice**. The dummy starts selected. Preparation can take as long as you need. Fight time starts with the pull, and preparation effects and cooldowns carry over.

For a simple Charge opener, tap **Cmd+1** for Battle Stance, then **2** while facing the dummy at 8–25 yd. Charge gives 15 rage on this build. At 15 yd the unmodified approach takes half a second and ends at 4.5 yd. Try **8** for Sunder Armor, then **Cmd+3** to return to Berserker Stance and the axe. Watch for the global cooldown before **4** for Whirlwind or **5** for Bloodthirst. Presses can fail for insufficient rage, range, facing or stance.

To follow the default **Script opener**, stay in Berserker. Use **G** for Berserker Rage at entry, **X** for Bloodrage and **Cmd+wheel up** for Battle Shout around 1.5 s, **1** for Reckless Swings at 3 s and **2** for Intercept around 3.6 s. Intercept needs 10 rage. The yard shows the actual steps for your setup. **Watch the scripted rotation** runs a whole comparison fight.

You can also approach on foot. With auto attack armed and the dummy in front of you, reaching 5 yd starts combat. Release forward to stop. Holding the key continues your movement.

## Move and fight

| Action | Controls | Source or behavior |
| --- | --- | --- |
| Turn left / right | **Q / E** | Owner confirmed |
| Strafe left / right | **A / D** | Owner confirmed |
| Move forward / back, jump | **W / S**, **Space** | Trainer defaults |
| Orbit, steer, run | Left drag, right drag, both buttons | Trainer defaults. Holding right makes Q/E strafe |
| Autorun, zoom out / in | Backtick, **Shift+wheel up / down** | Saved bindings. W or S cancels autorun |
| Reset camera, clear selection | **Z**, **Esc** | Trainer shortcuts. Clear while still and outside mouse look or dialogs |
| Select dummy | Click it or **Alt+wheel down** | An attack macro can also reacquire it |
| Queue Heroic Strike / Cleave | **Wheel up / down** | Repeated wheel steps keep one strike queued by default |
| Stop | **Shift+=** | Stops attacks, cancels Slam, clears the queued strike by default and keeps the target selected |
| Overpower, Rend | **3**, **6** in Berserker | First press switches to Battle. Press again for the attack. Return with **Cmd+3** |
| Execute | **7** in Battle or Berserker | Available in the last 20% by default |
| Interrupt command | **F** | Pummel in Berserker. After **Cmd+2** equips the shield in Defensive, F chooses Shield Bash |
| Potion, racial, Death Wish | **Shift+1**, **0**, **minus** | Check stock, rage and cooldowns |

**The number row changes with stance.** In Berserker, 2 is Intercept. In Battle, 2 is Charge before combat and a return to Berserker during combat. With no shield outside Berserker, F first changes stance. Pummel and Shield Bash cost 10 rage and share a timer of 10 or 12 seconds respectively. They can hit the dummy. It casts nothing to interrupt.

Watch the bearing arrow. **Turn left/right** tells you which way to face. **Front/Behind** describes your position relative to the dummy. You confirmed you can run through a stationary dummy during combat. Cross it and turn back to face it. Back out past 5 yd and notice the hands wait. Steer back and resume attacking. Whirlwind can still reach at 8 yd even when you face away. The base run speed is 7 yd/s. Bloodthirst adds 10% for ten seconds. Turning arcs, backpedal, jump, other collision behavior, mouse response and wheel cancellation behavior are practice choices.

For a timed movement drill, use **Encounter → Add marker**. Name one, choose **Time after pull** or **Target health remaining**, and save. At 25% health on a fixed 30-second fight the cue falls at 22.5 s. Use the sound as your signal to strafe. Health falls with time regardless of damage. A marker neither changes combat nor scores a response.

## Read results and try again

- Compare **Your DPS** with the **Script mean** from 5,000 scripted fights using the same setup. The 95% margin describes uncertainty in that mean. The 10th–90th percentiles describe the spread of individual scripted fights. A single run can differ substantially. The script follows its own preparation and ability choices. Anger Management grants rage in smaller, more frequent steps during manual play.
- Check **Melee contact**, time with a swing blocked, and denied presses. Leaving range during an approach can lower contact before any swing is due. White, cyan and yellow damage numbers distinguish main hand, off hand and abilities. Use **Damage by source** and **Cooldowns** to check what actually happened.
- Choose a **Practice next** moment on the timeline. Read what became possible, what you pressed or missed, when you recovered and what it cost in observed time, rage or refusals. An unknown DPS cost can still have a measured delay.
- A **script test** changes one decision across paired simulations. Its ± value is one standard error. In builds showing **Same-seed gain**, the trainer also tries one extra press at the indicated time in your recording and replays your other inputs and movement. Later casts and rolls can change. Treat that result as one experiment on this seed. The effects can overlap, so avoid adding them together.
- Use **Practice moment** where offered. After a two-second countdown, recover contact, release the queued strike or cast in the displayed window. **Repeat moment** tracks attempts while keeping the original result. **Practice same seed** restarts a full pull. Different inputs can change later rolls. **Try again** uses a fresh seed. **Save JSON** exports the report when comparisons settle. Keep it if you want to compare sessions later.

## What was built

| Plan | Implementation and boundary |
| --- | --- |
| First fight | Electron loads the local profile and Rust engine compiled to WebAssembly. Manual inputs and the script advance one live session through preparation, combat and results. |
| Configure | Six Setup tabs edit the active configuration, save it locally and refresh the estimate. The importer is a separate developer tool. There is no live sync or named preset library. |
| Movement and feedback | Rust owns both actors' positions, health, contact checks and action timing. Three.js places the models. The HUD, effects and generated audio follow the same events and clocks. |
| Coach | The session records presses, movement, advice and time windows. Results add paired script comparisons and selected moment retries. Persistent session history and arbitrary point-in-time rewind remain outside this build. |
| Package | A reviewed freeze can be installed and verified locally. The evidence below concerns browser runs, without a standalone distribution or embedded ChatGPT app. |

For developers, the saved [profile](../contracts/profile.ts) in `profile/profile.json` supplies the build, 97 occupied slots, 54 macro records, controls and assumptions. [Input](../app/src/input/macros.ts) resolves supported macro conditions and stance pages. The [ABI 5 contract](../contracts/engine.ts) connects [live combat](../../src/live.rs) to [the controller](../app/src/controller.ts), [scene](../app/src/scene/stage.ts) and [analysis](../engine-wasm/src/analysis.rs). The stationary gear optimizer has its own entry point. Its numbers can differ from practice with a timed approach.

The [art sources](../art/lines/) produce an original 74-joint warrior, armor, weapons, combat and movement clips, target, yard and horizon. Equipment uses available models by slot and type. The [HUD](../app/src/hud/Picture.tsx) uses original illustrations. [Audio](../app/src/audio/) synthesizes cues locally. The original reference clips show two-handed Arms combat. A separate masked, window-only Fury recording is available locally for visual comparison. It is silent. Exact dual-wield timing and matching game audio remain unverified. Setup and Results use the project's installed ReUI components and fonts.

## Local release and source builds

Run these commands from `trainer/` on the development Mac. The [launcher](../integrate.sh) needs Python 3.11 or newer and the matching Electron installation under `app/node_modules`. Each local checkpoint under `gauntlet/rounds/r5/` contains `freeze.json`, `source.tgz` and `dist/`. Set `NAME` to the checkpoint folder name and `SHA` to the independently recorded 64-character lowercase SHA-256 of its `freeze.json`. The digest of the browser files alone will not work.

### Preview a checkpoint

The [Finder launcher](../gauntlet/tools/publish_preview.py) uses the local choice in `gauntlet/rounds/r5/release/preview-choice.json`. From `trainer/`, run `./"Play Fury.command" --prepare-only` to verify that selection without opening a window.

On the validation machine, this command prepared the trial09 package successfully in a private test. It checks the files and exits before opening the window. Trial09 is a preview only.

```sh
./integrate.sh preview trial09 853c7f8b1493910a459f917fa6cc1e73cc0c4bcc5cf07eed5e6b930c776aec06 --prepare-only
```

Remove `--prepare-only` to open this checkpoint, or use `./integrate.sh preview "$NAME" "$SHA"` with another verified pair. Preview uses the archived launcher, the exact frozen app and temporary settings. Changes to Setup disappear on exit. It leaves an installed release alone. The preparation check establishes neither desktop play nor release approval.

To change the Finder shortcut’s selected checkpoint after review, run `python3 gauntlet/tools/queue.py test -- python3 -IB gauntlet/tools/publish_preview.py select "$NAME" "$SHA"`. It verifies preparation before replacing the local selection. The old choice survives a failed check.

### Check the archived app

Use a freeze with at least 46 archived test files, the sample profile and recorded analysis fixture. Trial06, trial07 and trial09 include those files. Set `NAME` and `SHA` as above. Run each job separately and stop at a failure.

```sh
python3 gauntlet/tools/queue.py test -- python3 -IB gauntlet/tools/publish_tests.py inspect "$NAME" "$SHA"
python3 gauntlet/tools/queue.py test -- python3 -IB gauntlet/tools/publish_tests.py typecheck "$NAME" "$SHA"
python3 gauntlet/tools/queue.py test -- python3 -IB gauntlet/tools/publish_tests.py vitest "$NAME" "$SHA"
```

The [verifier](../gauntlet/tools/publish_tests.py) creates private copies and checks the installed dependencies. Confirm the initial `freeze`, `archive` and `staged` hashes match across all three reports and that each ends in `Passed`. These jobs cover the app and its packaged engine. Native Rust tests and desktop play require separate checks.

### Install a reviewed release

Close the trainer and stop builds or file watchers. Initial installation checks that the local app sources, contracts and profile match the package. Run each command only after the previous check succeeds.

```sh
python3 gauntlet/tools/queue.py build -- ./integrate.sh check "$NAME" "$SHA" --sync-engine --sync-art
python3 gauntlet/tools/queue.py build -- ./integrate.sh install "$NAME" "$SHA" --sync-engine --sync-art
python3 gauntlet/tools/queue.py build -- ./integrate.sh verify "$SHA"
./integrate.sh play "$SHA"
```

[Installation](../gauntlet/tools/publish.py) updates `app/public` and `app/dist` and retains the package under `frozen/`. The two sync flags are optional for play. `--sync-art` restores generated models to `art/out`. `--sync-engine` restores the package and TypeScript declarations in `engine-wasm/pkg`, which the source build needs for type checking.

Keep the printed transaction ID. To undo that exchange, set `TRANSACTION` to the ID and run `python3 gauntlet/tools/queue.py build -- ./integrate.sh rollback "$TRANSACTION"`. The rollback checks for later edits.

### Build from source

Use a separate development checkout or keep the reviewed package for restoration. This path requires Node, pnpm, installed app dependencies, Rust with the `wasm32-unknown-unknown` target, cached Cargo dependencies, wasm-pack and the wasm-bindgen version in [Cargo.lock](../engine-wasm/Cargo.lock). It also needs `profile/profile.json` and a complete generated art set. It uses retained release art when installed, otherwise `art/out`. Use `rebuild --from-art-out` to force the latter or add `--overlay DIR` for staged art with a manifest fragment. Overlays must be inside `art/next` or `gauntlet/rounds/r5` and still need a base `art/out/manifest.json`.

```sh
python3 gauntlet/tools/queue.py rust -- ./integrate.sh rebuild
python3 gauntlet/tools/queue.py build -- pnpm -C app build
```

The first step builds the engine offline and stages the public inputs. The second builds the desktop renderer. To open the development build, run `env -u TRAINER_DEV_URL pnpm -C app app`. This skips release verification. A source build may differ byte for byte. To recover an installed version from its retained copy, run `python3 gauntlet/tools/queue.py build -- ./integrate.sh restore "$SHA" --sync-engine --sync-art` and verify it again.

### Where the original art comes from

The generated models and textures are local build products. For source work, use a separate copy. The following is the dependency order. A fresh end-to-end generation of the whole set remains unverified.

1. [Base assets](../art/scripts/build_all.py) provide the original `art/out/manifest.json`. The [skeleton exporter](../art/lines/skeleton/build.py) takes Blender arguments `-- r5 FRESH_PRIVATE_DIRECTORY`. Stage its three verified files under `art/next`, keeping the `manifest.d` directory.
2. The [body](../art/lines/body/build.py) and [handoff](../art/lines/body/handoff.py) supply the surface for [armor and equipment](../art/lines/armor/build.py). [Runtime packing](../art/lines/armor/runtime.py) reduces the texture sizes.
3. The [target](../art/lines/target/build.py) uses Blender arguments `-- r5`, then [compaction](../art/lines/target/compact.py) and [staging](../art/lines/target/stage.py). The [yard and horizon](../art/lines/environment/build.py) have a separate export.
4. [Combat clips](../art/lines/clips/build.py) check contact with the staged target and equipment. [Movement clips](../art/lines/locomotion/build.py) use the same rig and guard pose. Stage all character parts together. For these staging locations the development rebuild takes `--overlay art/next --overlay gauntlet/rounds/r5/target/assets --overlay gauntlet/rounds/r5/environment/assets`.

## Local evidence and open questions

**Trial06 passed both browser checks.** The same package ran the manual route first and the comparison script second. Each used the same setup and seed for that duration. The separate mean comes from 5,000 simulated fights starting at seed 42.

| Trial06 | Browser checks | Steps at 60 Hz per mode | Manual DPS | Script DPS | Script mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| 30 seconds, seed 7 | 57/57 | 1,800 | 685.6 | 637.2 | 857.1 |
| 180 seconds, seed 19 | 57/57 | 10,800 | 622.5 | 850.9 | 767.9 |

The first trial03 milestone recorded **45/45** over 30 seconds and **36/36** on a separate 180-second manual pull. Those checks missed a keyboard failure. Opening Sound focused a field that swallowed W. A separate trial04 check confirmed movement and stance changes with Sound open. Trial05 added two passes through the target and a deliberate wrong-facing Sunder Armor. Its original 45/45 grew to 57/57 in an offline review of the same recording.

In the 30-second trial06 run, adding Death Wish at 17.167 seconds changed 685.6 to 751.5 DPS on that seed. None of the three tested changes improved the 180-second run. This is why results distinguish the experiment from the script mean.

**No release approval follows from these checks.** The archived trial06 app passed inspection and type checking, then 515/516 tests. The high-haste recording lacked an expected dodged Heroic Strike. Trial07 passed the short browser check and 523/528 archived app tests. Four combat text spacing checks and one retry check failed.

With the later profile, trial08 passed 48/48 manual-only checks. **Trial09 passed 57/57** on the 30-second manual and scripted route at seed 7. It recorded 748.9 manual DPS, 1,008.9 scripted DPS and a 902.1 script mean. Trial09 passed 537/539 archived tests. The failing checks concerned a facing drill and the measured gain from repeating a Death Wish window. These browser runs cannot establish player preference, physical latency, desktop shortcuts or speaker output.

For the later gear and a 15 yd approach, the 5,000-fight estimates are **902.10 ± 3.49 DPS** over 30 seconds and **806.08 ± 1.28 DPS** over 180 seconds. These are 95% margins for the mean. The 180-second figure comes from the engine. The complete 180-second browser session above used the older profile.

A separate guarded trial04 desktop check failed during sandbox initialization. Its restricted environment differs from a normal launch. Desktop play remains unverified by that check.

The dummy does not attack, cast or create hazards. Revenge and Victory Rush have no qualifying trigger here. Zero player health does not simulate death. You confirmed that Rapid Regeneration is passive. It requires no press. Trial08 and trial09 mark it **Passive** and assign no additional healing. Shoot Crossbow lacks verified rules. Diamond Flask uses approximate healing and a provisional lockout, with no Strength bonus.

On December 13, swings were about 2% slower than the model predicts with both haste enchants. Of 127 usable intervals, 92 fell within 20 ms of the timing with both effects suppressed, two matched only the model with both effects active, and 33 matched neither. The cause is unresolved. Practice uses the enchants on the selected gear.

Local validation records are excluded from source control. On the validation machine, `gauntlet/rounds/r5/` contains the session summaries under `probe/`, the restricted `profile/sheet-200423/verified.json`, `rules.md` and `architecture.md`. The audit checks all seven [future encounter decisions](DESIGN.md#designed-for-later-boss-mechanics).
