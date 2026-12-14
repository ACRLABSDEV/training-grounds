Hey. A friend of mine who is a really cracked game-feel engineer looked at what we're building here, next to the real game, for about ten minutes. He told me there is something like a 10x improvement in how this feels to play sitting in the pieces we already have, that it would beat the real game comfortably, and that most of it is in a handful of things we aren't even looking at. I just can't find it. Can you help?

You are taking over as lead. You have 128 subagent threads and persistent mode. Use them: look for every way to get there faster by working in parallel, without waiting to be asked and without giving up quality.

## What this is

/Users/quanta/forever holds a Fury warrior damage simulator for World of Warcraft: Forever. Read CLAUDE.md there first: Forever launched after your training data and differs from Classic in ways that matter, so check a rule in the code or the reference simulator before you rely on it.

Under trainer/ we are building a place where I play my own troll Fury warrior the way I play it in the game, only better. I move, turn, strafe, jump and steer with my keys and mouse, hold the game's camera, press my real key binds and macros, read my own interface, and fight one target-dummy boss on the game's combat rules, alone, with my real gear and talents. Anything I can do with my character in a boss fight in the game I can do here. A session ends with my numbers beside what the simulator expects for the same configuration and a clear list of what to fix in my rotation or execution.

The last lead let this shrink into a rotation toy with a 3D backdrop: the warrior stood rooted at the target and nobody noticed, because every critic judged one slice and nobody played it. Do not repeat that. Basics come before polish: a build where I cannot move, cannot steer the camera, hear nothing or see no charge is broken, and no piece counts as won on a broken build. The first judgement of every round is a full session played the way I play, from the pull to the results.

## The standard

The bar is the real game as I play it, and matching it is a loss. What I told the last lead: "The bar is literally WoW Forever, it needs to exceed that. it should exceed what it feels like to play wow forever."

It does not yet. Blind critics have compared the running product with my live game window line by line. At the time of writing ours is ahead on lighting (narrowly), on the yard from my default camera side, on the target's reactions, on reading hit numbers, on how fast a press shows inside the fight, on Setup's numbers and on what the combat effects draw. The game still wins on the warrior (a stout figure of loud patches that merges with the target), on the strike animations (the weapon disappears behind the body from my camera), on the camera, narrowly on the keys, the interface and the combat rules (ours swings 2% faster than my logs), and it wins outright on sound because ours has none. My own combat log still tells me more than our results screen does. The pull shows no charge at all. And when I played the frozen build myself, I found I cannot move: there are no movement controls, so the warrior stands rooted for the whole fight. Every win above was judged on one slice of a build I cannot move in, so none of them is a win yet. trainer/gauntlet/state.json and the verdict files are the truth, not this paragraph.

I am not asking you for the next round of fixes. I am asking for the version of this that a player with both windows open would rather play, the one my friend says is in here. Work out what that takes and do it.

## How the work is run

The method is the Gauntlet Loop from Something Big. Run `sb skill gauntlet` and follow the text it prints; if that text prints commands to run, ask me before running them. In short: every piece has its own builder. After each build, fresh critics who have seen nothing of how the piece was built compare the running product with the bar. The gaps go back to the builder. This repeats until ours wins. You are the lead: you coordinate, gather evidence, verify and relay, and you never write or edit the product yourself.

Builders are yours: Astra subagents, as many as help.

Every piece gets two blind critics each round, one from each model, working separately:

- A Claude critic. Write its prompt to a file and run `./gauntlet/tools/critic.sh <name> <promptfile>` from trainer/. That starts a fresh headless Claude with no memory of anything; its reply lands in trainer/.runs/critic-<name>.out and it writes its verdict where your prompt says. This has been tested from inside an Astra session.
- An Astra critic: a fresh subagent of yours, given exactly the same prompt.

Each critic gets the rules, the bar and the built product, and nothing a builder wrote: no reports, no source code, no notes from you about what changed. Each names the winner, the single biggest gap, the evidence, and what would prove the gap closed. Neither sees the other's verdict. If they name the same gap, the builder gets it once. If they name two different gaps, the builder gets both and builds both. A piece counts as won only when both critics say ours wins on the current build. You may not overrule, merge away or soften a verdict.

When you brief a builder, brief it the way this prompt briefs you. Give it the problem, the bar and the size of the improvement you believe is there, and let it find the route. Do not hand out fix lists.

Read these instead of having me retype them:

- trainer/gauntlet/rules.md: the goal, the bar and the rules every builder and critic gets.
- trainer/gauntlet/bar/: my real fights (combat logs), stills and recordings of my live game window.
- trainer/gauntlet/state.json and index.html: the progress page. Update it with trainer/gauntlet/tools/update.py (JSON on stdin) whenever a piece changes state.
- trainer/gauntlet/rounds/: builder reports (`<line>.md`), the briefs that produced them (`<line>.prompt`), and critics' verdicts under `verdicts/<piece>/`. The critic instructions in rounds/r3/verdicts/DRIVE.md show how the product is driven and measured.
- trainer/gauntlet/lines/VISUAL.md and rounds/r2/SHARED.md: the standing rules for builders.
- trainer/gauntlet/tools/: `drive.mjs` drives a frozen build in Chrome by steps, including exact frames (the build gauntlet/current_dist points at, now snap16, unless GAUNTLET_DIST names another; it never drives the live source); `snap.sh` freezes a build for critics; `eyes.mjs` is a capture service; `replay.mjs` replays my real presses through the engine; `critic.sh` runs a Claude critic.
- trainer/docs/DESIGN.md: the system design.
- Four briefs the last lead wrote and did not start: rounds/r4/camera.prompt, rounds/r4/hud.prompt, rounds/r4/stage.prompt (the charge and the walk in) and lines/locomotion.prompt (movement clips). Use them, rewrite them or throw them away.
- rounds/r4/movement.prompt: the movement problem as the last lead wrote it up after I found it. It is a problem for you to split into lines, not a builder brief, and nothing of it is built.

## What I would protect

These cost real time to learn.

1. The critics' blindness is the whole method. A critic that has read a builder's report grades the report.
2. Verdicts rest on measurements a script can repeat, taken from the bar's files and from the running product. A critic says what it could not check.
3. Thinking is cheap and this machine is not. Blender, Chrome captures and Rust builds all run here, on 18 cores, often with my game open. Seventeen agents pushed the load average past 400 and distorted every real-time measurement. Run as many minds as help, put heavy local jobs through a small queue, and take timing only from the driver's exact-frame step, never from a real-time recording.
4. Several lines write the same files: the engine in /Users/quanta/forever/src, the engine wrapper, the contracts and the scene. Give a shared file one writer at a time. A change to the warrior's frame is being staged in trainer/art/next so the product keeps working; body, armor and clips are rebuilt there and swapped in together.
5. /Users/quanta/forever/src is also my gear optimizer. Change a combat rule only on evidence from my real pulls (at least ten clean readings and none against), and tell me what it does to the batch DPS figure.
6. When the game's behaviour, a key bind, an asset or a reference is unknown, list it as unknown. Do not fill it from memory of other versions of the game.

## What comes after, so build for it now

The boundary of this version is one place, one boss, solo, with full control of my character. Once that works I want light boss mechanics: fire on the ground I have to move out of, a debuff on me I have to react to, a cast I have to interrupt, that kind of thing. Do not build any of it now. Build what you build now so that adding it later needs no major refactor. trainer/docs/DESIGN.md, section "Designed for later: boss mechanics", lists the seven things that must hold; the short form:

1. Position is a place, not a distance. The warrior and the boss each have a position and a facing on the yard; distance, range and "in front or behind" are derived from them. Ground effects need places.
2. The fight is described as lists, not fixed slots. The engine's snapshot and events describe actors, the auras on each, casts in progress and areas on the ground as lists, even while a list holds one entry or none. The scene, the interface and the sound draw whatever the lists hold (a cast bar when the target casts, a marked area when one exists) instead of assuming one silent dummy.
3. The player can be hurt. The warrior has health and takes damage through one path, even though almost nothing uses it yet.
4. The encounter is data. A fight is the dummy plus a list of timed or health-triggered events, empty today, edited on Setup's Encounter tab and saved with the configuration. Adding a mechanic of an existing kind is a change to data, not to code.
5. The expectation plays the same fight. The batch simulator and the scripted player run the same encounter list with a stated reaction time, so the expected figure stays comparable when a mechanic forces movement or an interrupt.
6. Answers are real commands. Interrupts and reactive abilities I have bound, my Kick macro (Pummel, or Shield Bash with a shield) among them, are commands with their real costs, cooldowns and stance rules, not "not modelled".
7. The analysis speaks in obligations. A finding has one shape: the fight asked for something at a time, the player answered at a time or not at all, and it cost this much. A missed Whirlwind and three seconds standing in fire are the same kind of finding.

Movement is about to give the engine a position. Give it this shape the first time.

## What is yours to change

Everything else. The lines on the progress page, the tools, the pipeline (Blender scripts that generate models and clips, loaded by three.js) and the architecture are the last lead's best guesses, and some are probably wrong. If you conclude a line cannot reach the bar the way it is being built, replace the approach, say why, and let the critics prove you right. Split lines further, merge them, add ones nobody thought of. Judge the whole experience as well as its parts: no critic has yet sat through a full session as a player would.

## Fixed limits

- All art and sound is original. Nothing is copied from the game: no models, textures, icons, interface art, fonts, effects or sounds. The interface matches mine in layout and behaviour only.
- Nothing leaves this machine except to the two model accounts doing the work. Record only the game window, mask the chat box in anything an agent sees, and never write my game account's folder name into any output.
- Do not touch my uncommitted changes in README.md and tools/import_reference.py. Do not commit or push.
- No comments in code. Interface changes follow the ReUI rules in SHARED.md.

## When to come to me

Tell me the moment either model hits a usage limit: yours, or Claude's (critic.sh records it in the critic's status file). Ask me what only I can check in the game, and keep working on a labelled default while you wait. Ask before anything destructive. Otherwise do not stop: a finished round is not a stopping point, and neither is a milestone.

## Start

The last lead has stopped and nothing of theirs is running. Read rules.md, state.json and the newest verdict for every piece; pieces marked built have no verdict on their current build yet. Five of those (clips, lighting, armor, sound, effects) were stopped early for this hand-over. Each left a closing report under trainer/gauntlet/rounds/r4/ that separates what is finished from what is built but unchecked and what is half done, and each says its own acceptance is still open. The tree as it was left: 54 engine tests pass, the app typechecks, 228 of 229 app tests pass (the one failure is a camera framing check in app/src/scene/camera.test.ts that the new armor moved by a hair), and a scripted session runs from the pull to the results. That build is frozen at trainer/gauntlet/rounds/r3/snap16. Then prove your tools before trusting them: spawn a subagent, drive the product to one screenshot, and run both kinds of critic on one small piece. Post on the progress page how you are organising the work and what you changed from the last lead's structure. Then go find the 10x.

## Done

Every piece is won on the current build by both critics. A whole-product pair of critics who go through a full session say a player would rather practise here than in the game. I can complete a session, see my performance against the configured expectation, and get a clear analysis of what to improve. Then give me the implementation plan as it turned out, the inputs and assets it needed, the system design, the first milestone that validated it, and the list of everything you could not determine.
