import { expect, it } from "vitest";
import {
  compare,
  cooldowns,
  preparation,
  mergeTrials,
  contact,
  practiceOrder,
  recorded,
  sameSetup,
  coaching,
  denialSummary,
  denialReason,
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
import { estimate, observed, practiceList, reviewOnly } from "./coaching";
import type {
  TallySummary,
  SessionTimeline,
  TrainerConfig,
  Finding,
} from "../../../contracts/engine";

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
  expect(denialReason("gcd")).toContain("global cooldown");
  const trace: SessionTimeline = { samples: [], executeAt: 24, dodges: [], lanes: [
    { command: "use_3", name: "Great Rage Potion", casts: [], ready: [], advised: [] },
    { command: "use_1", name: "Diamond Flask", casts: [0.35], ready: [], advised: [] },
  ] };
  expect(denialReason("cooldown", trace, "use_3", 6)).toContain("Diamond Flask locked out the potion until 60.35 s");
  expect(denialReason("cooldown", trace, "use_3", 60.35)).not.toContain("Flask");
  expect(keyLabel("-")).toBe("Minus (−)");
  expect(keyLabel("0")).toBe("Zero (0)");
  expect(pressLabel({ t: 2.31, name: "Bloodthirst", outcome: "denied", reason: "cooldown" })).toBe(
    "2.3 s Bloodthirst denied (ability still on cooldown)",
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

it("clips contact to the fight and never double-charges overlapping facing and range time", () => {
  const trace = {
    outOfRange: [
      { start: 7, end: 8 },
      { start: -3, end: 2 },
      { start: 1, end: 4 },
    ],
    wrongFacing: [
      { start: 3, end: 5 },
      { start: 9, end: 15 },
    ],
    inFront: [{ start: 0, end: 5 }],
    blockedSwings: [
      { start: 7.5, end: 8 },
      { start: 3, end: 4 },
    ],
  } as SessionTimeline;
  expect(contact(trace, 10)).toEqual({
    seconds: 3,
    lost: 7,
    range: 5,
    facing: 3,
    inFront: 5,
    blocked: 1.5,
  });
  expect(contact({ ...trace, wrongFacing: undefined }, 10)).toBeUndefined();
  expect(contact(undefined, 10)).toBeUndefined();
});

it("ties the initial approach to the pull and distinguishes a queued preparatory cast from its release", () => {
  const trace = {
    outOfRange: [
      { start: 0, end: 0.48 },
      { start: 2, end: 7 },
    ],
    wrongFacing: [],
    lanes: [
      { command: "intercept", name: "Intercept", casts: [0], ready: [], advised: [] },
      { command: "reckless_swings", name: "Reckless Swings", casts: [], ready: [], advised: [] },
    ],
    prepPresses: [
      { command: "bloodrage", outcome: "cast", t: 0 },
      { command: "reckless_swings", outcome: "queued", t: 1.3 },
    ],
    prepCasts: [
      { command: "bloodrage", queued: false, t: 0 },
      { command: "reckless_swings", queued: true, t: 1.5 },
    ],
    executeAt: 8,
    samples: [],
    dodges: [],
  } as SessionTimeline;
  expect(contact(trace, 10)?.approach).toEqual({ name: "Intercept", seconds: 0.48 });
  expect(contact(trace, 10)?.range).toBeCloseTo(5.48, 8);
  expect(preparation(trace)).toEqual([
    "0 s bloodrage cast",
    "1.3 s Reckless Swings queued",
    "1.5 s Reckless Swings cast from queue",
  ]);
  expect(preparation({ ...trace, prepCasts: [] })).toEqual([
    "0 s bloodrage cast",
    "1.3 s Reckless Swings queued",
  ]);
  const tally = { utility: [{ name: "Reckless Swings", count: 1 }], uses: [] };
  expect(cooldowns(tally, tally).find((r) => r.name === "Reckless Swings")).toEqual({
    name: "Reckless Swings",
    own: 1,
    mean: 1,
  });
});

it("checks the full stored configuration independent of property order", () => {
  const config = {
    rotation: { prepull: true, reaction: 0.1 },
    encounter: { events: [{ id: "pull" }] },
  } as unknown as TrainerConfig;
  const other = {
    encounter: config.encounter,
    rotation: { reaction: 0.1, prepull: true },
  } as unknown as TrainerConfig;
  expect(sameSetup(config, other)).toBe(true);
  expect(sameSetup(config, { ...other, rotation: { ...other.rotation, reaction: 0.2 } })).toBe(
    false,
  );
  expect(sameSetup(config, { ...other, encounter: { ...other.encounter, events: [] } })).toBe(
    false,
  );
});

function row(id: string, evidence: Finding["evidence"]): Finding {
  return { id, title: id, detail: "", severity: "info", dpsGap: null, evidence };
}

it("pools independent script samples and trial error across unequal worker sizes", () => {
  const paired = (samples: number) => row("paired", { samples, reproducedDps: 900 });
  const trial = "script with and without Execute";
  const a = row("cast.execute", {
    trial,
    samples: 2,
    changed: 1,
    effect: 2,
    extraCasts: 2,
    standardError: 1,
  });
  const b = row("cast.execute", {
    trial,
    samples: 3,
    changed: 2,
    effect: 6,
    extraCasts: 3,
    standardError: Math.sqrt(4 / 3),
  });
  const movement = row("movement.range", {
    priority: 120,
    command: "move",
    cost: "5 s out of range",
  });
  const [first, second, summary] = mergeTrials([
    [a, movement, paired(2)],
    [movement, b, paired(3)],
  ]);
  expect(first).toEqual(movement);
  expect(second.evidence).toMatchObject({ samples: 5, changed: 3, effect: 4.4, extraCasts: 2.6 });
  expect(second.evidence.standardError).toBeCloseTo(1.20830459736, 8);
  expect(second.dpsGap).toBe(4.4);
  expect(summary.evidence).toEqual({ samples: 5, reproducedDps: 900 });
  expect(() => mergeTrials([[a, paired(2)], [paired(3)]])).toThrow();
  expect(() =>
    mergeTrials([
      [a, paired(2)],
      [b, paired(2)],
    ]),
  ).toThrow();
  expect(() => mergeTrials([[a]])).toThrow();
  const defects: Finding["evidence"][] = [{ changed: 3 }, { changed: -1 }, { extraCasts: NaN }];
  for (const broken of defects) {
    const invalid = { ...a, evidence: { ...a.evidence, ...broken } };
    expect(() => mergeTrials([[invalid, paired(2)]])).toThrow();
  }
});

it("preserves one recorded change across pooled scripts and ranks by its actual impact", () => {
  const measured = (effect: number): Finding => ({
    ...row("cast.death_wish", {
      method: "recorded",
      testedAt: 5.6,
      trial: "Insert Death Wish",
      reproducedDps: 597,
      testedDps: 597 + effect,
      effect,
    }),
    dpsGap: effect > 0 ? effect : null,
  });
  const sample = (samples: number, exact = measured(108.5)) => [
    row("movement.range", { priority: 160 }),
    { ...row("cast.sunder_armor", { priority: 140 }), dpsGap: 160 },
    exact,
    row("paired", { method: "adaptive", samples }),
  ];
  const settled = mergeTrials([sample(26), sample(52)]);
  expect(settled[0]).toEqual(measured(108.5));
  expect(settled[0].evidence).not.toHaveProperty("standardError");
  expect(settled[0].evidence).not.toHaveProperty("samples");
  expect(recorded(settled[0])?.testedAt).toBe(5.6);
  expect(observed(settled)[0].dpsGap).toBe(108.5);
  expect(observed(settled, 800)[0].dpsGap).toBeNull();
  expect(reviewOnly(settled[0])).toBe(false);
  expect(reviewOnly(measured(-22.4))).toBe(true);
  expect(reviewOnly(measured(0))).toBe(true);
  expect(reviewOnly(row("cast.test", { pending: 1, priority: 160 }))).toBe(true);
  expect(
    reviewOnly(
      row("cast.test", {
        priority: 160,
        trial: "skip",
        effect: 4.1,
        standardError: 2.3,
        changed: 26,
        samples: 52,
      }),
    ),
  ).toBe(true);
  const corrupt = measured(108.5);
  corrupt.evidence.testedDps = 900;
  expect(recorded(corrupt)).toBeUndefined();
  expect(observed([corrupt])[0].dpsGap).toBeNull();
  expect(() => mergeTrials([sample(26), sample(52, measured(-22.4))])).toThrow();
});

it("keeps no-change, uncertain, negative and fixed-key trials out of positive gains", () => {
  const trial = (effect: number, standardError: number, changed = 10) =>
    mergeTrials([
      [
        row("cast.execute", { trial: "execute", effect, standardError, samples: 10, changed }),
        row("paired", { samples: 10 }),
      ],
    ]).find((f) => f.id === "cast.execute")!;
  for (const item of [trial(0, 0, 0), trial(1, 0, 10), trial(2, 1, 0)]) {
    expect(item.dpsGap).toBeNull();
    expect(estimate(item)).toBeUndefined();
  }
  for (const item of [trial(-5, 1), trial(2, 1)]) {
    expect(item.dpsGap).toBeNull();
    expect(estimate(item)?.clear).toBe(false);
    expect(reviewOnly(item)).toBe(true);
  }
  expect(estimate(trial(5, 1))?.clear).toBe(true);
  expect(reviewOnly(trial(5, 1))).toBe(true);
  expect(
    estimate(row("test", { trial: "skip", effect: 5, standardError: 1, samples: 30 })),
  ).toBeUndefined();
  expect(
    reviewOnly(
      row("opener", {
        trial: "walk",
        effect: -5,
        standardError: 1,
        samples: 30,
        changed: 30,
        priority: 150,
      }),
    ),
  ).toBe(true);
  expect(reviewOnly(row("movement.range", { priority: 160, unpriced: "No path tested" }))).toBe(
    false,
  );
  expect(reviewOnly(row("movement.range", { priority: 60, denied: 1, blockedSeconds: 0 }))).toBe(
    true,
  );
  const old = observed([row("paired", { roll: 134, mean: 543 }), trial(40, 2)]);
  expect(old).toHaveLength(1);
  expect(old[0].evidence).not.toHaveProperty("effect");
  expect(old[0].dpsGap).toBeNull();
});

it("preserves historical passive inputs without counting them as failed actions", () => {
  const command = "rapid_regeneration";
  const old = row("denied." + command, { command, count: 2 });
  const prior = row("cast." + command, { ability: "Rapid Regeneration" });
  const denied = row("denied.execute", { command: "execute", count: 1 });
  const presses = [1.25, 2.55].map((t) => ({
    command,
    t,
    reason: "not_modeled" as const,
    outcome: "denied" as const,
    clientOnly: true,
  }));
  const report = { presses, deniedByReason: { not_modeled: 3, rage: 1 } };
  expect(coaching([old, prior, denied], new Map())).toEqual([denied]);
  expect(denialSummary(report)).toEqual({
    byReason: { not_modeled: 1, rage: 1 },
    passive: ["Rapid Regeneration at 1.25 s", "Rapid Regeneration at 2.55 s"],
  });
  expect(denialSummary({ ...report, deniedByReason: { not_modeled: 2 } }).byReason).toEqual({});
  expect(report.deniedByReason.not_modeled).toBe(3);
});

it("chooses the stance return over the blocked attack and avoids invented movement keys", () => {
  const keys = new Map([
    ["Whirlwind", "4"],
    ["Berserker Stance", "⌘3"],
    ["face", "Right drag"],
  ]);
  const [stance, move, face] = coaching(
    [
      row("stance.return", { ability: "Whirlwind", keyAbility: "Berserker Stance", priority: 100 }),
      row("movement.range", { command: "move", priority: 200 }),
      row("movement.facing", { command: "face", priority: 80 }),
    ],
    keys,
  );
  expect(stance.evidence.key).toBe("⌘3");
  const [opener] = coaching(
    [row("opener", { ability: "Whirlwind", order: "Whirlwind → Bloodrage" })],
    keys,
  );
  expect(opener.evidence.key).toBe("Unbound");
  expect(opener.evidence.missingBinds).toBe("Bloodrage");
  expect(move.evidence).not.toHaveProperty("key");
  expect(face.evidence.key).toBe("Right drag");
  expect([stance, move, face].sort(practiceOrder)).toEqual([move, stance, face]);
  const short = row("movement.range", { priority: 160, blockedSeconds: 1 });
  const long = row("movement.facing", { priority: 160, blockedSeconds: 8 });
  expect([short, long].sort(practiceOrder)).toEqual([long, short]);
});

it("keeps a shared cooldown, its aliases and strategy gains out of personal drills", () => {
  const span = {
    ready: "Overpower",
    rage: 48,
    start: 27 + 59 / 60,
    end: 28.05,
    firstReady: null,
    readyRage: null,
    pressedInstead: [],
    idleSeconds: 4 / 60,
    readySeconds: 0,
    capLoss: 0,
    swapLoss: 0,
  };
  const paired = {
    method: "adaptive",
    ability: "Overpower",
    trial: "Skip Overpower for the whole fight",
    effect: 45.3,
    standardError: 0.4,
    changed: 90,
    samples: 100,
  };
  const disputed: Finding = {
    ...row("overpower", {
      ...paired,
      reviewOnly: 1,
      prerequisite: "Battle Stance",
      alternative: "Execute",
      unpriced: "One global cooldown",
    }),
    dpsGap: 45.3,
    spans: [span],
  };
  const [clean] = observed([disputed]);
  expect(clean.dpsGap).toBeNull();
  expect(clean.evidence.unpriced).toBe("One global cooldown");
  expect(estimate(clean)).toBeUndefined();
  const pause = { ...row("no_input.1", { firstMove: "Overpower" }), spans: [span] };
  const strategy = { ...row("overpower", paired), spans: [span] };
  const unavailable = practiceList([clean, pause], false);
  expect(unavailable.review).toHaveLength(2);
  expect(unavailable.eligible).toEqual([]);
  expect(practiceList([strategy], false).ranked).toEqual([]);
  const tested = {
    ...row("no_input.2", {
      method: "recorded",
      firstMove: "Overpower",
      testedAt: 10.3,
      trial: "Add one Overpower",
      effect: 5,
    }),
    spans: [{ ...span, start: 10, end: 12, firstReady: 10, readySeconds: 2, idleSeconds: 2 }],
    dpsGap: 5,
  };
  const independent = practiceList([strategy, tested], false);
  expect(independent.ranked).toEqual([tested]);
  expect(independent.eligible.map((m) => m.finding.id)).toEqual(["no_input.2"]);
  const execute = {
    ...row("cast.execute", { ...paired, ability: "Execute", trial: "Skip Execute", yourCasts: 0 }),
    spans: [
      {
        ...span,
        ready: "Execute",
        start: 24,
        end: 27,
        firstReady: 24,
        readySeconds: 3,
        idleSeconds: 3,
      },
      { ...span, ready: "Execute", firstReady: span.start, readySeconds: span.idleSeconds },
    ],
  };
  expect(practiceList([execute], false).eligible.map((m) => m.span)).toEqual([execute.spans[0]]);
  expect(practiceList([execute], true).eligible).toHaveLength(0);
  const negativeScript = { ...execute, evidence: { ...execute.evidence, effect: -45.3 } };
  expect(practiceList([negativeScript], false).ranked).toEqual([]);
  const pairedChange = (id: string, effect: number, mean: number): Finding => ({
    ...tested, id, dpsGap: effect > 0 ? effect : null,
    evidence: {
      ...tested.evidence, effect, repeatMean: mean, repeatSE: 3, repeatSamples: 100,
      repeatApplied: 100, repeatWins: 60, repeatLosses: 40, repeatTrial: "One press",
    },
  });
  const larger = pairedChange("no_input.3", -110, 51);
  const smaller = pairedChange("no_input.4", 209, 20);
  const uncertain = pairedChange("no_input.5", 107, 2);
  const ranked = practiceList([uncertain, smaller, strategy, larger], false);
  expect(ranked.ranked).toEqual([larger, smaller]);
  expect(ranked.review).toContain(uncertain);
  expect(ranked.eligible[0].finding).toBe(larger);

  const gap = pairedChange("no_input.gaps", 10, 485);
  Object.assign(gap.evidence, { habit: "gap", seconds: 60, related: 1, ability: "Sunder Armor" });
  const attack = pairedChange("cast.execute", 500, 145);
  Object.assign(attack.evidence, { habit: "missing", yourCasts: 0, main: 1, expectedCasts: 6 });
  const later = pairedChange("cast.bloodthirst", 10, -8.5);
  Object.assign(later.evidence, { habit: "late", lateCasts: 2, main: 1 });
  const zero = pairedChange("movement.range", 110, 0);
  Object.assign(zero.evidence, { priority: 160, denied: 8 });
  const uncertainGap = pairedChange("no_input.1", 500, 4);
  Object.assign(uncertainGap.evidence, { habit: "gap", seconds: 15, ability: "Execute" });
  const fallback = (ability: string, expectedCasts: number) => ({
    ...execute, id: "cast." + ability.toLowerCase(), evidence: { habit: "missing", main: 1, ability, expectedCasts, yourCasts: 0 },
  });
  const wind = fallback("Whirlwind", 5.2), thirst = fallback("Bloodthirst", 5.95);
  const result = practiceList([later, wind, attack, zero, gap, uncertainGap, thirst], false);
  expect(result.ranked).toEqual([attack, thirst, wind, gap]);
  const walk = { ...zero, evidence: { ...zero.evidence, seconds: 17.9 } };
  expect(practiceList([attack, gap, walk], false).ranked[0]).toBe(walk);
  expect(result.review).toEqual(expect.arrayContaining([later, zero, uncertainGap]));
  expect(practiceList([later, zero, uncertainGap], false).eligible).toHaveLength(0);
});
