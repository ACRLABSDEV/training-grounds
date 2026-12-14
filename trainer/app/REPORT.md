# App report

## Built

- Resizable 1600 × 900 Electron shell, development URL support and a local protocol serving dist/index.html. Quit and developer reload are the only menu shortcuts.
- React setup, three-second countdown, manual practice, scripted playback, HUD, comparisons, ranked findings and JSON export. The saved session includes the expectation, findings, input log and stand-in labels.
- WebAssembly adapter, deterministic demonstration engine, profile loader and sample, physical key and wheel handling, stance paging, macro interpreter, original SVG glyphs and a Three.js yard with per-file fallbacks. Badges identify missing inputs.
- All six window.__trainer hooks. After ready resolves, fastForward starts combat immediately if counting down and advances by fight seconds. The smoke script uses ?duration=20 and checks both modes.

## How it was checked

Commands ran in trainer/app.

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | 56 passed in four files, none skipped, 258 ms on the final run |
| `pnpm build` | Passed, including TypeScript and production Vite output |
| `node --check electron/main.cjs` | Passed |
| `node --check scripts/smoke.mjs` | Passed |
| `vp fmt src scripts electron index.html vite.config.ts tsconfig.json --check` | Passed for 24 files |
| `node scripts/smoke.mjs` | Blocked during installed Chrome launch. Chrome exited on SIGABRT before creating a page. The outside-sandbox retry was rejected with “approval request failed”. No screenshots or smoke JSON were created. |

Vitest covered the six requested macros in each stance in and out of combat, shield and target fallbacks, ordered skips, physical input, paging and results arithmetic. It exercised the app controller with the sibling WebAssembly package and imported profile in 20-second manual and autopilot sessions, rendered setup and results to static markup, and ran 180 seconds of autopilot with a 500-fight expectation. It verified manifest paths, glTF headers, clip names, hand nodes and equipment names against the four sibling GLBs. These integration checks depend on sibling outputs and can skip when absent. No sibling files were copied into public.

## Gaps

- Automatic white swings already run. The current engine exposes no start, stop or casting-interrupt command. An unmatched /startattack is redundant. Unmatched /stopattack and /stopcasting are logged and recorded as not modeled. Equipment swaps, sequences and targeting directives are logged as skipped. Mouseover clauses fail.
- Profile gear has no general equipment-type field. The current named mace and axe are recognized. Shield and two-hand detection for other gear uses name or note clues. Unknown equipment predicates fail. The visual default is a main-hand mace and off-hand axe.
- The sample lacks actual gear, the Defensive page, confirmed Reckless Swings placement and some macro bodies. It uses engine gear defaults, leaves missing slots empty and reports unknown actions. The stand-in engine uses synthetic damage, a limited action set and no GCD input queue. Its numbers are illustrative.
- Movement, range and facing have no combat effect. Right drag changes the visible heading.

## Assumptions

Standard Fury talents and the Bloodthirst override come from the brief. Imported trainer overrides take precedence. Practice defaults to 180 seconds with zero variation, key down without repeats, 400 ms queue unless supplied, and zero added latency. Health follows fight time. Null positions use the six-bar layout. Explicit positions use CSS pixels with positive Y upward. The expectation uses the session configuration and seed with 500 real iterations or 32 demonstration iterations.

## Contract changes

None. The export adds app metadata alongside the original session fields. The app reads optional engine warnings when present.

## Needs

No new dependencies. The coordinator owns copying the engine, profile and art into public. After integration, run `pnpm build` and `node scripts/smoke.mjs` where Chrome can launch.

## Not done

Browser screenshots and JSON artifacts remain outstanding. WebGL appearance, camera and animation playback, live HUD behavior, browser download and Electron shortcut capture were not verified in a running window.
