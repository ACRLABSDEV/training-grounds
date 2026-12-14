# Spaulders of Heroism

**Study only.** The [Round 4 handoff](../../../../../gauntlet/rounds/r4/armor.md) retains Champion in the published outfit. Heron was backed out. The measurements below were not re-measured on the final files.

## Built

Use [heron.py](heron.py). Its entry point is `spaulders(g,sample,specbones)`. It fits two asymmetric steel shelves to each upper-arm origin and shoulder span. Each shelf has a satin bronze lip, a stitched underarm cuff, crossed supports, folded leather, three lower lames and a cyan front stone. The left saddle keeps both sockets for the back prop. The front of the right plate recedes to give the raised forearm room.

[Study board](comparison/board.png) · [Projected left ear in tile F](comparison/ear.png) · [Rear](heron/back.png) · [Front](heron/front.png) · [Side](heron/side.png)

The round cap repeated the helmet shape. The first wing was too narrow across the front, floated over the deltoid and cut into the arm in motion. The rigid lower flare on the second plate met the wrist in Overpower. The leather bellows and narrower forward edge corrected the unsupported shelf and cleared the wrist at the held time. Lowering the front left rim and transferring some of its weight to the upper spine exposed the ear.

## How it was checked

The board uses pass 11 as a constant frame. Its play projection follows the trainer camera in the armor projection study. The game crops and rendered warrior are shown at matched character height. The comparison isolates the armor under studio lighting. Use the armor line's Chrome captures to judge the scene and its thresholds.

| Shoulder shape | Left ear hidden in tile F | Wide view |
| --- | ---: | ---: |
| [Round cap](baseline/audit-30-2821566f-pass11-holds.json) | 54 / 2,311 | 0 / 1,287 |
| [Broad plate](champion/audit-30-2821566f-pass11.json) | 1,985 / 2,311 | 821 / 1,287 |
| [Lower left shelf](heron/audit-30-2821566f-pass11.json) | 0 / 2,311 | 1 / 1,287 |

The 1,624 samples in [the 60 Hz pass 17 sweep](heron/audit-60-a123c414-pass17.json) use clips `a123c414`. The exported local shoulder has 13,460 triangles. The entire shoulder cleared the ranged prop and cloak in every sample. Metal cleared the face, ears, main helmet shell, both arm regions and wrist armor. The upper sleeve uses the body line's shape and skin weights. The audit sorts this region by its original uniform vertex dye. It checks metal against the underlying upper arms and forearms and excludes the deliberately coincident leather there.

The earlier pass 11 test uses cached samples from clips `2821566f`. Its 836 samples include the critic's holds. No metal crossed the checked meshes in those samples. A support crossed that version of the cloak during Dynamite at 0.233 s. The newer pass 17 drape cleared the support.

Run the isolated study from the trainer root. The local exports remain in this study directory. The first audit command includes assertions on the exact close ear view, the 16 held poses and the two back pieces. The last commands recreate the historical comparison with the saved pass 11 samples.

```sh
cd art/lines/armor/r4/spaulders
blender -b --factory-startup -t 4 --python-exit-code 1 --python testbed.py -- heron p17 renders export
blender -b --factory-startup -t 2 --python-exit-code 1 --python audit.py -- heron 60 17 strict
blender -b --factory-startup -t 2 --python-exit-code 1 --python audit.py -- heron 30 11 p11
blender -b --factory-startup -t 2 --python-exit-code 1 --python audit.py -- baseline 30 11 p11 holds
blender -b --factory-startup -t 2 --python-exit-code 1 --python audit.py -- champion 30 11 p11
for design in baseline shelf champion heron
do
  blender -b --factory-startup -t 4 --python-exit-code 1 --python testbed.py -- "$design" renders p11 comparison
done
python3 board.py
blender -b --factory-startup -t 2 --python-exit-code 1 --python tile.py
```

## Gaps

The right rim foreshortens in the main swing. In pass 17 the moving hair cover intersects the metal in 14 samples. The underlying braid and loose strands cross the metal in 7 and 8 samples respectively. The ear crosses the body-derived sleeve in 8 Execute samples. At Execute 0.30 s the shoulder contacts with the head and tusks are in the leather and sleeve. Remaining contacts and exact times are in the sweep's `hits` table. The test covers discrete poses and does not establish clearance between them or under blended tracks.

## Assumptions

These studies use the published rig, the archived pass 11 and 17 gear sources, the matching body and the existing animation tracks. The 60 Hz rerun reads the currently published clips. Compare the stored digests before using the counts with a later clip revision.

## Contract changes

None. The same slot, shoulder bones, attachment points and three material names remain.

## Needs

The final scene capture and animation check belong to the assembled armor run.

## Not done

No shared export, app change, capture-service request or human speed comparison was made by this isolated study.
