# Reading the armor silhouette

## Built

[Combat idle and main swing](armor-r4-mane/board.png) show the Chrome image and the critic's binary mask in identical windows. The two panels on the right use visible geometry from the corresponding [Three.js projection](../projection/armor-r4-mane/table.md). The [counts](armor-r4-mane/edges.json) separate outside edges facing the dummy from those facing the rest of the scene.

## How it was checked

From the trainer root, run this after the capture has an observed asset record, `measure.py` has measured its crops, `projection/project.mjs` has written its labels, and `outlines.py` has counted its pixel pairs.

```sh
python3 art/lines/armor/r4/mask/board.py armor-r4-mane
```

Replace the last argument with the full capture ID. The board and edge counts land in the corresponding subdirectory here. Each board checks the served GLB and skeleton hashes, both source PNG hashes, projection alignment for actor and dummy, and visible pixel counts against the outlines. It reads back all six image panels and verifies every byte against 2× nearest-neighbor copies. The checks passed on [comb](armor-r4-comb/board.png) and [mane](armor-r4-mane/board.png). A deliberate one-pixel shift of the idle panel failed the readback check.

On mane the idle head had 159 outer pixel pairs against the dummy, two against the yard. Only 35 of the 161 changed the mask. In the main swing every exposed edge of the mace head touched the dummy and just 12 of 125 changed the mask. Even the idle axe showed only four changes in its 85 yard-facing pairs. The player and dummy still merge in both raw masks.

```sh
python3 art/lines/armor/r4/mask/target.py art/out/target.glb
```

The [target comparison](target.json) covers the R4 starting target `b11a9abb` against snap10 `24d42f5a`. The GLB JSON and all three image streams match. Only the defeated animation and two bytes in the tangent buffer differ. The idle track and mesh positions match. Rerun against a file if its hash changes.

## Gaps

The official mask counts any pixel far enough from the ground color, including the shaded yard and the dummy. A few opposite-colored pixel pairs need not trace a recognizable contour. The colored parts locate missing edges. They cannot satisfy the silhouette criterion or measure human recognition time.

## Assumptions

The visible surface at the pixel center comes from the projection's depth buffer. A single sample can miss a partially covered edge in Chrome. No pixels are shifted. The head uses head and helmet pixels above screen y = 1082, matching `outlines.py` and excluding the nape. Shoulder slots include fitted sleeves. The projection splits each hand prop at model z = 0.387 by triangle centroid to estimate its head. Left and right are anatomical.

The board sums only the target and background contacts already counted by `outlines.py`. Each contact uses horizontal or vertical neighbors within the critic's mask crop. Adjacent warrior parts do not contribute. The figure and target box overlap statement uses four-connected white patches measured by `measure.py` across the full crop.

## Contract changes

None.

## Needs

The matching service capture, measurement files and projection IDs must remain available to regenerate a board.

## Not done

No camera, scene, asset or critic changes. No human timed test.
