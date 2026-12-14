# R4 clips replay

Run from the trainer root with the app dependencies, engine WASM package, published assets, Node 26 and Blender installed. The test reads the actual playback modules and GLBs directly. It needs neither the app server nor a graphics context. It drops material and image references in memory. Rig, mesh, weights, sockets and placement remain intact.

| Command | Evidence here |
| --- | --- |
| `node art/lines/clips/haste.test.ts` | `haste.json` has timing, mixed poses and event scheduling |
| `node art/lines/clips/haste.test.ts --mesh` | `haste-mesh.json` adds animated and static triangle intersections |
| `node art/lines/clips/haste.test.ts --mesh --hold=34 --sweep` | `haste-hold34-sweep.json` adds controls and an isolated timing sweep |

Match the report's `hashes.warriorClips`, `hashes.fragment`, `hashes.weapons` and `hashes.target` to the published files. Re-run after any change. Only use results from a passing test with matching hashes.

## Recording

The WASM engine runs seed 5 autopilot, default troll, 24 s, no duration variation. Each trial starts with 179 scene updates of the ready snapshot, then 1,439 engine and scene updates at 60 Hz. Update 1 starts at scene time 3. This follows the real-rig fixture in `app/src/scene/animation.test.ts`. Every update steps animation then target reactions. The script checks 74 unit-length joint quaternions, a peak local step below 60 degrees, same-update swing scheduling, and that each white or Heroic duration fits the fastest measured hand timer.

- `speed` equips 14555 and 13368 on the engine default loadout. Both map to daggers.
- `profile` uses nonempty trainer gear entries, enchants and talents from `profile/profile.json`. The character holds a mace and axe.
- `speedOnProfile` replays the fast events on the profile visuals. This is a synthetic overlap stress test.
- `profileWithoutPlaybackOffsets` suppresses the target descriptor only for animation so the old entry adjustment stays off. The target and its reactions still run.
- `--hold=34` adds `speedOnProfileZero` plus `profileWithHold` and `speedOnProfileWithHold`. The latter two duplicate contact in memory for 34 ms and compress the remaining recovery to keep duration fixed. All three use zero entry offset. These controls describe a proposed behavior, outside the published assets.

## Reading the JSON

`timers` contains the shortest reported swing periods in seconds. `shortestGaps` independently measures consecutive same-hand engine times. `pairs` lists adjacent opposite-hand events less than 90 ms apart. `close` covers five 60 Hz updates before the first through five after the second, inclusive. `withoutSpinOrOpening` excludes updates 1 through 35 and the 33 updates starting on each Whirlwind cast.

Local rotation peaks are degrees per update. Wrist, head and hip steps are world-space millimeters per update. Toe distances measure displacement from each initial toe joint, including intentional changes during the spin. `toeMaxMM` takes the farther toe and `toeMinMM` the nearer one. A peak of the latter describes how far both toes moved at once. None of these values replace the authored plant and seam checks. `criticTipFromHipsPX` is projected trail-tip distance for diagnosis. Visibility and head clearance require the separate equipped captures.

With `--mesh`, `haste-contact.py` applies sampled Three.js skin matrices to Bellwether, then intersects triangles against the mounted asset. `profile.isolated[id].static` uses standalone pose samples at C−1, C, C+1 and C+2 at 30 Hz on the target at rest. All 11 revised cuts must be clear before C and touching at C.

For live `contacts` and `abilityContacts`, the four samples instead use 60 Hz updates around the first displayed deadline. `pairsAtMinus1OnPlus1Plus2` counts overlapping triangle pairs. `swingMesh` and `abilityMesh` count positive-damage events only. `touching[1]` counts events touching on the deadline, `deadlineAndNext` requires two consecutive updates and `anyOfFour` accepts any sample. Swing counts include Heroic replacements. The ability count covers positive damage from Bloodthirst, Execute, Hamstring and Sunder if present. No outcome is inferred from a collision. The replay measures missed contacts due to recoil, concurrent actions and timing without asserting perfect moving-target coverage.

`--sweep` samples standalone poses from 32 ms before C through 12 ms after C in 2 ms increments. Positive `probeMS` is earlier. `restOverlapMSBeforeC` lists the samples that touch at rest. `idealPoseVsMoving` counts damaging events whose animated target intersects that isolated pose, indexed by `probeMS`. It excludes the mixed warrior pose and serves as a timing diagnostic.

## Development controls

`--baseline` reads R3 clips and fragment from `base/` with the current app and equipment. `--targets` saves the sampled target poses. An optional `blender -b --factory-startup --python-exit-code 1 -P art/lines/clips/r4/haste-fit.py -- attack_mh` uses those poses and the current authoring sources to try a contact arm key. Add `entry` after the separator to try the prior key. The deterministic search ranks candidates on front-depth grids and checks exact overlaps. `node art/lines/clips/haste.test.ts --fit --mesh` evaluates the resulting `haste-fit.glb` and `haste-fit.json` locally. These experiments never publish assets. Historical trial logs and controls have different hashes from the final export.
