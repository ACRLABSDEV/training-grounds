# Play camera checks

From the trainer root, run the projection after the capture service finishes and before the next asset change. Set `run` to the name used for the capture.

```sh
run=armor-r4-fur
node art/lines/armor/r4/projection/project.mjs "$run" --all
head -40 "art/lines/armor/r4/projection/$run/boxes.md"
```

The command reads `.eyes/results/$run`, checks the captured asset hashes against the published GLBs and skeleton, and writes only to `art/lines/armor/r4/projection/$run/`. A hash mismatch stops the run. Without a capture hash ledger it produces geometry alone. The default poses are idle at 0.50 s and both swings at 0.25 s. `--all` adds a second idle and seven further attack samples.

| Output | Use |
| --- | --- |
| `table.md` | Pixel coordinates, positive socket axis directions, centers, visibility, gaps, projected overlaps and input hashes |
| `*-overlay.png` | Matching product capture, socket to prop center markers, then the closest surface at each pixel |
| `boxes.md` | Mesh and material occupancy for each critic rectangle, captured mean L* and contribution to the critic’s detail gradient |
| `boxes.json` | The same measurements grouped under `parts`, `materials` and `pairs` per box and pose |
| `centers.json` | Projection matrices, joint positions, pixel counts, occlusion sources and best RGB edge offsets |

The command below prints the main swing figure ordered by mesh size.

```sh
node -e 'console.table(require(process.argv[1]).attack_mh_025.fig.parts)' "./art/lines/armor/r4/projection/$run/boxes.json"
```

## Comparisons

```sh
node art/lines/armor/r4/projection/project.mjs base --all
node art/lines/armor/r4/projection/project.mjs latest
node art/lines/armor/r4/projection/project.mjs refit --old-pose --old-world
node art/lines/armor/r4/projection/project.mjs axepreview --old-armor --axe=0,12,141
node art/lines/armor/r4/projection/find.mjs latest
```

`base` reads the snap10 assets and the critic’s original images. `latest` reads the published assets without requesting a capture. `--old-pose` selects the snap10 clips, `--old-world` selects its body, rig and target, and `--old-armor` selects its armor and props. Angle previews rotate a copy of the prop in memory. Use a separate folder for these. The optional search ranks local center offsets using a 13-pixel disk. Its three columns give projected coordinates and fractions clear of the actor and clear of both actor and target for idle, main swing and off swing.

## Reading the checks

The CPU rasterizer poses the equipped meshes with Three.js and the published animation tracks. It uses the current 3456 × 2234 play camera and an idle target at time zero. The projection follows the socket and rig transforms in `scene/warrior.ts` and the camera setup in `scene/camera.ts`. Each head estimate uses triangle centers from local Z 0.387 onward. Mesh and material counts use the complete props. Surface identities are sampled once at the center of each pixel, so edge colors can include adjacent materials in the antialiased capture.

The edge check tests integer translations within ±4 pixels of the predicted boundary. A peak at zero supports alignment of geometry and image. Projected overlaps alone cannot establish physical intersections. The breakdown adds half the lightness difference of each pixel pair to each endpoint, then divides by the critic's gradient denominator. These contributions sum to the measured gradient within rounding error. The direct critic script remains the source for the pass criteria.
