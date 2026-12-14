[Current Round 4 handoff](../../../gauntlet/rounds/r4/armor.md) covers the published files, checks and unfinished draft. The Round 3 notes and images below are historical. Live output paths now point to Round 4.

# Armor · Round 3

[Full report and evidence](../../../gauntlet/rounds/r3/armor.md) · [inventory](inventory.png) · [side by side](comparison.png) · [close and strikes](detail.png) · [fit](fit.png)

## Built

All 17 equipped items and six alternate props. See [armor](../../out/warrior_armor.glb), [weapons](../../out/weapons.glb) and the [manifest fragment](../../out/manifest.d/armor.json).

## How it was checked

Run from the trainer directory.

```sh
blender -b --factory-startup --python-exit-code 1 --python art/lines/armor/build.py -- 21 fit full issues
python3 art/lines/armor/verify.py
python3 art/lines/armor/clearance.py sheet
python3 art/lines/armor/proof.py armor-lined-r3 865 572
```

[Build](release.log) completed. [Binary checks](verify.log) verified the 74 original joints, slot mappings, bindings and 148,654 equipped triangles. [Fit checks](clearance.log) cover 242 samples. [Capture steps](capture.json) and [Chrome evidence](proof.log) identify the tested files. To refresh, submit the same steps under a unique request ID, then use that ID in the proof command.

## Gaps

Open clipping remains in the braid, arms, bracers and tabard. The off-hand silhouette can merge into the boss. [Pose counts and outstanding contacts](../../../gauntlet/rounds/r3/armor.md#gaps).

## Assumptions

Blue for rare, violet for epic. Trinkets hang from the belt. Each occupied armor slot reuses one design. [Other weapon types](../../../gauntlet/rounds/r3/armor.md#assumptions) use named substitutes.

## Contract changes

None.

## Needs

Review the clipped poses with clips and playback. Follow the drink prop swap in the clips handoff.

## Not done

No exhaustive collision guarantee, full in-app swap test, two-hand animation changes or player preference result. The optional pnpx validator could not run. No app edits or commits.
