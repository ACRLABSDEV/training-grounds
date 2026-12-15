# Optional local practice recording

**The separately authorized silent take completed.** The [tested recorder](prefix/guide.md) and earlier builds below are documented for reference. No further recording or live checks are authorized.

## Earlier video-only build

This build discards the clip on a geometry failure. It has no preview, upload, audio, input events, picker, permission request or display fallback. Building it starts nothing.

The tool requires macOS 26 or newer and local Apple Command Line Tools with the macOS 27 SDK. Work from `trainer/`.

1. Compile with `sh gauntlet/tools/barcapture/build.sh window-only`. With permission to check the game, run `gauntlet/rounds/r5/barcapture/window-only --check`. This checks the existing grant and the signed game process, then filters on-screen windows by its process ID. It rejects multiple game windows or incorrect geometry. It does not start capture.
2. Prepare the solo pull at 1728 × 1117 points, scale 2. Keep the layout fixed. Hide private text, chat bubbles and overlays. The crop removes the original chat location but cannot identify sensitive text moved into the center.
3. **Only with current explicit authorization for one clip**, `gauntlet/rounds/r5/barcapture/window-only --owner-authorized-once` starts a silent recording immediately. It stops within about 30 seconds. The private output is `gauntlet/rounds/r5/barcapture/owner-only-02/practice.mov`. An existing output folder blocks a second attempt. Review the result privately and keep it out of published artifacts.

The separate metadata diagnostic starts a brief window stream, reads numeric properties only, and exits after one non-idle frame. It has no pixel reader or movie writer. Run it only with authorization for that stream. The regular `--check` command uses no stream.

## Original interactive recorder

This separate tool can request audio access and requires the macOS picker. It is outside the existing-permissions-only workflow. Its original app-name check differs from the locally verified client and may refuse it. Compile with `sh gauntlet/tools/barcapture/build.sh record`.

1. Prepare a solo practice pull in the original 1728 × 1117 point window at 2×. Keep the layout fixed. Hide chat, bubbles, names and sensitive overlays. Turn off in-game voice chat. Sound played by the game itself, including any voices it plays, is part of the recording.
2. **Only when ready**, run `gauntlet/rounds/r5/barcapture/barcapture --record` in an interactive terminal. Confirm the displayed phrase, then select only the game window in the macOS picker. macOS may request audio permission. Cancel if anything is unexpected. A microphone request is never required.
3. Play the pull. Keep the window in place. Press Control-C in that terminal to discard the clip, or let the recorder finish. It prints a unique local path under `/private/tmp/Practice-…/` on success. Review the movie privately before choosing what to retain. Temporary storage can be cleared by the operating system.

Only the center 1536 × 2234 pixels enter the encoder. Both 960-pixel side strips, including the original chat area, are omitted at every row. This misses parts of the peripheral HUD. The crop cannot detect a moved chat panel or text appearing in the center.

The app identity, signature and frame metadata checks are strict. If refused, keep the existing references and record the refusal category only. Never switch to display or system-audio recording to get around a refusal. Interrupting the program forcibly can leave a partial cropped file.
