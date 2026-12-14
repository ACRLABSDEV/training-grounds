# Round 4 contact diagnostics

## Built

`sample.mjs` uses the app’s Three.js animation mixer, the published sockets and each clip’s exact held time. `check.py` skins the exported GLBs, checks pairs of surfaces with Blender’s triangle trees and records crossing regions in bind coordinates. `screen.py` draws the corresponding projected silhouettes over existing Chrome shots.

## How it was checked

Run from the trainer root. For each published pass, replace `NAME` with the name of the full Chrome capture.

```sh
C=art/lines/armor/r4/contacts
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$C/check.py" -- --name NAME --legs --sweep all --distance --zones --shots .eyes/results/NAME
```

For a shorter pass, use `--sweep whirlwind` and omit `--shots`. All runs check the 16 held poses. Each sweep adds samples at 60 Hz and clip ends. `--legs` adds five underlying leg meshes that the equipped set normally hides. `--strict` returns a failure on any tested crossing. Each Chrome capture must match the SHA-256 digests of the supplied armor, props, body, skeleton and clips.

The frozen R3 baseline used these commands.

```sh
C=art/lines/armor/r4/contacts
S=gauntlet/rounds/r3/snap10/dist/assets
W=gauntlet/rounds/r3/verdicts/warrior/work
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$C/check.py" -- --assets "$S" --frame "$S" --name snapshot --legs --sweep whirlwind --distance --zones --shots "$W"
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$C/check.py" -- --assets "$S" --frame "$S" --name snap10 --legs --sweep whirlwind --distance --zones --shots .eyes/results/armor-r4-before
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$C/check.py" -- --assets "$S" --frame "$S" --name snap10-all --legs --sweep all
```

The critic’s JPEGs in `snapshot/` have no Chrome hash log. The capture in `snap10/` has matching input hashes, poses and projected masks. `snap10-all/` covers 28 clips. The 41 pairs include 36 for equipped meshes and five for the hidden legs. The tests check inverse bind transforms and distinguish intersecting triangles from separated triangles with overlapping bounds.

| R3 surface crossing | 16 holds | 1,476 sweep samples |
|---|---:|---:|
| Back prop and hair | 5 | 91 |
| Back prop and cloak | 0 | 4 |
| Cloak and hair | 2 | 166 |
| Cloak and boot plates | 0 | 9 |
| Cloak and hidden shins | 0 | 5 |
| Distinct samples with a crossing | 7 | 263 |

The critic’s seven reports describe visual tangencies at the specified times. None of those seven pairs crosses in 3D at that exact instant. In Whirlwind the cloak passes through the boots from 0.267 through 0.383 s and again at 0.467 s. At 0.400 s the nearest vertex to the opposite boot or cloak surface is 7.091 mm away. The braid does cross the back prop in five other holds, including the main-hand swing at 0.25 s.

`contacts.json` gives per-frame face-pair counts and `affected_samples` counts each frame once per group. `zones.json` gives crossing times, material counts, centroid percentiles and minimum, mean and maximum original triangle vertex positions in millimetres. Skinned slots use the character’s bind frame. Props use their local frame. `--indices` adds vertex and triangle IDs in primitive order. `--zones` adds per-frame regions to the full sweep.

`projected.json` counts shared pixels at 1728 × 1117. Cyan marks the first mesh, amber the second and pink the area shared in projection. Close tiles A, E, F, H and L map to images 01, 05, 04, 11 and 12. Cases 02 and 06 also check the opposite side. Cases 08 and 09 show true back-prop crossings. Cases 13 and 14 show true cloak crossings.

## Gaps

Projection draws each selected surface independently and ignores occlusion by other parts. Ear and knee masks use bind-space subregions. The hair mask combines crest and loose strands. The 3D test uses whole meshes. Vertex-to-surface distances bound the nearest separation from above. The test cannot rule out containment without crossing, self-intersections within a slot, motion between samples or blended clips.

## Assumptions

The app uses the published rigid sockets and normalized skin weights. The hero, fixed viewport and held camera poses match the critic’s original pose scripts. Only the original `87381883` clip digest belongs in the R3 baseline. Later clip versions can alter the same equipment’s fit.

## Contract changes

None.

## Needs

No additional dependencies.

## Not done

This is a targeted fit diagnostic. The armor line separately checks the play-camera measurements and the visual read.
