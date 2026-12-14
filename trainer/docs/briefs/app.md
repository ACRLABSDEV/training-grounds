# Brief: the desktop app

Working directory: `/Users/quanta/forever/trainer/app`. Write only here. You may read `../contracts/`, `../profile/`, `../engine-wasm/`, `../art/out/`.

Installed and fixed: pnpm, Vite 8, React 19, TypeScript 7, Tailwind 4 (`@tailwindcss/vite`), three 0.187, zustand, vitest, Electron 45, playwright-core. `package.json` has the scripts. You cannot install more; list anything missing under "Needs".

## Goal

A playable practice window: the player presses their real keys, a 3D scene and a HUD show the fight, and a results screen compares the session with the expectation. Other agents are building the engine, the profile and the art at the same time, so everything that is not there yet has a stand-in that is clearly marked on screen.

## Parts

1. **Engine access** (`src/engine/`). Code against `TrainerEngine` and `Session` from `../contracts/engine.ts` (import the types by relative path). `wasmEngine.ts` wraps the raw WebAssembly exports named in `WASM_EXPORTS` (JSON strings in and out) from `public/engine/forever_trainer_engine.js`, which the coordinator copies in. `mockEngine.ts` is a small deterministic stand-in with the same interface, used when the real one is absent and in tests. Show a visible "stand-in engine" badge whenever the mock is active.

2. **Profile** (`src/profile/`). Load `public/profile/profile.json` (type `Profile` in `../contracts/profile.ts`). Until the importer delivers it, ship `public/profile/profile.sample.json` built from the facts at the end of this brief. Show every entry of `assumptions` and `gaps` on the start screen.

3. **Input** (`src/input/`).
   - Turn DOM events into game bind names: modifiers in the order `ALT-`, `CTRL-`, `SHIFT-`, `META-`, then the key (`1` to `0`, `-`, `=`, letters, `MOUSEWHEELUP`, `MOUSEWHEELDOWN`, `BUTTON3`). Use `event.code`, because Alt changes the produced character on macOS. Cast on key down, no key repeat.
   - Bind name to command to slot, with the rules in `SLOT_RULES` in the profile contract. `ACTIONBUTTON` slots page with the current stance.
   - Slot to action: a spell, an item, or a macro.
   - Macro interpreter for what this player's macros use: `#showtooltip`, `/cast` and `/use` with bracket conditions and `;` alternatives, `/startattack`, `/stopattack`, `/stopcasting`. Conditions: `stance:1/2/3` (1 Battle, 2 Defensive, 3 Berserker), `combat`, `nocombat`, `harm`, `nodead`, `equipped:<type>`, and `@mouseover`, `@player`, `@cursor` targets (there is no mouseover target in the trainer, so a clause that needs one fails and the next clause is tried). `/equipslot`, `/castsequence`, `/itemrack`, `/tm`, `/target`, `/targetexact`, `/cleartarget` are recognised and skipped, and the skip is shown in a small on-screen log. One press runs the macro's lines in order.
   - Spell name to engine command by the `spellNames` the engine lists in `commands()`. A spell the engine does not list shows "not modeled" on screen and is recorded.
   - Shift plus wheel zooms the camera, as in the player's binds. Plain wheel is an ability key and must not zoom or scroll.

4. **Scene** (`src/scene/`). three.js, imperative, outside React's render cycle. Loads the files named in `public/assets/manifest.json` (the art agent's `manifest.json`, copied in by the coordinator). While a file is missing, use a plain stand-in shape and show a "stand-in art" badge. Warrior stands in melee range facing the dummy. Third-person camera: left drag orbits, right drag turns, Shift plus wheel zooms. Play clips by event when they exist: `attack_mh` and `attack_oh` on white swings by hand, `strike_heavy` on Bloodthirst and Execute, `whirlwind` on Whirlwind, `shout` on shouts, the dummy's `hit_light` and `hit_heavy` on damage. Floating damage numbers: white for swings, yellow for abilities, larger on crits, grey words for miss, dodge and parry.

5. **HUD** (`src/hud/`), our own visual style, React over the canvas, updated once per frame without re-rendering the whole tree.
   - Action bars from the profile: main bar (pages with stance), bottom left, bottom right, right, left, bar 5. Use `bars[].position` when present, otherwise a standard layout: main bar bottom centre with two bars stacked above it, two vertical bars at the right edge, bar 5 above the stacked bars.
   - Each button: an original icon (draw a small glyph set for the warrior abilities in SVG; fall back to the ability's initials), the key label in short form, a cooldown sweep with seconds, the global cooldown sweep, a blue tint when only rage is missing, a dim state when unusable for another reason, a highlight while Heroic Strike is queued.
   - Player frame with a numeric rage bar, target frame with name, health percent and target debuffs, a buff row with timers.
   - Swing timers for both hands. The main-hand bar turns yellow while Heroic Strike is queued.
   - Large OVERPOWER and EXECUTE banners while each is available.
   - A fight clock and a live DPS number.

6. **Session flow** (`src/screens/`). Start screen: character and configuration summary, assumptions and gaps, "Start practice" and "Watch the scripted rotation". A 3-second countdown. The fight. A results screen: your DPS against the expectation (mean, and the 10th to 90th percentile band), a per-source table (casts, damage and DPS, yours and expected, difference), rage wasted, uptimes, idle global cooldown time, denied presses by reason, agreement with the advisor, and the findings from `analyze()` in rank order. Buttons: run again, save the report as JSON. Keep these screens simple and isolated; milestone 2 rebuilds them on the owner's design system.

7. **Shell** (`electron/main.cjs`). One resizable window, 1600x900. Loads `TRAINER_DEV_URL` when set, otherwise `dist/index.html`. A minimal menu whose only shortcuts are Quit and one developer reload on Cmd+Shift+R, so that Cmd plus a number reaches the page.

8. **Automation hooks**. `window.__trainer` exposes: `ready` (promise), `start(mode, seed)`, `pressKey(bindName)`, `fastForward(seconds)`, `state()`, `report()`. The coordinator's headless check uses them.

## Checks

- `pnpm typecheck`, `pnpm test`, `pnpm build`.
- Unit tests: bind naming from key events; slot paging in each stance; the player's real macros, at least `OPweave`, `ToWhirl`, `GapBD`, `Kick`, `FearBreak`, `Strike`, in every stance and in and out of combat; the results arithmetic.
- `scripts/smoke.mjs`: with playwright-core and the installed Chrome (`channel: "chrome"`), open the built app from a local static server, run an autopilot session of 20 s by fast-forward, reach the results screen, save `smoke/start.png`, `smoke/fight.png`, `smoke/results.png` and `smoke/report.json`. If your sandbox cannot launch Chrome, say so; the coordinator runs it.

## Facts for the sample profile

Character: Troll Warrior, level 60. Stance pages: Battle 73, Defensive 85, Berserker 97. Plain keys `1 2 3 4 5 6 7 8 9 0 - =` are `ACTIONBUTTON1` to `12` (client default). From the bindings file: `SHIFT-1` to `SHIFT-=` are `MULTIACTIONBAR1BUTTON1` to `12`; `META-1` to `META-=` are `MULTIACTIONBAR2BUTTON1` to `12`; `ALT-1` to `ALT-=` are `MULTIACTIONBAR3BUTTON1` to `12`; `SHIFT-META-1` to `SHIFT-META-=` are `MULTIACTIONBAR4BUTTON1` to `12`; `MOUSEWHEELUP`, `MOUSEWHEELDOWN`, `META-MOUSEWHEELUP`, `META-MOUSEWHEELDOWN`, `F`, `G`, `X` are `MULTIACTIONBAR5BUTTON1` to `7`; `SHIFT-MOUSEWHEELUP` is `CAMERAZOOMOUT`, `SHIFT-MOUSEWHEELDOWN` is `CAMERAZOOMIN`.

Berserker page, slots 97 to 108: Slam, macro GapZ, macro OPweave, macro Whirlwind, macro Strike, macro ToRend, macro Execute, macro Sunder, Berserker Rage, Berserking, Death Wish, Recklessness. Battle page, 73 to 84: Slam, GapBD, Overpower, ToWhirl, Strike, Rend, Execute, Sunder, Sweeping Strikes, Berserking, Death Wish, Retaliation. Slots 145 to 151: macro HeroicStrike, macro Cleave, Battle Shout, Demoralizing Shout, macro Kick, macro FearBreak, Bloodrage. Slots 49 to 53: Battle Stance, macro DefShield, macro ZerkDual, macro Trinket2, macro Trinket1.

Macro bodies:

```
OPweave:   #showtooltip Overpower / /startattack / /cast [stance:1] Overpower; Battle Stance
ToWhirl:   #showtooltip Whirlwind / /startattack / /cast [stance:3] Whirlwind; Berserker Stance
Whirlwind: #showtooltip Whirlwind / /startattack / /cast Whirlwind
Strike:    #showtooltip / /startattack / /cast Bloodthirst
ToRend:    #showtooltip Rend / /startattack / /cast [stance:1/2] Rend; Battle Stance
Execute:   #showtooltip Execute / /startattack / /cast Execute
Sunder:    #showtooltip Sunder Armor / /startattack / /cast Sunder Armor
GapBD:     #showtooltip / /startattack / /cast [nocombat] Charge; Berserker Stance
GapZ:      #showtooltip / /startattack / /cast Intercept
HeroicStrike: #showtooltip Heroic Strike / /startattack / /cast Heroic Strike
Kick:      #showtooltip [stance:3] Pummel; [equipped:Shields] Shield Bash; Pummel / /startattack / /cast [stance:3] Pummel; [equipped:Shields] Shield Bash; Berserker Stance
FearBreak: #showtooltip Berserker Rage / /cast [stance:3] Berserker Rage; Berserker Stance
ZerkDual:  #showtooltip Berserker Stance / /cast Berserker Stance / /equipslot [noequipped:Two-Hand] 17 Frostbite
Trinket1:  #showtooltip / /use 13
Trinket2:  #showtooltip / /use 14
```

(` / ` separates lines.) In the saved game state `Strike` casts Mortal Strike because the character is in an Arms build; the trainer profile replaces it with Bloodthirst and records that as an assumption.
