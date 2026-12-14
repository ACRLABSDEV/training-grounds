# Brief: 3D assets in Blender

Working directory: `/Users/quanta/forever/trainer/art`. Write only here.

Blender 5.3 is on the path as `blender`. Run it without its window: `blender -b --factory-startup --python scripts/<file>.py`. The graphics card is not available in your sandbox, so EEVEE crashes; render and bake with Cycles on the CPU.

## Goal

Original, realistic assets for a warrior training yard, generated entirely by Python scripts so that `blender -b --factory-startup --python scripts/build_all.py` rebuilds everything in under ten minutes. No downloaded assets, no manual steps.

Realistic means: physically based materials, baked texture maps (base colour, roughness, normal; at most 2048 px), bevelled edges, believable proportions and wear. Flat-shaded primitives stuck together are not acceptable.

Original means: these are our own designs. Do not imitate any existing game's characters, creatures, armour sets, heraldry or architecture.

## Assets

Write to `out/`. glTF binary, +Y up, front of a character or dummy faces +Z, 1 unit is 1 metre, origin on the ground at the centre.

1. `yard.glb`: a training yard about 30 m across. Packed-earth fighting circle with a worn stone border, timber palisade sections, weapon racks, plain cloth banners with an abstract mark of your own, braziers with emissive coals, low outer walls. At most 60,000 triangles.
2. `dummy_boss.glb`: the opponent, a target-dummy-style boss. About 3.2 m tall. Heavy timber frame, iron-banded torso, stuffed sack head under a dented helmet, a shield arm and a practice-weapon arm on a rotating crossbeam, old slash and scorch marks. Animation clips: `idle` (slow sway, loops), `hit_light`, `hit_heavy` (recoil and settle), `spin` (the crossbeam turns once). At most 40,000 triangles.
3. `warrior.glb`: the player's character. An original tall, lean, tusked warrior of our own design, about 2.1 m, in a plate-and-leather harness. Choose your own palette and silhouette. Rigged with an armature; bones named `hand_r` and `hand_l` carry the weapons. Clips: `idle_combat` (loops), `attack_mh` (right-hand swing, about 0.5 s), `attack_oh` (left-hand swing), `strike_heavy` (both weapons), `whirlwind` (a full spin), `shout`. At most 50,000 triangles. If smooth skinning looks broken, build the body from rigid parts parented to bones instead; clean rigid parts beat torn skin.
4. `weapons.glb`: a one-handed axe, sword, mace and dagger, a shield and a two-handed mace, each a separate named object with its origin at the grip. At most 6,000 triangles each.
5. `manifest.json`: for each file its path, triangle count, bounding box in metres, texture sizes, animation clips with durations in seconds, and bone or object names a program needs (weapon bones, weapon object names).

## Review loop

Render previews to `preview/` at 1280x720 with at most 128 samples: one per asset, and `scene.png` with the warrior facing the dummy in the yard under late-afternoon light. Open each render yourself, name what looks wrong, fix it and render again. Do at least two passes per asset. After export, re-import each `.glb` into an empty scene and confirm the clip names, bone names and triangle counts match the manifest.

## Report

Besides the common sections: the wall-clock time of `build_all.py`, each asset's triangle count and file size, and an honest list of the visual defects that remain in the final renders.
