# Art handoff

## Built

The four self-contained GLBs and [manifest](out/manifest.json) are in `out/`. [Scene preview](preview/scene.png) and [attack poses](preview/poses.png) show the imported models with equipment attached. Blender Python generates the meshes, materials, maps, rigs and clips. The build requires no downloads or manual preparation.

| Asset | Triangles | Bytes | Measured extent |
| --- | ---: | ---: | --- |
| [Yard](preview/yard.png) | 57,621 | 18,272,220 | 31.14 m across |
| [Dummy](preview/dummy_boss.png) | 23,304 | 7,944,908 | 3.205 m tall |
| [Warrior](preview/warrior.png) | 28,284 | 8,395,668 | 2.122 m tall |
| [Equipment](preview/weapons.png) | 11,180 total | 6,670,572 | Six independent grip origins |

Equipment triangle counts are 1,312 for `axe`, 1,168 for `sword`, 1,832 for `mace`, 1,168 for `dagger`, 3,868 for `shield` and 1,832 for `mace_2h`. All meet the 6,000 per-object limit.

The files use metres, +Y up and +Z forward. The manifest records rest bounds, mesh names and counts, bones, durations in seconds and embedded texture sizes. Vertex colors tint the baked 1152² atlas and 1024² earth maps. Roughness and metalness share the green and blue channels. The yard also has emissive coals.

## How it was checked

From `/Users/quanta/forever/trainer/art` with Blender 5.3.1, Cycles CPU, 24 samples per final preview.

- `time blender -b --factory-startup --python scripts/build_all.py > preview/build.log 2>&1` completed in **32.360 seconds wall clock** including baking, exporting, checking and rendering. All six PNGs measured 1280×720.
- `blender -b --factory-startup --python-exit-code 1 --python scripts/inspect_assets.py` exited 0 separately. The checker reads the GLB chunks, compares them with the saved manifest and imports each file into an empty scene. Mesh counts, bounds, grip origins, bone names, clip names, durations and texture checks passed. It sampled all ten clips at 30 fps, including the idle returns, both full turns, recoil and hand travel. Both single-hand clips last 0.5 s.
- For early passes I used `blender -b --factory-startup --python-exit-code 1 --python scripts/study.py -- weapons`, then the same command with `dummy_boss weapons`, `warrior dummy_boss` and `yard scene` after the maps were baked. The first yard attempt exposed an undefined material name, fixed before rendering. I disabled Blender's extra bone display mesh for imports and checked grip distance against the surface instead of the nearest vertex.
- I opened every asset and the assembled scene at least twice. I separated and reframed the equipment, flattened the raised scorch marks, fixed armor showing through cloth, sharpened the earth, reduced the coal brightness and reframed the yard. I also opened the attack pose sheet and widened it to fit the entire swing silhouettes. The final build replaces the working previews.

Blender reported a blocked user extension cache write, a startup cache-line warning and a glTF sampler warning. The material image nodes share sampler settings. All embedded maps reloaded and passed the size and variation checks.

## Gaps

- The warrior's face, clumped hair and hands still look stylized. Elbows and knees bend as rigid segments. Cloth and hair follow their parent bones without secondary motion. The feet pivot together in the spin.
- The dummy's scorch patch has a sharp edge and the straw is coarse. The helmet dent is subtle from the front.
- The yard repeats the standards and racks regularly. Dirt detail softens in the overhead view. The scene has a plain horizon, and the far hand is mostly hidden from this angle.
- The equipment preview suspends the pieces for comparison. The two mace heads share a silhouette and the metal pitting is pronounced.

## Assumptions

I used the brief's rigid-parts fallback with single-bone weights. The character has empty grip sockets so the app can exchange gear. The previews use the app's mace on `hand_r` and axe on `hand_l`. The six equipment meshes overlap at their local origins until selected or arranged. Dimensions exclude attached gear. I chose an original forked leaf emblem and teal, copper and dark steel palette. No combat rules or profile defaults were needed.

## Contract changes

None.

## Needs

No missing dependencies. The coordinator can copy the contents of `out/` together as planned.

## Not done

No outstanding art build or review checks. I did not copy files into the app or verify Electron playback. The clips have no separate two-handed grip correction or foot planting.
