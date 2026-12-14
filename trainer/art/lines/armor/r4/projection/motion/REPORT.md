# Persuader at play distance

**Keep the present socket and contact envelope. Give the broad upper faces a lighter value around the dark core.** The strongest offset that preserved the sampled contact pattern on both tested clip revisions moved the center only 3.5 pixels to the right. It changed the proportion and put more of the idle silhouette over the yard, but 96% of the head still projected onto the dummy in the main swing.

![Guard capture and five projected variants](presentation.png)

The left column is the `armor-r4-guard` product capture. Other columns show the play camera projection on the same 2750a198 animation revision, enlarged 2×. Dashes mark the right boundary of the critic’s 232 × 255 silhouette crop. That crop ends at x 1846. At the main-hand center height the dummy reaches x 1889–1893. The narrow area of visible ground near x 1830 lies below its shoulder. Moving the prop right puts it deeper into the shoulder before it could reach the yard.

## Geometry and contacts

The comparison used the original R3 prop and the fur build. The fur, cowl and guard versions of the main-hand mesh had identical vertex coordinates and triangles. R3 and fur both reach local +Z 0.871 within 0.0002 scene units. They have different cross sections. Triangle-pair counts reflect tessellation, so the contact comparison uses whether the surfaces meet.

| Screen test | Main swing center X | Main head off dummy | Outside critic crop | Idle head off dummy | Earlier or missed marker on 2750a198 |
| --- | ---: | ---: | ---: | ---: | --- |
| R3 mesh on guard motion | 1823.3 | 1 / 690 | 0 | 358 / 666 | None, though Rend lasts one extra sample |
| Fur / guard | 1824.0 | 3 / 691 | 0 | 362 / 649 | None |
| Narrow offset | 1827.5 | 28 / 636 | 0 | 400 / 600 | None |
| Narrow tilt | 1830.3 | 19 / 552 | 0 | 287 / 523 | None |
| 12° tilt | 1833.8 | 29 / 695 | 42 | 348 / 648 | Heroic Strike starts early |
| 50° tilt | 1860.9 | 42 / 700 | 700 | 310 / 656 | Five early, Whirlwind misses |
| Longer by 0.05 | 1823.8 | 0 / 690 | 0 | 310 / 690 | Hamstring misses |

The mesh tests include three main swings, Heroic Strike, Bloodthirst, Execute, Overpower, Hamstring, Rend, Sunder Armor and Whirlwind. Each test poses the published tracks at the authored contact marker and two frames either side at 30 fps. It checks the full transformed prop and target triangles against the target’s bind shape using Blender BVH overlap. The 52a9814a control reproduced all 55 triangle-pair counts from the clips line’s white4 log. The projection estimates the head using triangles with mean original local Z at least 0.387.

The shape search evaluated 3,334 distinct transformations drawn from 3,530 grid points. The grid covered both tilt axes, local offsets, overall length, width and height. Local X rotations above 22° were tested separately to show why larger changes fail. A full five-sample binary match occurred for 78 transformations on 52a9814a, 162 on 2750a198 and 34 on both. The narrow offset and unmodified model also matched all 55 samples in a spot check on bfa1b879. This finite search establishes the tradeoff within the tested family.

The narrow offset is `case0` in the files. It scales the upper shape by (0.80, 0.80, 1.16) around local Z 0.665 and shifts it by (0, −0.05, −0.02). A smooth transition from Z 0.18 to 0.43 preserves the original grip. The narrow tilt is `live0` and scales by (0.80, 0.80, 1.00) with Three XYZ angles (9°, −3°, 0°). It matched the newer stationary sample set only. Neither proposal changes a published bone or asset.

## Moving playback

The separate app replay used the owner’s trainer build, 24 seconds of seed 5 autopilot at 60 Hz, the app animation mixer, scheduled contact times and the deformed dummy. The first sampled frame at or after the scheduled time is frame zero. The replay contains 23 damaging events from the main swing, Heroic Strike and main-hand abilities. These counts indicate actual mesh overlap at four sampled times. Layer blending, playback time offsets, target motion and intervening events affect these results.

| Prop | One frame before | Scheduled frame | One frame after | Two frames after |
| --- | ---: | ---: | ---: | ---: |
| R3 mesh | 4 | 10 | 11 | 2 |
| Fur / cowl | 2 | 8 | 11 | 2 |
| Narrow offset | 3 | 10 | 11 | 2 |
| Narrow tilt | 6 | 14 | 12 | 2 |
| 12° tilt | 14 | 18 | 15 | 4 |

The narrow offset retained the eight scheduled-frame overlaps and gained two Heroic Strikes. It also added one earlier Whirlwind overlap. Narrow tilt added four earlier overlaps on damaging Heroic Strikes and another on a dodge, which is excluded from the table. The raw marker checks therefore cannot certify every contact during mixed playback. The replay uses clip revision 2750a198 and playback revision 1d51d68c. The source hashes are recorded in [dynamic.json](dynamic.json).

## Value

At the same 691 projected pixels, the guard main-swing capture averaged L* 18.86. The idle capture gave the exposed background there at L* 21.88. About 73% of those background pixels fell below L* 35. At the outer boundary, 39% of pixels differed by less than 10 L* from their background. The upper half faces a particularly dark area with median L* 11.1. A larger light plane there has room to separate from the dummy without a uniform thin rim. See [lightness.json](lightness.json) for the estimates. The idle comparison is a background proxy and includes any pose-related lighting differences.

## Reproducing

From the trainer root, check a new published mesh against the frozen fur reference with the current clips. Add `-- armor-r4-guard` at the end to use the saved guard animation instead. The command always reads the published prop, records its SHA and identifies whether its coordinates and faces equal fur.

```sh
blender -b --factory-startup --python-exit-code 1 --python art/lines/armor/r4/projection/motion/current.py
```

Recompute the two archived geometry searches and the board from their frozen inputs. The two NPZ packets contain only diagnostic geometry and pose matrices.

```sh
cd art/lines/armor/r4/projection/motion
blender -b --factory-startup --python-exit-code 1 --python explore.py
blender -b --factory-startup --python-exit-code 1 --python search.py
blender -b --factory-startup --python-exit-code 1 --python explore.py -- --live
blender -b --factory-startup --python-exit-code 1 --python search.py -- --live
blender -b --factory-startup --python-exit-code 1 --python footprint.py -- --live
node board.mjs
```

To repeat the moving test with a changed app, run `node play.mjs` followed by `blender -b --factory-startup --python-exit-code 1 --python dynamic.py -- --live` in this folder. These refresh the playback record and its measurements. The static controls and the guard board remain pinned to their original clip packets.
