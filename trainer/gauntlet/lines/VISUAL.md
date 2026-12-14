# Look-and-feel lines: shared working rules

Read `/Users/quanta/forever/trainer/gauntlet/rules.md` first (goal, bar, rules), then `/Users/quanta/forever/trainer/docs/briefs/COMMON.md` (working rules: no code comments, no git commits, stay in your own paths).

## Why these lines exist

The owner looked at the first build and said the models, graphics, animation and motion miss the mark by a lot, and split the work into narrow lines. Their standard: the bar is World of Warcraft Forever itself, and the trainer must exceed it. A player who sees the real game and the trainer side by side must prefer the trainer on your line.

The first build missed for two reasons. Its characters were assembled from rigid primitive shapes parented to sixteen bones, so they read as toys. And nobody who built them ever saw them in the running product. Both are fixed by the method below. Follow it.

## Method

- Characters and creatures are continuous surfaces, modelled with real topology (edge loops at every joint, supporting loops for silhouette), subdivided, shaped at sculpt level, and skinned to the skeleton with smooth weights. Nothing organic or flexible is a rigid part parented to a bone. Rigid things (plate pieces, weapons, buckles) may be rigid, but they sit on the body, follow it, and never float or intersect in any pose.
- Shape first, then surface. The silhouette must read at play distance; then fine relief goes into baked normal, colour, roughness and ambient-occlusion maps (4096 for the warrior and the target, 2048 or more elsewhere).
- This is one character, one target and one small yard on an Apple M5 Max. Spend geometry and texture freely: the warrior may use 150,000 triangles. The lighting-and-rendering line measures frame time and will say if a budget is needed.
- Everything is original. Do not reproduce the game's own character models, creatures, item models, icons, textures, effects or sounds. Match and exceed the game in craft: proportion, weight, material, timing, clarity. The warrior is a troll in the general fantasy sense (tall, lean, long-limbed, tusked); design your own.
- Game facts come from files, never memory: the owner's character and gear in `/Users/quanta/forever/trainer/profile/profile.json`, ability and timing rules in `/Users/quanta/forever/CLAUDE.md` and the engine, measured motion timings in `/Users/quanta/forever/trainer/gauntlet/rounds/r1/motion/verdict.md`.

## The bar, as files

- `/Users/quanta/forever/trainer/gauntlet/bar/screens/`: full-size captures of the owner's live game window (3456x2234).
- `/Users/quanta/forever/trainer/gauntlet/bar/motion/`: recordings of the owner's live fights (`game_fight_1.mp4`, `game_fight_2.mp4`, 30 frames a second) and frame sheets. More recordings are added as `game_*.mp4` when the lead has them; list the folder. `ffmpeg` and ImageMagick (`magick`) are installed for cutting frames and crops.
- In the recordings so far the character is in an Arms build with a two-handed weapon and the camera is far away. Where the bar shows nothing for your line (a close view of a character, a dual-wield swing), say so in your report as a gap, and aim above the quality the bar shows elsewhere.

## Seeing your work

You cannot open a browser or use the graphics card in your sandbox. Two ways to see:

1. Blender renders with Cycles on the CPU, for assets. Always render what the player will see (from behind and above at play distance) as well as close views.
2. The lead's capture service, for the running product. Write a request file to `/Users/quanta/forever/trainer/.eyes/requests/<unique-name>.json` (write it under a `.tmp` name, then rename it). Content: `{"video": false, "steps": [ ... ]}`. Within about half a minute `/Users/quanta/forever/trainer/.eyes/results/<unique-name>/done.json` appears, next to the screenshots named in your `shot` steps (file names only; they land in that folder), `drive.out` (the printed result of every step), `log.txt` (build errors), and `video.mp4` when `"video": true`. Poll for `done.json` with a short sleep, for up to three minutes. The service copies everything in `art/out` into the app, merges `art/out/manifest.d/*.json`, builds the current app source and runs your steps in real Chrome on the graphics card, so you see everyone's latest work together.
   Steps: `{"do":"open","query":"?duration=60"}`, `{"do":"viewport","w":1728,"h":1117}`, `{"do":"start","mode":"autopilot","seed":5}` (or `"manual"`), `{"do":"ff","s":8}` (advance fight time), `{"do":"wait","ms":500}` (real time), `{"do":"key","k":"4"}` (a bind by game name), `{"do":"realkey","k":"Digit4"}`, `{"do":"eval","js":"..."}` (JavaScript in the page; its value is printed), `{"do":"shot","path":"a.png"}`. Add `"quiet": true` to a step to skip printing state. Hooks on `window.__trainer` for camera views, posing a clip at a time, hiding the HUD and reading frame statistics are listed in `/Users/quanta/forever/trainer/contracts/scene.ts` once the stage line has written it.

Work in a loop and show it: capture or render, put it beside the bar at the same framing (`magick` can montage), write down the three worst differences, fix them, repeat. Do at least three passes. Your report includes the last side-by-side image and what you still see wrong.

## Files

- Blender work for a line lives in `/Users/quanta/forever/trainer/art/lines/<line>/` with one entry script, run as `blender -b --factory-startup --python art/lines/<line>/build.py` from `/Users/quanta/forever/trainer`. You may read and copy from `/Users/quanta/forever/trainer/art/scripts/` (the first build) but do not edit it.
- Outputs go to `/Users/quanta/forever/trainer/art/out/` under the file names your task gives you. Describe each output in your own fragment `/Users/quanta/forever/trainer/art/out/manifest.d/<line>.json`, shaped `{"assets": {"<key>": {"path": "<file>", ...}}}`. Never edit `art/out/manifest.json` or another line's files.
- Run-time code for a line lives in the module your task names under `/Users/quanta/forever/trainer/app/src/scene/`. The module boundaries and the hooks are defined by the stage line in `/Users/quanta/forever/trainer/contracts/scene.ts`; do not edit another line's module.
- Keep `pnpm typecheck`, `pnpm test` and `pnpm build` passing in `/Users/quanta/forever/trainer/app` if you touch app code. For Rust builds use `CARGO_TARGET_DIR=/Users/quanta/forever/trainer/.target/<line>`.
- Finish by writing `/Users/quanta/forever/trainer/gauntlet/rounds/r3/<line>.md`: what you built (files), how you looked at it (commands, images), your last side-by-side against the bar, what is still worse than the real game, what you could not check, and anything you need from another line. Then reply with a ten-line summary.

Added 2026-12-14 13:40: the step list also takes real mouse and keyboard input, which is what a critic will use: `{"do":"mouse","action":"move","x":900,"y":400,"steps":12}`, `{"do":"mouse","action":"down","button":"left"}` (or `"right"`), `{"do":"mouse","action":"up","button":"left"}`, `{"do":"mouse","action":"wheel","dy":300}`, `{"do":"keydown","k":"Shift"}`, `{"do":"keyup","k":"Shift"}`.

## Exact frames, independent of machine load (added 13:55)

The machine is under very heavy load while many agents work, so a real-time recording drops and bunches frames: do not take timing from real-time video. Use the `frames` step instead. It freezes the clock, then for each frame advances the fight and the scene by exactly `dt` seconds and saves a JPEG:

`{"do":"frames","count":90,"dt":0.0166667,"dir":"/abs/dir","prefix":"f","clip":{"x":564,"y":180,"width":600,"height":460}}`

`clip` is optional (window pixels). It prints the fight time of every frame. Files are `<prefix>_0001.jpg` onward; make a video or a strip from them with ffmpeg or magick. Press keys or inject blows between two `frames` steps to time a response exactly (a `key` step, then `frames`). The clock stays frozen afterwards; `{"do":"eval","js":"__trainer.freeze(false); 1"}` releases it. During the pre-pull the printed fight time stays 0 while the scene still advances.

## Starting a session (corrected 14:40)

Until 14:40 the `start` step also advanced the clock by 0.02 s, which on builds with a pre-pull (snap11 and later) skipped straight into the fight with the scripted opener already done. It no longer does: after `{"do":"start","mode":"manual","seed":7}` the session is out of combat at 0 rage and the fight starts when you pull. To skip the pre-pull on purpose, add `"skipPrepull":true` to the start step or follow it with an `ff` step.

## Known limits of the exact-frame step (found by critics, 14:35)

The `frames` step advances the fight, the fighters, their effects and their shadows exactly. Three things do not follow it, and they are faults in the product's capture hooks, not in what you are judging:
- Floating combat numbers do not age while the fight clock is stepped this way. To time a number's life, inject a blow with `fire` with no session running and step from there.
- The yard's ambient motion (sky, foliage, banners, birds) stays still. Motion of the place has to come from real-time stills, marked as taken under load.
- `"skipPrepull":true` on the start step used to take effect only some of the time. The driver now retries until the fight has begun; check the printed phase all the same.
