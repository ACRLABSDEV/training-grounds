import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Results } from "./Results";
import { actionKeys, coaching, mergeTrials, sameSeedChange } from "./compare";
import { observed, practiceList } from "./coaching";
import { needsReplay, practiceWindows, replayChange } from "../rehearsal/changes";
import { choosePlan } from "../rehearsal/plan";
import { createPractice, type App } from "../controller";
import { engine, imported } from "../input/combatFixture";

function pull(app: App, deathWish: boolean, hamstringAt?: number) {
  app.start("manual", 2550139190);
  let frame = 0;
  const at = (end: number, key?: string) => {
    while (frame < end) {
      const next = Math.min(end, Math.floor(frame) + 1);
      app.step((next - frame) / 60);
      frame = next;
    }
    if (key) app.pressKey(key);
  };
  const hold = (key: string, from: number, until: number) => {
    at(from, key);
    at(until);
    app.releaseKey(key);
  };
  const recordedTurn = 0.415;
  hold("Q", 224, 224 + (recordedTurn * 60) / Math.PI);
  hold("W", 394, 424);
  at(430, "`");
  at(442, "`");
  hold("S", 448, 488);
  at(501, "G");
  at(591, "X");
  at(591, "META-MOUSEWHEELUP");
  at(681, "1");
  at(717, "2");
  at(757, "-");
  at(757, "0");
  at(843, "5");
  at(939, "4");
  at(1035, "MOUSEWHEELUP");
  if (deathWish) at(1053, "-");
  at(1209, "5");
  hold("A", 1257, 1317);
  hold("D", 1317, 1377);
  at(1437, "4");
  at(1575, "5");
  at(1671, "MOUSEWHEELUP");
  if (hamstringAt != null) at(717 + hamstringAt * 60, "SHIFT-5");
  hold("SPACE", 1737, 1739);
  at(1923, "4");
  at(2019, "5");
  for (const t of [2187, 2277, 2367, 2457]) at(t, "7");
  at(2520);
  return app.report()!;
}

it("drills the measured Death Wish window and tracks two consecutive same-seed gains", () => {
  const gear = [imported.gear.trainer, imported.gear.previous?.worn].find((set) =>
    set?.some((piece) => piece.slot === "head" && piece.id === 16731),
  );
  if (!gear) throw Error("The recorded Death Wish test requires the original 16731 helmet.");
  const app = createPractice(
    engine,
    { ...imported, gear: { ...imported.gear, trainer: gear } },
    false,
    { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} },
    "?duration=30",
  );
  const first = pull(app, false);
  expect(renderToStaticMarkup(<Results app={app} />)).not.toContain("Previous attempt");
  expect(first.presses.filter((p) => p.command === "death_wish")).toMatchObject([
    { outcome: "denied", reason: "rage" },
  ]);
  expect(first.findings.find((f) => f.id === "opener")).toBeUndefined();
  const opening = first.timeline?.lanes.find((l) => l.command === "death_wish")?.ready[0];
  expect(opening?.start).toBeCloseTo(1.6678787878787875, 6);
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const outcome = coaching(observed(first.findings, first.tally.dps), keys);
  const pending = outcome.some((f) => f.evidence.pending === 1);
  const { ranked, eligible } = practiceList(outcome, pending);
  expect(ranked[0].id).toBe("cast.death_wish");
  expect(ranked[0].evidence).toMatchObject({ method: "recorded", yourCasts: 0 });
  expect(ranked[0].dpsGap).toBeCloseTo(108.5031, 4);
  expect(ranked[0].evidence.testedAt).toBeCloseTo(5.6, 6);
  expect(ranked[0].evidence.advisedAt).toBeCloseTo(6.1, 6);
  const stale = {
    ...ranked[0],
    dpsGap: null,
    evidence: {
      ability: "Sunder Armor",
      key: "8",
      method: "recorded",
      testedAt: 5.6,
      effect: -22.4,
      trial: "Sunder in the gap",
    },
    id: "cast.sunder_armor",
  };
  const alias = { ...stale, id: "no_input.3", evidence: { firstMove: "Sunder Armor", key: "8" } };
  expect(practiceList([alias, stale], false).eligible).toHaveLength(0);
  expect(practiceList([alias, stale], false).ranked).toHaveLength(0);
  expect(practiceList([alias], true).eligible).toHaveLength(0);
  const plan = choosePlan(first, eligible, keys, undefined, undefined, outcome)!;
  expect(plan.command).toBe("death_wish");
  expect(plan.at).toBeCloseTo(5.3, 6);
  const waiting = renderToStaticMarkup(<Results app={app} />);
  expect(waiting).toContain("Checking your inputs");
  expect(waiting).not.toContain("Practice moment");
  const findings = practiceWindows(first, engine.analyze(first, {
    ...first.expectation, coachingSamples: 16, pressClock: first.presses.map((p) => String(p.t)),
  })).map((f) => {
    if (!needsReplay(f)) return f;
    const check = replayChange(engine, first, f, 32) ?? { repeatUnavailable: "Unavailable" };
    return { ...f, evidence: { ...f.evidence, ...check } };
  });
  const priced = { ...first, findings };
  const review = { ...app, report: () => priced };
  const before = renderToStaticMarkup(<Results app={review} />);
  const section = before.split("Practice next")[1].split("Other moments reviewed")[0];
  expect(section).toContain("Death Wish unused");
  expect(section).toContain("Key Minus (−)");
  expect(section).toContain("Press Minus for Death Wish as soon as you land with enough rage");
  expect(section).not.toContain("Press at 5.6 s");
  expect(section).toContain("Estimated gain");
  expect(section).not.toContain("+108.5 DPS");
  expect(section).not.toMatch(/Deviation did better|No clear advantage|Lower on this seed/);
  expect(before).toContain("Practice moment");
  expect(before).not.toContain("Prepare before the pull");
  const preserved = structuredClone(first);
  const habits = coaching(practiceWindows(first, first.findings), keys);
  const ready = choosePlan(first, practiceList(habits, true).eligible, keys, undefined, undefined, habits)!;
  expect(ready.command).toBe("death_wish");
  expect(ready.at).toBeCloseTo(opening!.start, 6);
  expect(ready.at).toBeLessThan(plan.at);
  expect(app.rehearse(ready)).toBe(true);
  expect(app.state().snapshot?.commands.death_wish.usable).toBe(true);
  const restored = app.state().snapshot!.t;
  expect(restored).toBeGreaterThanOrEqual(ready.at);
  expect(restored).toBeLessThan(ready.at + 1 / 60);
  app.step(2.3);
  app.pressKey("-");
  app.step(1);
  expect(app.rehearsal.last?.at).toBeCloseTo(restored + 0.3, 6);
  expect(app.report()).toEqual(preserved);
  expect(app.previousAttempt()).toBeUndefined();
  const repeated = renderToStaticMarkup(<Results app={review} />);
  expect(repeated).toContain("0 casts on pull → 1 in practice at " + (restored + 0.3).toFixed(2) + " s");
  const second = pull(app, true);
  expect(first.tally.dps).toBeCloseTo(597.018122489009, 3);
  expect(second.tally.dps).toBeCloseTo(705.5211848738816, 3);
  expect(first.config).toEqual(second.config);
  expect(first.seed).toBe(second.seed);
  expect(second.tally.dps).toBeGreaterThan(first.tally.dps);
  expect(second.timeline?.lanes.find((l) => l.command === "death_wish")?.casts).toEqual([5.6]);
  const html = renderToStaticMarkup(<Results app={app} />);
  expect(html).toContain("Previous attempt");
  expect(html).not.toContain("same seed");
  expect(html).toContain("597.0 → 705.5 DPS");
  expect(html).toContain("+108.5 DPS");
  expect(html).toContain("Death Wish 0 → 1");
  expect(html).not.toContain("Death Wish unused");
  expect(html).not.toContain("Prepare before the pull");
  expect(sameSeedChange(first, second)?.delta).toBeCloseTo(-108.5031, 4);
  expect(sameSeedChange(second, { ...first, seed: first.seed + 1 })).toBeUndefined();
  expect(sameSeedChange(second, { ...first, mode: "autopilot" })).toBeUndefined();
  expect(sameSeedChange(second, { ...first, replay: true })).toBeUndefined();
  expect(sameSeedChange({ ...second, replay: true }, first)).toBeUndefined();
  const changed = { ...first, config: { ...first.config, race: "Other" } };
  expect(sameSeedChange(second, changed)).toBeUndefined();
  const next = coaching(observed(second.findings, second.tally.dps), keys);
  const choices = practiceList(
    next,
    next.some((f) => f.evidence.pending === 1),
  );
  const queue = choices.review.find((f) => f.id === "rage")!;
  expect(queue.evidence).toMatchObject({ method: "recorded", ability: "Heroic Strike" });
  expect(queue.dpsGap).toBeCloseTo(13.56567, 4);
  const lucky = choices.review.find((f) => f.evidence.ability === "Hamstring")!;
  expect(lucky.evidence).toMatchObject({ method: "recorded", ability: "Hamstring", key: "⇧5" });
  expect(lucky.dpsGap).toBeCloseTo(49.91947, 4);
  const batches = [0, 32].map((coachingOffset) =>
    engine.analyze(second, {
      ...second.expectation,
      coachingSamples: 32,
      coachingOffset,
      pressClock: second.presses.map((p) => String(p.t)),
    }),
  );
  const settled = coaching(observed(mergeTrials(batches), second.tally.dps), keys);
  const confirmed = practiceList(settled, false);
  const hamstring = confirmed.review.find((f) => f.id === lucky.id)!;
  expect(hamstring.evidence.repeatMean).toBeCloseTo(-33.883, 3);
  expect(confirmed.ranked).toHaveLength(0);
  expect(choosePlan(second, confirmed.eligible, keys, undefined, undefined, settled)).toBeUndefined();
  expect(html).not.toContain("+49.9 DPS");
  expect(app.previousAttempt()?.tally).toEqual(first.tally);
  const third = pull(app, true, Number(lucky.evidence.testedAt));
  expect(third.tally.dps - second.tally.dps).toBeCloseTo(lucky.dpsGap!, 4);
  expect(third.tally.dps).toBeCloseTo(755.441, 3);
  const final = renderToStaticMarkup(<Results app={app} />);
  expect(final).toContain("705.5 → 755.4 DPS");
  expect(final).toContain("+49.9 DPS");
  expect(final).toContain("Hamstring 0 → 1");
  expect(final).not.toContain("597.0 → 705.5 DPS");
}, 15_000);

it("rehearses the current kit's correction and confirms it on the full recorded input", () => {
  const app = createPractice(
    engine,
    imported,
    false,
    { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} },
    "?duration=30",
  );
  const first = pull(app, false);
  const helmet = imported.gear.trainer.find((item) => item.slot === "head")!;
  expect(first.config.gear.find((item) => item.slot === "head")).toMatchObject({
    id: helmet.id,
    enchant: helmet.enchant,
  });
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const findings = coaching(observed(first.findings, first.tally.dps), keys);
  const { ranked, eligible } = practiceList(
    findings,
    findings.some((f) => f.evidence.pending === 1),
  );
  expect(ranked[0].id).toBe("cast.death_wish");
  const plan = choosePlan(first, eligible, keys, undefined, undefined, findings)!;
  expect(plan.command).toBe("death_wish");
  expect(plan.testedAt).toBeCloseTo(5.6, 6);
  const original = structuredClone(first);
  expect(app.rehearse(plan)).toBe(true);
  app.step(2 + plan.testedAt! - plan.at);
  app.pressKey("-");
  app.step(1);
  expect(app.rehearsal.last?.at).toBeCloseTo(5.6, 6);
  expect(app.report()).toEqual(original);
  const second = pull(app, true);
  expect(second.config).toEqual(first.config);
  const delta = second.tally.dps - first.tally.dps;
  expect(delta).toBeCloseTo(ranked[0].dpsGap!, 5);
  const html = renderToStaticMarkup(<Results app={app} />);
  expect(html).toContain(first.tally.dps.toFixed(1) + " → " + second.tally.dps.toFixed(1) + " DPS");
  expect(html).toContain("+" + delta.toFixed(1) + " DPS");
  expect(html).toContain("Death Wish 0 → 1");
});
