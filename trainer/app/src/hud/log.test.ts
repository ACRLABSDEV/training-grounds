import { expect, it } from "vitest";
import { refusalWindow } from "../scene/feedbackRepeat";
import { recentLog } from "./log";

const denied = { command: "whirlwind", reason: "cooldown" };

it("keeps each success visible while folding a continuous burst with the latest time and detail", () => {
  const log = recentLog();
  log.append("0.0  Whirlwind · cast", 0, 4);
  const first = log.append("0.5  Whirlwind · 9.5 s", 0.5, 4, denied);
  let rows = first;
  for (let i = 1; i < 30; i++) {
    const at = 0.5 + i * 0.196;
    rows = log.append(at.toFixed(1) + "  Whirlwind · " + (10 - at).toFixed(1) + " s", at, 4, denied);
  }
  expect(first).toEqual(["0.0  Whirlwind · cast", "0.5  Whirlwind · 9.5 s"]);
  expect(rows).toEqual(["0.0  Whirlwind · cast", "30× 6.2  Whirlwind · 3.8 s"]);
});

it("starts fresh for a new command, reason, intervening success or full quiet interval", () => {
  const log = recentLog();
  log.append("first", 0, 4, denied);
  log.append("other", 0.1, 4, { ...denied, command: "bloodthirst" });
  log.append("next", 0.2, 4, denied);
  expect(log.append("changed", 0.3, 4, { ...denied, reason: "rage" }))
    .toEqual(["other", "2× next", "changed"]);
  expect(log.append("before", 1, 4, denied)).toEqual(["other", "2× next", "changed", "before"]);
  log.append("cast", 1, 4);
  log.append("after", 1, 4, denied);
  expect(log.append("quiet", 1 + refusalWindow, 4, denied))
    .toEqual(["before", "cast", "after", "quiet"]);
});

it("honors the two phase limits and never merges across a phase, clock rewind or reset", () => {
  const log = recentLog();
  for (let i = 0; i < 4; i++) log.append(String(i), i, 5);
  expect(log.append("prep", 4, 5, denied)).toEqual(["0", "1", "2", "3", "prep"]);
  expect(log.append("pull", 4.1, 4, denied)).toEqual(["2", "3", "prep", "pull"]);
  expect(log.append("rewind", 4, 4, denied)).toEqual(["3", "prep", "pull", "rewind"]);
  log.reset();
  expect(log.append("again", 4, 4, denied)).toEqual(["again"]);
});

it("keeps the last action and latest three refusals when the limiting reason changes for both keys", () => {
  const log = recentLog();
  const other = { command: "bloodthirst", reason: "gcd" };
  log.append("Death Wish · cast", 2, 4);
  log.append("Whirlwind · wait", 3.4, 4, { ...denied, reason: "gcd" });
  log.append("Bloodthirst · wait", 3.4, 4, other);
  log.append("Whirlwind · rage", 3.6, 4, { ...denied, reason: "rage" });
  expect(log.append("Bloodthirst · rage", 3.6, 4, { ...other, reason: "rage" })).toEqual([
    "Death Wish · cast", "Bloodthirst · wait", "Whirlwind · rage", "Bloodthirst · rage",
  ]);
  expect(log.append("Whirlwind · cast", 6, 4)).toEqual([
    "Bloodthirst · wait", "Whirlwind · rage", "Bloodthirst · rage", "Whirlwind · cast",
  ]);
});
