# Glove close views

## Built

Use [both views](views.json) for the inventory close-ups. Hold `idle_combat` at 0.50 s with the interface hidden. Pass each entry’s `view` object directly to `__trainer.view`. The first shows Cutthroat’s Signet on the left glove. The second shows Don Julio’s Band on the right glove.

[Left glove](ring_1.png) · [Right glove](ring_2.png) · [Both at once](rings.png) · [Projected counts and hashes](readings.json)

## How it was checked

From the trainer root, run these in order.

```sh
blender -b --factory-startup -t 2 --python-exit-code 1 --python art/lines/armor/r4/jewels/find.py
blender -b --factory-startup -t 2 --python-exit-code 1 --python art/lines/armor/r4/jewels/compose.py -- --pair
```

Three.js sampled 14 held poses. Blender applied the matching inverse binds and checked triangle visibility on the equipped warrior including both props and the back stow. The angle search sampled the front hemisphere of each stone, then the second check traced a ray at each pixel center of a 576 × 372 image. White and cyan mark the left band and stone. Amber and violet mark the right band and stone. Each close view must retain at least 1,000 ring pixels and 250 stone pixels.

| Held view | Visible ring pixels including stone | Stone pixels |
| --- | ---: | ---: |
| Left glove | 3,597 | 698 |
| Right glove | 3,148 | 722 |
| Both, left | 142 | 26 |
| Both, right | 185 | 30 |

## Gaps

These are false-color visibility maps of the equipped warrior. Lighting, the yard and the target are outside the test. The grip ends cover part of each band. The [single view](pair.json) shows both stones together at 0.25 s into `attack_mh_2`, close to the edges of the frame. Use the separate views for detail. This cannot establish legibility at play size.

## Assumptions

The warrior faces away from world positive Z at [0, 0, 2.32]. The gem mask selects the local outward steel inset. Results use armor `1332dc10`, props `9d3ce41f` and clips `8855458f`. Rerun the checks for a changed glove, pose or body.

## Contract changes

None.

## Needs

No extra dependencies.

## Not done

No asset edits or running-product requests. The parent line handles Chrome capture.
