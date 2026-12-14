# What the play camera resolves

The [rear views](landmarks.png) put the central crown about **1.77 shoulder spans** above the lowest boot in six shorter projections. Counting the arms as well brings the median to **1.70**. The prominent points beside the head give the critic’s rough one-eighth read. The actual skull remains hidden. The [side run](side_landmarks.png) gives one additional cue for the lower leg.

## Landmarks

I inspected the four owner stills and both 30 fps fights listed in [the working rules](../../../../../gauntlet/lines/VISUAL.md). I read the edges by hand on nearest-neighbour grids. The [rear data](landmarks.json) and [side data](side_landmarks.json) name the source, zero-based frame, crop and grid. Coordinates start at the upper left. Sizes are differences between estimated pixel edges, at 3456 × 2234 for the stills and 1728 × 1118 for the recordings.

Rear H runs from the central crown to the lowest visible boot. W spans the shoulder plates, including the outer relief. A takes the widest visible body or armor extent, including the gauntlets. I excluded distinct carried items, cast shadows, the opponent, and the high points beside the head. The out-of-combat still shows why this matters. Its central crown starts near y = 1085, the points near 1080, and a separate item near 1059. Including that item adds about 17% to H. Combat A has a flash over the upper body. The pose and overlap in B obscure the head. Combat C has a measurable crown but uncertain outer hands against the opponent. The sheath is hard to separate from the glove in some movie frames.

I selected six shorter views and three long strides to see how pose changes the ratios. These are convenient samples with readable landmarks. The shorter group includes movement. It should not be called an idle pose or used to estimate the amount of time spent in a stance. Many fighting frames overlap the target. The owner’s recordings show a two-handed loadout and provide no matched dual-wield guard.

| Source | W edges x | Crown to boot y | H × W | A | Collar y | Point y | Low glove y |
|---|---|---|---|---|---|---|---|
| Out of combat | 1683–1767 | 1085–1234 | 149 × 84 | 84 | 1099 | 1080 | 1190 |
| Combat C | 1687–1768 | 1103–1244 | 141 × 81 | 92 | 1115 | 1097 | obscured |
| Fight 1 f0 | 843–883 | 546–616 | 70 × 40 | 42 | 552 | 544 | 596 |
| Fight 1 f60 | 848–888 | 546–618 | 72 × 40 | 41 | 553 | 544 | 592 |
| Fight 2 f15 | 842–882 | 546–617 | 71 × 40 | 41 | 552 | 544 | 597 |
| Fight 2 f120 | 848–888 | 544–615 | 71 × 40 | 43 | 551 | 542 | 595 |
| Fight 1 f90 | 844–884 | 542–629 | 87 × 40 | 41 | 549 | 540 | 591 |
| Fight 2 f45 | 845–884 | 541–629 | 88 × 39 | 40 | 548 | 539 | 590 |
| Fight 2 f495 | 843–883 | 545–626 | 81 × 40 | 41 | 551 | 543 | 592 |

| Ratio | Shorter median | Observed range | Shorter read limits | Stride median | Stride read limits |
|---|---|---|---|---|---|
| H / W | 1.77 | 1.74–1.80 | 1.55–2.05 | 2.18 | 1.79–2.56 |
| H / A | 1.70 | 1.53–1.77 | 1.32–2.05 | 2.12 | 1.71–2.56 |
| H / window height | 6.35% | 6.26–6.67% | 5.99–6.89% | 7.78% | 6.89–8.23% |
| Crown to collar / H | 9.0% | 8.5–9.9% | 4.8–13.2% | 8.0% | 4.7–10.8% |
| Point to collar / point to boot | 12.2% | 11.0–12.3% | 7.9–16.3% | 10.0% | 6.9–12.9% |
| Crown to low glove / H | 71.4% | 63.9–71.8% | 56.6–79.4% | 56.3% | 50.0–64.9% |

Read limits show the sensitivity to choosing adjacent plausible edges, with both errors taken in opposite directions. Each ratio in the rear JSON contains the nominal value and its lower and upper limits. For a/b, the limits use (a − da)/(b + db) and (a + da)/(b − db). The table takes the most extreme limits across the selected frames. Shared endpoints make this conservative. It is a judgement about pixel ambiguity and gives no statistical confidence interval. I allowed ±3–4 px in movie H, ±3 in W, ±4 in A, ±2 in either head band and ±3 in glove depth. The corresponding still allowances are ±5–6, ±5–6, ±5–10, ±4–5 and ±5. The head band is only 6–7 movie pixels high. Small ratios merit particular caution.

## Camera and side run

The [camera calibration](../../../../../gauntlet/rounds/r3/camera.md) fits turns in the same recordings. The accepted pairs give median pitch 0.3855 rad (22.1°) and focal length about 1096 movie pixels. Near the centre of a rear view with +Z pointing away from the camera, projected vertical separation per unit local scale is approximately 0.927 ΔY + 0.376 ΔZ. A vertical ruler at constant horizontal depth would need a 1.079 multiplier. The pitch range of roughly 0.384–0.395 rad among accepted fits changes that multiplier to 1.078–1.084. A forward crown offset of 0.10 units would reduce the inferred vertical separation by 0.041 units. Ground motion, foot depth, yaw, body flexion and perspective can matter more than lens uncertainty. The head and foot of even a vertical ruler spanning 71 px would experience about 2.6% change in scale from depth at this pitch. The correction alone cannot recover standing height.

Fight 2 gives a short sequence of rightward runs. I picked every twelfth frame from f224 through f284 to keep the legs separated near the same phase. I read the two bends of each shin through the armor, with a nominal 2 px reading radius per endpoint and thus ±4 px per projected segment. The nearly upright leading segment has a **19.0 px** median (18.0–20.0). The almost horizontal trailing segment has a **20.7 px** median (19.2–22.2). Assuming both endpoints at equal horizontal depth and dividing the vertical component alone by cos(pitch) gives illustrative medians of 20.5 and 20.8 px. Scaling those by a 71 px rear view similarly corrected to 76.6 px gives roughly 0.27, with an edge-only range near 0.19–0.36. This crosses poses. It is a weak scale cue for the lower leg and cannot establish a resting bone ratio. The true angle to the view and the articulation inside each boot remain unknown.

There is **no close view** of the owner’s troll. The protruding points, hidden chin, armor, cloak, bends in depth and indistinct hips preclude a reliable anatomical head count, bare torso and hip width, belt height, thigh length, total arm length, standing height in metres or exact guard angles. The glove measurement reports where a silhouette ends in projection. Changing how the arm hangs can move that edge without any change of bone length.

## Reproduction

Run from this directory with FFmpeg and ImageMagick on the workstation. The scripts use the system Arial and Menlo fonts. The extraction and measurements read only the owner captures. All generated files stay in this directory.

```sh
python3 -B survey.py
python3 -B summarize.py
python3 -B side.py
```
