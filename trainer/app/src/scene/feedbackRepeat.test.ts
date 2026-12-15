import { expect, it } from "vitest";
import type { DenyReason, PressResult } from "../../../contracts/engine";
import { repeatTracker } from "./feedbackRepeat";

const cast = (command: string): PressResult => ({ command, outcome: "cast", t: 0 });
const denied = (command: string, reason: DenyReason): PressResult => ({
  command,
  reason,
  outcome: "denied",
  t: 0,
});

it("counts a consecutive same-command cooldown retry from the cast, never from another retry", () => {
  const tracker = repeatTracker();
  expect(tracker.observe(cast("bloodthirst"), 28.45)).toBe(false);
  expect(tracker.observe(denied("bloodthirst", "gcd"), 28.5)).toBe(true);
  expect(tracker.observe(denied("bloodthirst", "cooldown"), 28.85)).toBe(true);
  expect(tracker.observe(denied("bloodthirst", "gcd"), 28.851)).toBe(false);
  expect(tracker.observe(cast("bloodthirst"), 31)).toBe(false);
  tracker.reset();
  expect(tracker.observe(denied("bloodthirst", "gcd"), 31.1)).toBe(false);
});

it.each(["rage", "wrong_facing", "out_of_range", "stance", "swing_queued"] as const)(
  "leaves %s actionable and ends the repeat window",
  (reason) => {
    const tracker = repeatTracker();
    tracker.observe(cast("bloodthirst"), 0);
    expect(tracker.observe(denied("bloodthirst", reason), 0.1)).toBe(false);
    expect(tracker.observe(denied("bloodthirst", "gcd"), 0.2)).toBe(false);
  },
);

it.each([
  "battle_stance", "berserker_stance", "defensive_stance", "equip_frostbite",
  "heroic_strike", "cleave", "stop_attack", "start_attack", "stop_casting", "walk",
])("never reinterprets a %s control, cancellation or swap as a retry", (command) => {
  const tracker = repeatTracker();
  tracker.observe(cast("bloodthirst"), 0);
  expect(tracker.observe(cast(command), 0.01)).toBe(false);
  expect(tracker.observe(denied(command, "cooldown"), 0.05)).toBe(false);
  expect(tracker.observe(denied("bloodthirst", "gcd"), 0.11)).toBe(false);
});

it("does not infer success from a queue, a simultaneous command, or an intervening action", () => {
  const tracker = repeatTracker();
  tracker.observe({ ...cast("whirlwind"), outcome: "queued" }, 4.1);
  expect(tracker.observe(denied("whirlwind", "gcd"), 4.2)).toBe(false);
  tracker.observe(cast("whirlwind"), 4.3);
  expect(tracker.observe(denied("whirlwind", "gcd"), 4.3)).toBe(false);
  tracker.observe(cast("whirlwind"), 10);
  expect(tracker.observe(denied("bloodthirst", "gcd"), 10.1)).toBe(false);
  expect(tracker.observe(denied("whirlwind", "gcd"), 10.2)).toBe(false);
});

it.each(["heroic_strike", "cleave"])("distinguishes a queued %s impact from a new wheel press", (id) => {
  const tracker = repeatTracker();
  tracker.observe({ ...cast(id), outcome: "queued" }, 1);
  tracker.observe(cast("whirlwind"), 1.2);
  tracker.release(cast(id), 1.23);
  expect(tracker.observe(denied("whirlwind", "gcd"), 1.258)).toBe(true);
  tracker.observe({ ...cast(id), outcome: "queued" }, 1.3);
  expect(tracker.observe(denied("whirlwind", "gcd"), 1.408)).toBe(false);
});
