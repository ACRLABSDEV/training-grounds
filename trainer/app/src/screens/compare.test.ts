import { expect, it } from "vitest";
import {
  compare,
  trialCount,
  signed,
  percent,
  clock,
  clockTicks,
  rangeLabel,
  swapWindows,
  keyLabel,
  pressLabel,
} from "./compare";
import type { TallySummary } from "../../../contracts/engine";

it("joins sources by id and divides each side by its own duration, keeping absent and fractional rows", () => {
  const actual = {
    seconds: 10,
    sources: [
      { source: "mh", label: "Main", damage: 125, count: 4 },
      { source: "op", label: "Overpower", damage: 80, count: 1 },
    ],
  } as TallySummary;
  const expected = {
    seconds: 20,
    sources: [
      { source: "bt", label: "Bloodthirst", damage: 240, count: 2.5 },
      { source: "mh", label: "Main", damage: 300, count: 8 },
    ],
  } as TallySummary;
  expect(compare(actual, expected)).toEqual([
    {
      key: "mh",
      label: "Main",
      own: { damage: 125, count: 4, dps: 12.5 },
      mean: { damage: 300, count: 8, dps: 15 },
      delta: -2.5,
    },
    {
      key: "bt",
      label: "Bloodthirst",
      own: { damage: 0, count: 0, dps: 0 },
      mean: { damage: 240, count: 2.5, dps: 12 },
      delta: -12,
    },
    {
      key: "op",
      label: "Overpower",
      own: { damage: 80, count: 1, dps: 8 },
      mean: { damage: 0, count: 0, dps: 0 },
      delta: 8,
    },
  ]);
  expect(compare({ ...actual, seconds: 0 }, expected)[0].own.dps).toBe(0);
  expect(signed(2.58)).toBe("+2.6");
  expect(percent(0.275)).toBe("27.5%");
  expect(percent(null)).toBe("—");
  expect(clock(180)).toBe("3:00");
});

it("keeps both hands' damage, counts Whirlwind once and uses Rend casts instead of ticks", () => {
  const t = {
    seconds: 20,
    sources: [
      { source: "whirlwind_oh", label: "Off hand", damage: 250, count: 2 },
      { source: "whirlwind_mh", label: "Main hand", damage: 430, count: 2 },
      { source: "rend", label: "Rend", damage: 70, count: 7 },
    ],
    utility: [{ name: "Rend", count: 1 }],
  } as TallySummary;
  const rows = compare(t, { ...t, sources: [] });
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ label: "Whirlwind", own: { damage: 680, count: 2 } });
  expect(rows[1].own.count).toBe(1);
  expect(rows.reduce((sum, row) => sum + row.delta, 0)).toBe(37.5);
});

it("keeps the actual end on the clock, even for fractional times", () => {
  expect(clockTicks(60)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
  expect(clockTicks(105.09).at(-1)).toBe(105.09);
  expect(rangeLabel({ start: 21.473, end: 31.477 })).toBe("21.5–31.5 s");
  expect(rangeLabel({ start: 1, end: 1.02 })).toBe("1–1.02 s");
  expect(keyLabel("-")).toBe("Minus (−)");
  expect(keyLabel("0")).toBe("Zero (0)");
  expect(pressLabel({ t: 2.31, name: "Bloodthirst", outcome: "denied", reason: "cooldown" })).toBe(
    "2.3 s Bloodthirst denied (cooldown)",
  );
});

it("marks only the part of an advised opening that still requires a stance swap", () => {
  const ready = [
    { start: 1, end: 3 },
    { start: 4, end: 5 },
    { start: 9, end: 12 },
  ];
  expect(
    swapWindows({
      ready,
      advised: [
        { start: 2, end: 6 },
        { start: 7, end: 10 },
      ],
    }),
  ).toEqual([
    { start: 3, end: 4 },
    { start: 5, end: 6 },
    { start: 7, end: 9 },
  ]);
});

it("reserves a full sample for short lapses and budgets for filling prolonged downtime", () => {
  expect(trialCount(90, 2, 11)).toBe(8192);
  expect(trialCount(180, 3)).toBe(4096);
  expect(trialCount(186, 9, 148)).toBeLessThan(1000);
  expect(trialCount(600, 15, 500)).toBeGreaterThanOrEqual(512);
});
