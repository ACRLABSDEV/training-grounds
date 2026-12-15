import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { CombatHistoryEntry, Finding, PressResult } from "../../../contracts/engine";
import { engine, imported } from "../input/combatFixture";
import { ActionHistory } from "./ResultsHistory";
import { buildHistory, deniedRoutes, inScope, routeLabel } from "./compareHistory";
import { mergeTrials, repeatCheck } from "./compare";
import { practiceList } from "./coaching";
import { Practice } from "./ResultsPractice";

function fixture(history: CombatHistoryEntry[], presses: PressResult[], damage: number) {
  const cfg = engine.defaultConfig(imported.character.race);
  cfg.encounter.duration = 30;
  cfg.encounter.variation = 0;
  const session = engine.createSession(cfg, 7, "manual");
  session.start();
  session.advance(30);
  const report = session.finish();
  session.dispose();
  return {
    ...report,
    presses,
    tally: { ...report.tally, damage },
    timeline: {
      ...report.timeline!,
      history,
      prepPresses: [],
      deniedAtRelease: [] as PressResult[],
    },
    expectation: engine.expectation(cfg, 4, 7),
    findings: [],
    standIns: [],
    inputLog: [],
  };
}

it("keeps a client-only denial in the yard with its recorded key and no invented combat costs", () => {
  const report = fixture([], [], 0);
  const denied: PressResult = {
    command: "Empty slot 45", t: 1, outcome: "denied", reason: "not_modeled", clientOnly: true,
    route: { key: "SHIFT-META-9", source: "key", slot: 45, stance: "berserker", sequence: 1, step: 1 },
  };
  const accepted: PressResult = {
    t: 1, command: "bloodrage", outcome: "cast", historyId: 5,
    route: { key: "X", source: "key", slot: 151, stance: "berserker", sequence: 2, step: 1 },
  };
  const review = {
    ...report, timeline: { ...report.timeline, prepPresses: [denied, accepted], pullAt: 3.6,
      history: [{ id: 5, kind: "press", command: "bloodrage", t: -2.6, outcome: "cast", prep: true }] satisfies CombatHistoryEntry[],
    },
  };
  const history = buildHistory(review);
  expect(history.rows[0].first).toMatchObject({ t: -2.6, prep: true, outcome: "denied" });
  expect(history.rows[0].lines[0].label).toBe("Empty binding");
  expect(history.rows[1].first.command).toBe("bloodrage");
  expect(history.rows[0].route).toBe("Key ⇧⌘9 · Slot 45 · Berserker Stance");
  expect(deniedRoutes(review).size).toBe(0);
  const html = renderToStaticMarkup(<ActionHistory report={review} clear={() => {}} />);
  expect(html).toContain("Key ⇧⌘9");
  expect(html).not.toMatch(/slot 45/i);
});

it("separates a simultaneous swing from both Whirlwind hands and a triggered hit after a queue", () => {
  const command = "whirlwind";
  const t = 3 + 2 / 3;
  const press: PressResult = {
    t: 3.4,
    command,
    historyId: 9,
    outcome: "queued",
    route: {
      source: "key",
      key: "4",
      slot: 100,
      stance: "berserker",
      macro: "Whirlwind",
      sequence: 8,
      step: 1,
    },
  };
  const report = fixture(
    [
      { id: 9, t: 3.4, kind: "press", command, outcome: "queued" },
      { id: 30, t, kind: "cast", command, parentId: 9, rageBefore: 36.9775, rageAfter: 21.6655 },
      {
        id: 32,
        t,
        kind: "damage",
        parentId: 30,
        source: "whirlwind_mh",
        label: "Whirlwind (main hand)",
        hand: "main",
        amount: 850.7125081400851,
        outcome: "crit",
      },
      {
        id: 34,
        t,
        kind: "proc",
        parentId: 32,
        source: "windfury",
        label: "Windfury Totem",
        hand: "main",
      },
      {
        id: 36,
        t,
        kind: "damage",
        parentId: 30,
        source: "whirlwind_oh",
        label: "Whirlwind (off hand)",
        hand: "off",
        amount: 228.79464027578746,
        outcome: "hit",
      },
      {
        id: 38,
        t,
        kind: "damage",
        parentId: 34,
        source: "windfury",
        label: "Windfury Totem hit",
        hand: "main",
        amount: 366.5463034277397,
        outcome: "hit",
      },
      { id: 40, t, kind: "damage", label: "Independent swing", amount: 100, outcome: "hit" },
    ],
    [press],
    1546.0534518436123,
  );
  const history = buildHistory(report);
  expect(history.reconciled).toBe(true);
  expect(history.gaps).toBe(0);
  expect(history.rows).toHaveLength(2);
  const group = history.rows[0];
  expect(group.damage).toBeCloseTo(1446.0534518436123);
  expect(group.hits).toBe(3);
  expect(group.route).toBe("Key 4 · Slot 100 · Berserker Stance · Whirlwind");
  expect(group.lines[3].parent).toBe("Whirlwind (main hand)");
  expect(group.lines[5].parent).toContain("Windfury Totem");
  const scope = { command, label: "Whirlwind" };
  expect(inScope(group, { ...scope, at: t })).toBe(true);
  expect(inScope(group, { ...scope, at: t + 0.1 })).toBe(false);
  expect(inScope(history.rows[1], { ...scope, at: t })).toBe(false);
  const html = renderToStaticMarkup(
    <ActionHistory report={report} scope={scope} clear={() => {}} />,
  );
  expect(html).toContain("1,446.1 damage in these actions");
  expect(html).toContain("Key 4 · Berserker Stance · Whirlwind");
  expect(html).not.toContain("Slot 100");
  expect(html).toContain("37 → 21.7 rage");
  expect(html).toContain("Windfury Totem");
  expect(html).not.toContain("Independent swing");
  expect(html).not.toContain("(off hand) (off hand)");
});

it("preserves observed stance routes, zero-damage dodges, queue refusals and broken links", () => {
  const command = "berserker_stance";
  const press: PressResult = {
    command,
    t: 4,
    historyId: 4,
    outcome: "queued",
    route: {
      source: "key",
      key: "4",
      stance: "battle",
      macro: "ToWhirl",
      slot: 76,
      sequence: 10,
      step: 1,
    },
  };
  const denied: PressResult = { ...press, t: 4.4, outcome: "denied", reason: "rage" };
  const report = fixture(
    [
      { id: 4, t: 4, kind: "press", command, outcome: "queued" },
      { id: 10, t: 4.4, kind: "release", command, parentId: 4, outcome: "denied", reason: "rage" },
      { id: 6, t: 5, kind: "damage", hand: "off", outcome: "dodge", amount: 0 },
      { id: 8, t: 5, kind: "proc", label: "Unknown source", parentId: 999 },
    ],
    [press],
    0,
  );
  report.timeline.deniedAtRelease = [denied];
  const view = buildHistory(report);
  expect(view.gaps).toBe(1);
  expect(view.rows).toHaveLength(3);
  expect(view.rows[1].hits).toBe(1);
  expect(view.rows[1].damage).toBe(0);
  expect(view.rows[2].lines[0].parent).toBeUndefined();
  expect(deniedRoutes(report).get(command)?.get("Key 4 · Slot 76 · Battle Stance · ToWhirl")).toBe(
    1,
  );
  expect(inScope(view.rows[0], { command, label: "Berserker Stance", denied: true })).toBe(true);
  expect(
    routeLabel({
      ...press,
      route: {
        source: "slot",
        stance: "defensive",
        slot: 91,
        macro: "Rend",
        sequence: 20,
        step: 1,
      },
    }),
  ).toBe("Clicked · Slot 91 · Defensive Stance · Rend");
  expect(routeLabel({ ...press, route: undefined })).toBeUndefined();
});

it("pools new-seed checks by their own sample sizes without changing the measured gain", () => {
  const batch = (
    n: number,
    mean: number,
    error: number,
    wins: number,
    losses: number,
  ): Finding[] => [
    {
      id: "cast.death_wish",
      title: "Death Wish",
      detail: "",
      severity: "high",
      dpsGap: 108.5,
      evidence: {
        method: "recorded",
        effect: 108.5,
        testedAt: 5.6,
        trial: "Add Death Wish",
        repeatTrial: "Test the same timing on new seeds.",
        repeatSamples: n,
        repeatMean: mean,
        repeatSE: error,
        repeatWins: wins,
        repeatLosses: losses,
        repeatApplied: wins + losses,
      },
    },
    {
      id: "paired",
      title: "Checks",
      severity: "info",
      detail: "",
      dpsGap: null,
      evidence: { method: "recordedChecks", samples: n },
    },
  ];
  const data = [batch(2, -8, 1, 0, 2), batch(3, -12, 2, 0, 3)];
  const best = mergeTrials(data)[0];
  const check = repeatCheck(best)!;
  expect(check).toMatchObject({ n: 5, mean: -10.4, wins: 0, losses: 5, applied: 5 });
  expect(check.error).toBeCloseTo(Math.sqrt((2 + 24 + 19.2) / 20));
  expect(best.dpsGap).toBe(108.5);
  const html = renderToStaticMarkup(
    <Practice findings={[best]} loading={false} keys={new Map()} select={() => {}} />,
  );
  expect(html).not.toContain("+108.5 DPS");
  expect(practiceList([best], false).ranked).toHaveLength(0);
  expect(html).not.toMatch(/±|Lower on replay|About \+/);
  expect(html).not.toContain("5 paired replays");
  const prep = { ...best, id: "opener", evidence: { ...best.evidence, correction: "prep" } };
  expect(practiceList([prep], false).eligible).toHaveLength(0);
  const changedLaterPresses = renderToStaticMarkup(
    <Practice findings={[prep]} loading={false} keys={new Map()} select={() => {}} />,
  );
  expect(changedLaterPresses).not.toMatch(/108.5 DPS|±/);
  expect(changedLaterPresses).not.toContain("About +");
  data[0][0].evidence.repeatApplied = 0;
  expect(() => mergeTrials(data)).toThrow();
});
