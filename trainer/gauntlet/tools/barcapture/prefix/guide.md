# Preserve the valid start of a practice clip

**The authorized silent take completed.** The one-use destination is occupied. No further recording or live checks are authorized. The commands below document the completed procedure.

## Why this version exists

The previous take stopped around 21 seconds. Its one generic geometry error covered multiple conditions. A non-complete notification, missing attachment, change in scale, position, size, orientation or presenter metadata could have triggered it. The earlier recorder already skipped idle notifications, so ordinary idle alone cannot explain that message. It reported no failing value. There is no evidence for attributing the failure to one particular condition.

The new version keeps the original game signature, single PID and window, permission, size, scale, position and overlay checks. It requires 3456 × 2234 native pixels and copies only columns 960 through 2495 into each new 1536 × 2234 encoder buffer. It has no audio, microphone, picker, permission request, keyboard input or display fallback. Hide any chat bubbles, names or private overlays that might appear in the center.

One initial start marker and valid idle notifications never reach the image reader or writer. Any geometry supplied with those notifications must pass. Every actual image must pass the full checks. The first rejection closes the input permanently, requests stream shutdown, and finalizes all already accepted frames independently of the shutdown response. Even a single valid frame can be saved. A timing gap over 500 ms also stops the take. A gap can follow a long idle interval, so inspect the idle count as well as the reason.

Control-C, termination, terminal hangup, or an explicit user-stop or denial from macOS discards this take. Other interruptions retain the valid portion. The writer requests one-second QuickTime fragments. Disk or encoder failure, forced termination or a timeout while finalizing can leave only a partial file. Treat only `saved=1` as confirmed.

## Procedure for reference only

Work from `trainer/`. Compiling with `sh gauntlet/tools/barcapture/prefix/build.sh record` does not start the executable.

The preflight command `gauntlet/rounds/r5/barcapture/prefix/record --check` checks the existing permission and signed game's single visible window without starting a stream. A successful check prints `{"reason":0,"saved":0}`. The required window size is 1728 × 1117 points at scale 2 with a fixed position.

Once the player confirmed authorization and readiness, the one-use command was `gauntlet/rounds/r5/barcapture/prefix/record --new-owner-authorization`. The first successfully appended frame emits and flushes this line exactly once.

```json
{"first":1,"frames":1,"width":1536,"height":2234,"audio":0}
```

That line is the signal to begin play. A preflight result or a start notification is insufficient. The limit is 30 seconds. The private, exclusively created destination is `gauntlet/rounds/r5/barcapture/prefix/owner-prefix-01/practice.mov`. Existing output is never overwritten. A failure does not authorize another attempt.

## Numeric results

Exit 0 means preflight success or the duration limit with at least 29 seconds of valid video. Exit 3 means a valid shorter or interrupted clip was saved. Exit 2 means explicit cancellation. Exit 1 means no file was confirmed. The final line reports `reason`, last sample `status`, numeric stream error `system`, accepted `frames`, skipped `idle` notifications, milliseconds from first to last accepted frame `ms`, numeric writer state `writer` and `saved`. Initial refusal prints just the reason and saved flag.

For reason 23 the status identifies the rejected notification. Status −1 means absent or unknown, 0 complete, 1 idle, 2 blank, 3 suspended, 4 started, 5 stopped. On a delegate error the status belongs to the last examined sample.

| Reason | Meaning |
| --- | --- |
| 0–2 | 0 checked, 1 time limit, 2 cancelled |
| 10–16 | 10 argument, 11 background initialization, 12 existing grant, 13 identity, 14 unique window, 15 filter, 16 output unavailable |
| 17–22 | 17 connection, 18 source inactive, 19 video effect, 20 source mismatch, 21 invalid sample, 22 attachments |
| 23–27 | 23 status, 24 pixel scale, 25 content scale, 26 orientation, 27 presenter |
| 28–34 | 28 screen rectangle missing, 29 window origin, 30 window size, 31 content rectangle missing, 32 content origin, 33 content size, 34 other geometry |
| 35–39 | 35 missing clock, 36 non-increasing time, 37 time gap, 38 buffer size, 39 buffer format |
| 40–45 | 40 writer, 41 encoder busy, 42 buffer allocation, 43 crop, 44 append, 45 initial selection timeout |
