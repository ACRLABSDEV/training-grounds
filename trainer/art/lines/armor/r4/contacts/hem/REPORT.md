# Lower cloak tests

## Built

Use `flow.py` on the initial round 4 fur. It adjusts depth and smooths the transition from the hips to the right shin twist, left shin and second tabard joint. Support at mid-shin is 29% pelvis, 42.2% right shin twist, 22.6% left shin and 6.2% tabard. The weights fade to the original upper treatment at the pelvis. The function uses the existing hip, knee, ankle and shoulder landmarks. It changes no joints.

Apply the function to each finished cloak vertex, including the piping and fur strands. The mesh builder stores Blender’s Y and Z in the opposite order to the model’s height and depth, with depth negated.

```python
for i,p in enumerate(g.xyz):
    z,g.weights[i]=hem_fit(p.x,p.z,-p.y,hip,mid,half,g.weights[i])
    p.y=-z
```

`free.py` is the earlier shin curve. For a cloak already using it, keep the same depth correction and change the interpolation to `t=h+.55*h*(1-h)`. `retime.py` tests that change alone.

## How it was checked

The archived first fur pass uses armor `d5f67d91`, body `94f4a72d` and clips `fddf798b`. The comparison counts distinct samples where the cloak crosses each surface. The triangle tests include waist and leg plates, boots, hips, thighs, shins, feet and claws. The body under the plates stays in this test.

| 60 Hz, all 28 clips | Poses | Boot | Shin | Foot | Other five |
|---|---:|---:|---:|---:|---:|
| First fur pass | 1,594 | 245 | 213 | 156 | 0 |
| Revised shin curve on the same mesh | 1,594 | 0 | 0 | 0 | 0 |
| Revised shin curve with clips `bfa1b879` | 1,614 | 0 | 0 | 0 | 0 |
| Published armor `79386fb5`, clips `8be0a1a0` | 1,624 | 0 | 0 | 0 | 0 |
| Same published mesh with only the interpolation changed in memory | 1,624 | 0 | 0 | 0 | 0 |
| Published revised armor `dcabcefc`, clips `8be0a1a0` | 1,624 | 0 | 0 | 0 | 0 |

The 240 Hz checks include Whirlwind and both main-hand swings plus the 16 critic holds. Each 583-sample run found zero lower-body crossings. I checked the revised shin trial on the archived fur, then checked the `79386fb5` and `dcabcefc` exports directly.

[The turn plotted from the first fur pass](turn.png) compares three weight choices on the same surface. The shin curve keeps the two lower corners facing with the hips through the full 360° turn. Its largest yaw difference from the bind orientation relative to the hips is 18.45° across the clips. The trial using the feet reaches 29.59° and has one step against the turn. The 95th percentile of the third difference of the centre hem position in hip space drops from 124.25 to 69.17 mm per frame cubed in Whirlwind. The original colliding fur moves more smoothly at 25.01. Comparison is at 60 Hz only.

The refined interpolation raises minimum vertical spacing between tracked rows in the spin from 3 to 28 mm on the initial fur. On `79386fb5`, the same interpolation change raises it from 14 to 23 mm. Minimum tracked length in that spin rises from 1.179 to 1.196 m. Measurements come from three columns of eight bind-space markers selected by proximity to fixed locations. Each trace sums straight segments. These are checks for collapse and reversal. The traces do not measure true material length.

The exported `dcabcefc` mesh kept at least 33 mm between the measured rows. Its shortest traced length in Whirlwind was 1.196 m. At 60 Hz it turned 360° with the hips with no opposing steps above the 0.025 radian hip movement threshold. The peak absolute yaw error was 16.82° across the clips. The spin’s 95th percentile third difference was 71.94 mm per frame cubed. See [that export’s measurements](dcabcefc-stability.json).

Run from the trainer root for the current assets.

```sh
H=art/lines/armor/r4/contacts/hem
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$H/verify.py" -- base 60 all published
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$H/verify.py" -- base 240 whirlwind,attack_mh,attack_mh_2 published
blender -b --factory-startup -t 2 --python-exit-code 1 --python "$H/metrics.py" -- final
```

These commands reproduce the archived comparison.

```sh
cd art/lines/armor/r4/contacts/hem
blender -b --factory-startup -t 2 --python-exit-code 1 --python verify.py -- base 60 all
blender -b --factory-startup -t 2 --python-exit-code 1 --python verify.py -- flow 60 all
blender -b --factory-startup -t 2 --python-exit-code 1 --python verify.py -- flow 60 all clips2
blender -b --factory-startup -t 2 --python-exit-code 1 --python verify.py -- flow 240 whirlwind,attack_mh,attack_mh_2
blender -b --factory-startup -t 2 --python-exit-code 1 --python metrics.py -- inputs --frame inputs --armor inputs --variants base fit feet free flow
blender -b --factory-startup -t 2 --python-exit-code 1 --python chart.py -- inputs --frame inputs --armor inputs
```

## Gaps

The hem still bunches in the tightest spin and moves abruptly as the legs cross. Joint weights do not simulate free cloth. No result covers unsampled intervals, clip blends, self-intersection within the cloak or the pending taller frame. Later clip revisions need fresh checks.

## Assumptions

The body, sockets and baseline shape come from the published rig. `field.py` constructs a conservative depth estimate to screen trial curves. `search.py` and `curve.py` explore possible blends. All reported fit results use independent triangle tests in `verify.py`. Rerun `field.py` in Blender before the exploratory NumPy scripts to regenerate the temporary arrays.

## Contract changes

None.

## Needs

The existing joints suffice for the sampled lower-body clearance.

## Not done

No generator, published GLB, clip or app edits. Upper back and mantle fit remain outside this test.
