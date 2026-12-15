import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, it } from "vitest";
import type { CombatEvent, Finding, Session, Snapshot, TrainerEngine } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import profileJson from "../../../profile/profile.json";
import { createPractice, useFrame } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { commandLookup } from "../input/macros";
import { actionKeys, coaching, practiceOrder } from "../screens/compare";
import { practiceList } from "../screens/coaching";
import { choosePlan } from "./plan";
import { createRehearsal } from "./session";
import { Rehearse } from "./Rehearse";
import { verdict } from "./cues";
import { practiceWindows, replayChange, scriptComparison } from "./changes";

let engine: TrainerEngine;
const profile = profileJson as Profile;
const neutral = { forward: 0, turn: 0, strafe: 0 };

beforeAll(async () => {
  const dir = process.env.TRAINER_WASM_DIR ?? process.env.TRAINER_TEST_ENGINE ?? "../engine-wasm/pkg";
  const url = pathToFileURL(resolve(dir, "forever_trainer_engine.js"));
  const wasm = await import(url.href);
  await wasm.default({ module_or_path: await readFile(new URL("forever_trainer_engine_bg.wasm", url)) });
  engine = wrap(wasm);
});

function practice(
  play: (session: Session) => void = () => {},
  { seed = 7, startingRage = 0, gear = profile.gear.trainer, coachingSamples = 32 } = {},
) {
  const config = engine.defaultConfig("Troll");
  config.talents = profile.talents.trainer.string;
  config.gear = gear.filter((item) => item.id)
    .map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  config.encounter.duration = 30;
  config.encounter.variation = 0;
  config.session.autoPrepull = false;
  config.rotation.startingRage = startingRage;
  const rehearsal = createRehearsal(engine);
  const session = rehearsal.record(engine.createSession(config, seed, "manual"), config, seed);
  session.advance(0.15);
  session.press("bloodrage");
  session.advance(0);
  session.motion!({ ...neutral, forward: 1 });
  session.advance(0);
  session.advance(1.6);
  session.motion!(neutral);
  session.advance(0);
  play(session);
  session.advance(35);
  const report = session.finish();
  session.dispose();
  const keys = actionKeys(profile, commandLookup(engine.commands(config), profile));
  const rows = engine.analyze(report, {
    ...engine.expectation(config, 30, 42),
    coachingSamples,
    pressClock: report.presses.map((press) => String(press.t)),
  });
  const marks = coaching(rows, keys).sort(practiceOrder)
    .flatMap((finding) => (finding.spans ?? []).map((span) => ({ finding, span })));
  return { rehearsal, report, marks, keys, config };
}

it("opens the real cast opportunity, times only new casts, and never reports the recorded damage as practice", () => {
  const { rehearsal, report, marks, keys, config } = practice();
  const original = structuredClone(report);
  const target = marks.find((mark) => choosePlan(report, marks, keys, mark)?.kind === "cast")!;
  const plan = choosePlan(report, marks, keys, target)!;
  expect(plan).toMatchObject({ kind: "cast" });
  config.encounter.duration = 90;
  const missed = rehearsal.begin(plan)!;
  const before = missed.snapshot();
  expect(before.duration).toBe(30);
  expect(before.commands[plan.command].usable).toBe(true);
  expect(rehearsal.previouslyCast).toContain("bloodrage");
  expect(rehearsal.count).toBe(2);
  expect(missed.press(plan.command).outcome).toBe("denied");
  expect(missed.advance(1.5)).toEqual([]);
  expect(rehearsal.count).toBe(1);
  expect(missed.snapshot()).toEqual(before);
  missed.advance(10);
  expect(rehearsal.done).toBe(true);
  expect(missed.snapshot().t).toBeCloseTo(plan.end, 7);
  expect(() => missed.finish()).toThrow(/no full-fight/);
  missed.dispose();
  expect(rehearsal.last).toMatchObject({ tries: 1, successes: 0 });
  const retry = rehearsal.begin(plan)!;
  expect(retry.snapshot()).toEqual(before);
  retry.advance(2.1);
  expect(retry.press(plan.command).outcome).toBe("cast");
  const events = retry.advance(0);
  expect(events).toContainEqual(expect.objectContaining({ kind: "cast", command: plan.command }));
  retry.press(plan.command);
  retry.advance(8);
  retry.dispose();
  expect(rehearsal.last).toMatchObject({ tries: 2, successes: 1 });
  expect(rehearsal.last?.best).toBeCloseTo(0.1, 7);
  expect(choosePlan(report, marks, keys, undefined, rehearsal.lastPlan)).toEqual(plan);
  expect(choosePlan(report, [], keys, undefined, rehearsal.lastPlan)).toBeUndefined();
  expect(report).toEqual(original);
  rehearsal.reset();
  expect(rehearsal.begin(plan)).toBeUndefined();
  expect(rehearsal.last).toBeUndefined();
});

it("retires negative opportunities after pricing even through another finding, selection or repeat", () => {
  const { report, marks, keys } = practice(undefined, { startingRage: 50 });
  const raw = marks.find(({ finding }) => finding.evidence.firstMove === "Sunder Armor" ||
    finding.evidence.ability === "Sunder Armor")!;
  expect(raw).toBeDefined();
  const stale = { ...raw, finding: { ...raw.finding, id: "cast.sunder_armor", evidence: { ability: "Sunder Armor" } } };
  const repeat = choosePlan(report, [stale], keys)!;
  expect(repeat.command).toBe("sunder_armor");
  const idle = { ...stale, finding: { ...stale.finding, id: "no_input.2", evidence: { firstMove: "Sunder Armor" } } };
  expect(choosePlan(report, [idle], keys)?.command).toBe("sunder_armor");
  const flash = { ...idle, span: { ...idle.span, end: repeat.at + 4 / 60 } };
  expect(choosePlan(report, [flash], keys)).toBeUndefined();
  const verified = {
    ...idle,
    finding: {
      ...idle.finding, dpsGap: 1,
      evidence: { ...idle.finding.evidence, method: "recorded", effect: 1, testedAt: repeat.at + 0.2, trial: "One press" },
    },
  };
  const prep = { ...verified, finding: { ...verified.finding, evidence: { ...verified.finding.evidence, correction: "prep" } } };
  expect(choosePlan(report, [prep], keys)).toBeUndefined();
  expect(choosePlan(report, [prep], keys, verified)).toBeUndefined();
  const trials: Finding["evidence"][] = [
    { effect: -22.4, standardError: 0.9 },
    { effect: 1, standardError: 0.9 },
    { effect: -22.4, standardError: 0, method: "recorded" },
    { effect: 45.3, standardError: 0.2, method: "adaptive" },
    { reviewOnly: 1, alternative: "Execute" },
    { prerequisite: "Battle Stance" },
  ];
  for (const evidence of trials) {
    const finding = { ...stale.finding, dpsGap: null, evidence: { ...stale.finding.evidence, ...evidence } };
    const settled = [{ ...stale, finding }];
    expect(choosePlan(report, settled, keys)).toBeUndefined();
    expect(choosePlan(report, settled, keys, stale)).toBeUndefined();
    expect(choosePlan(report, settled, keys, undefined, repeat)).toBeUndefined();
    expect(choosePlan(report, [idle], keys, idle, undefined, [finding])).toBeUndefined();
    expect(choosePlan(report, [idle], keys, stale)).toBeUndefined();
    if (evidence.method === "adaptive" || evidence.reviewOnly === 1)
      expect(choosePlan(report, [verified], keys, verified, undefined, [finding, verified.finding])?.testedAt)
        .toBe(repeat.at + 0.2);
  }
});

it("distinguishes a failed release from a new queued cast that actually went off", () => {
  const { rehearsal, report, marks, keys } = practice(undefined, { startingRage: 50 });
  const selected = marks.find(({ finding }) => finding.evidence.firstMove === "Sunder Armor" ||
    finding.evidence.ability === "Sunder Armor");
  expect(selected).toBeDefined();
  const plan = choosePlan(report, marks, keys, selected)!;
  expect(plan.command).toBe("sunder_armor");
  for (const turnAway of [true, false]) {
    const retry = rehearsal.begin(plan)!;
    retry.advance(2);
    expect(retry.press("battle_shout").outcome).toBe("cast");
    retry.advance(0);
    const delay = retry.snapshot().gcd.remaining;
    expect(delay).toBeGreaterThan(0.2);
    retry.advance(delay - 0.2);
    expect(retry.press(plan.command).outcome).toBe("queued");
    retry.advance(0);
    if (turnAway) retry.motion!({ ...neutral, facing: Math.PI });
    const release = retry.advance(2).find((event) => "command" in event && event.command === plan.command);
    retry.dispose();
    if (turnAway) {
      expect(release).toMatchObject({ kind: "denied", reason: "wrong_facing" });
      expect(rehearsal.last).toMatchObject({ successes: 0, tries: 1, denial: "wrong_facing" });
      expect(rehearsal.last?.queuedAt).toBeUndefined();
    } else {
      expect(release).toMatchObject({ kind: "cast", queued: true });
      expect(rehearsal.last).toMatchObject({ successes: 0, tries: 2, wrong: true, late: true });
      expect(rehearsal.last?.best).toBeUndefined();
      expect(rehearsal.last!.at! - rehearsal.last!.from).toBeCloseTo(delay, 7);
      expect(rehearsal.last!.queuedAt! - rehearsal.last!.from).toBeCloseTo(delay - 0.2, 7);
    }
  }
});

it.each([
  { kit: "current", gear: profile.gear.trainer },
  ...(profile.gear.previous ? [{ kit: "previous", gear: profile.gear.previous.worn }] : []),
])("requires active recovery through the real movement controls with $kit gear", ({ gear }) => {
  const { rehearsal, report, marks, keys } = practice((session) => {
    session.advance(2);
    session.motion!({ ...neutral, facing: Math.PI });
    session.advance(0);
    session.advance(4);
    session.motion!({ ...neutral, facing: 0 });
    session.advance(0);
  }, { gear, coachingSamples: 4096 });
  const selected = marks.find(({ finding }) => finding.id === "movement.facing");
  expect(selected).toBeDefined();
  expect(selected!.finding.evidence.blockedSeconds).toBeGreaterThan(3);
  expect(selected!.finding.evidence.samples).toBe(4096);
  const plan = choosePlan(report, marks, keys, selected)!;
  expect(plan).toMatchObject({ kind: "contact", command: "face" });
  const retry = rehearsal.begin(plan)!;
  const restored = retry.snapshot();
  expect(restored).toMatchObject({ inMelee: true, facingTarget: false });
  retry.advance(2.3);
  retry.motion!({ ...neutral, facing: 0 });
  retry.advance(0);
  expect(retry.snapshot().facingTarget).toBe(true);
  retry.advance(1);
  expect(rehearsal.done).toBe(true);
  retry.dispose();
  expect(rehearsal.last?.best).toBeCloseTo(0.3, 7);
  const handsOff = rehearsal.begin(plan)!;
  expect(handsOff.snapshot()).toEqual(restored);
  handsOff.advance(100);
  handsOff.dispose();
  expect(rehearsal.last).toMatchObject({ tries: 2, successes: 1 });
  expect(rehearsal.last?.at).toBeUndefined();
}, 15_000);

it("ranks recorded omissions independently of uncertain gains and excludes raid Sunder", () => {
  const { report, keys } = practice(undefined, { startingRage: 65 });
  const expectation = engine.expectation(report.config, 80, 12);
  const rows = practiceWindows({ ...report, expectation }, engine.analyze(report, expectation));
  const offers = coaching(rows, keys);
  expect(report.config.debuffs.sunderArmor).toBe(true);
  expect(offers.some((f) => f.evidence.command === "sunder_armor" || f.evidence.ability === "Sunder Armor" ||
    f.spans?.some((s) => s.ready === "Sunder Armor"))).toBe(false);
  const solo = { ...report, expectation, config: { ...report.config, debuffs: { ...report.config.debuffs, sunderArmor: false } } };
  expect(practiceWindows(solo, []).some((f) => f.id === "cast.sunder_armor")).toBe(true);
  const queue = offers.find((f) => f.id === "rage")!;
  const uncertain = { ...queue, evidence: { ...queue.evidence, repeatMean: -4, repeatSE: 11, verifiedChange: 1 } };
  const { ranked } = practiceList([uncertain], false);
  expect(ranked[0]).toBe(uncertain);
  expect(verdict(report, expectation.dps.mean, ranked[0])).toContain("Wheel up");
  expect(verdict(report, expectation.dps.mean, undefined, true, report.tally.dps + 1)).not.toContain("Clean pull");
});

it("explains a potion blocked by Diamond Flask and avoids drilling inside its lockout", () => {
  const app = createPractice(engine, profile, false, {
    standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {},
  }, "?duration=30");
  app.start("manual", 45);
  app.pressKey("X");
  app.step(0.3);
  app.pressKey("2");
  app.step(0.35);
  app.pressKey("META-4");
  app.step(6.5);
  app.pressKey("SHIFT-1");
  app.step(25);
  const report = app.report()!;
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const rows = coaching(practiceWindows(report, []), keys);
  const potion = rows.find((f) => f.evidence.habit === "potion")!;
  expect(potion.evidence.flaskAt).toBeGreaterThanOrEqual(0);
  expect(potion.evidence.deniedAt).toBeGreaterThan(Number(potion.evidence.flaskAt));
  const { eligible, ranked } = practiceList([potion], false);
  expect(choosePlan(report, eligible, keys)).toBeUndefined();
  const title = verdict(report, report.expectation.dps.mean, ranked[0]);
  expect(title).toContain("Diamond Flask locked out");
  expect(title).toContain("Gain not measured");
  app.back();
});

it("prices the whole missing attack or pause, even with no suggestion from the original analyzer", () => {
  const { report, keys, rehearsal } = practice((session) => {
    session.advance(6);
    session.press("execute");
    session.advance(3);
    session.press("execute");
  }, { startingRage: 65 });
  const expectation = engine.expectation(report.config, 80, 12);
  const original = structuredClone(report);
  const findings = coaching(practiceWindows({ ...report, expectation }, []), keys);
  const { ranked } = practiceList(findings, true);
  const missing = ranked.find((f) => f.id === "cast.whirlwind")!;
  expect(missing.evidence).toMatchObject({ habit: "missing", key: "4", yourCasts: 0 });
  const gaps = findings.filter((f) => f.evidence.habit === "gap");
  expect(gaps).toHaveLength(1);
  expect(gaps[0].spans).toHaveLength(2);
  expect(gaps[0].spans!.every((s) => s.end - s.start > 3)).toBe(true);
  for (const finding of [missing, gaps[0]]) {
    const check = replayChange(engine, report, finding, 12)!;
    expect(check).toMatchObject({ repeatSamples: 12, verifiedDps: report.tally.dps });
    expect(check.changedInputs).toBeGreaterThan(1);
    expect(check.meanChanges).toBeGreaterThan(1);
    expect(check.repeatSE).toBeGreaterThan(0);
    const priced = { ...finding, evidence: { ...finding.evidence, ...check } };
    const { eligible } = practiceList([priced], false);
    const choice = eligible.find((m) => m.finding === priced);
    const plan = choosePlan(report, eligible, keys, choice, undefined, findings)!;
    const retry = rehearsal.begin(plan)!;
    expect(retry.snapshot().commands[plan.command].usable).toBe(true);
    if (finding === gaps[0]) {
      expect(plan.kind).toBe("pause");
      expect(plan.at).toBe(choice!.span.start);
      expect(plan.end).toBe(choice!.span.end);
      retry.advance(2);
      retry.press(plan.command);
      retry.advance(1);
      expect(rehearsal.done).toBe(false);
      retry.advance(30);
      expect(retry.snapshot().t).toBeCloseTo(plan.end, 7);
    }
    retry.dispose();
    if (finding === gaps[0]) expect(rehearsal.last).toMatchObject({ completed: 1, passed: false });
  }
  expect(report).toEqual(original);
  const trigger = findings.find((f) => f.id === "cast.hamstring")!;
  const script = scriptComparison(engine, report, trigger, 8)!;
  expect(script.scriptSamples).toBe(8);
  expect(script.scriptError).toBeGreaterThan(0);
  expect(script).not.toHaveProperty("repeatMean");
  const changed = { ...report, tally: { ...report.tally, rageWasted: report.tally.rageWasted + 1 } };
  expect(replayChange(engine, changed, missing, 8)).toBeUndefined();
  expect(practiceWindows({ ...report, mode: "autopilot", expectation }, [])).toEqual([]);
  expect(practiceWindows({ ...report, replay: true, expectation }, [])).toEqual([]);
});

it("distinguishes missed, early, wrong, late and prompt attempts at the same recorded moment", () => {
  const { report, keys, rehearsal } = practice(() => {}, { startingRage: 65 });
  const expectation = engine.expectation(report.config, 40, 12);
  const findings = coaching(practiceWindows({ ...report, expectation }, []), keys);
  const { eligible } = practiceList(findings, false);
  const mark = eligible.find((m) => m.finding.id === "cast.whirlwind")!;
  const plan = choosePlan(report, eligible, keys, mark, undefined, findings)!;
  const retry = (seconds: number, command?: string) => {
    const live = rehearsal.begin(plan)!;
    live.advance(seconds);
    if (command) live.press(command);
    live.advance(6);
    live.dispose();
    return rehearsal.last!;
  };
  expect(retry(2).at).toBeUndefined();
  expect(retry(1, plan.command)).toMatchObject({ early: true, successes: 0 });
  expect(retry(2.5, "bloodthirst")).toMatchObject({ wrong: true, successes: 0 });
  expect(retry(4.6, plan.command)).toMatchObject({ late: true, successes: 0 });
  expect(retry(2.2, plan.command)).toMatchObject({ late: false, successes: 1, tries: 5 });
  expect(rehearsal.last?.previousDelay).toBeCloseTo(2.6);
  expect(rehearsal.last?.best).toBeCloseTo(0.2);
});

it("requires every opener cast before returning to the original report", () => {
  const { rehearsal, report, marks, keys } = practice();
  const finding = {
    ...marks[0].finding, id: "opener", evidence: {
      emptyPrep: 1, order: "Berserker Rage → Bloodrage → Battle Shout → Reckless Swings → Intercept",
    },
  };
  const mark = { finding, span: { ...marks[0].span, start: 0, end: 0 } };
  const plan = choosePlan(report, [mark], keys)!;
  expect(plan.steps?.map((s) => s.key)).toEqual(["G", "X", "⌘Wheel up", "1", "2"]);
  for (const finish of [false, true]) {
    const live = rehearsal.begin(plan)!;
    expect(live.snapshot().phase).toBe("prepull");
    live.advance(2.2);
    live.press("berserker_rage");
    live.advance(1.55);
    live.press("bloodrage");
    live.advance(0.1);
    live.press("battle_shout");
    live.advance(1.55);
    live.press("reckless_swings");
    live.advance(0.65);
    if (finish) live.press("intercept");
    live.advance(15);
    expect(rehearsal.done).toBe(true);
    live.dispose();
    expect(rehearsal.last).toMatchObject({
      passed: finish, completed: finish ? 5 : 4, successes: Number(finish),
    });
  }
});

it("hands off before the stance swap and withholds credit until the return", () => {
  let at = 0;
  const { rehearsal, report, marks, keys } = practice((session) => {
    session.advance(4);
    at = session.snapshot().t;
    expect(session.press("battle_stance").outcome).toBe("cast");
    session.advance(1.6);
    session.press("berserker_stance");
  }, { startingRage: 40 });
  const mark = {
    finding: { ...marks[0].finding, id: "cast.rend", evidence: { ability: "Rend" } },
    span: { ...marks[0].span, ready: "Rend", start: at, askedAt: at, firstReady: at, end: at + 1.6 },
  };
  const plan = choosePlan(report, [mark], keys)!;
  expect(plan.steps?.map((s) => s.key)).toEqual(["6", "6", "⌘3"]);
  for (const finish of [false, true]) {
    const live = rehearsal.begin(plan)!;
    expect(live.snapshot().stance).toBe("berserker");
    live.advance(2.1);
    live.press("battle_stance");
    live.advance(0.2);
    expect(live.press("rend").outcome).toBe("cast");
    live.advance(1);
    if (finish) live.press("berserker_stance");
    live.advance(6);
    live.dispose();
    expect(rehearsal.last).toMatchObject({
      passed: finish, completed: finish ? 3 : 2, successes: Number(finish),
    });
  }
});

it("prices only an isolated retreat that reproduces the original fight", () => {
  const { report, marks } = practice((session) => {
    session.advance(8);
    session.motion!({ ...neutral, forward: -1 });
    session.advance(0.8);
    session.motion!(neutral);
    session.advance(4);
    session.motion!({ ...neutral, forward: 1 });
    session.advance(0.5);
    session.motion!(neutral);
  });
  const finding = marks.find((m) => m.finding.id === "movement.range")!.finding;
  const original = structuredClone(report);
  const check = replayChange(engine, report, finding, 8);
  expect(check).toMatchObject({ repeatApplied: 8, repeatSamples: 8, verifiedDps: report.tally.dps });
  expect(check!.repeatSE).toBeGreaterThan(0);
  expect(report).toEqual(original);
  expect(replayChange(engine, { ...report, mode: "autopilot" }, finding, 8)).toBeUndefined();
  expect(replayChange(engine, { ...report, replay: true }, finding, 8)).toBeUndefined();
  report.tally.damage++;
  expect(replayChange(engine, report, finding, 8)).toBeUndefined();
  original.timeline!.movement!.find((v) => v.input.forward < 0)!.input.turn = 1;
  expect(replayChange(engine, original, finding, 8)).toBeUndefined();
});

it("restores every field of the original handoff frame across 32 different pulls", () => {
  const rolls = new Set<number>();
  for (let seed = 1; seed <= 32; seed++) {
    const frames: Snapshot[] = [];
    const { rehearsal, report, marks, keys } = practice((session) => {
      session.advance(3.17);
      for (let i = 0; i < 40; i++) {
        session.advance(0.025);
        frames.push(session.snapshot());
      }
      session.press("bloodthirst");
      session.advance(0);
      session.motion!({ ...neutral, forward: -1 });
      session.advance(0);
      for (let i = 0; i < 40; i++) {
        session.advance(0.025);
        frames.push(session.snapshot());
      }
      session.motion!(neutral);
      session.advance(0);
      session.press("sunder_armor");
      session.advance(0);
    }, { seed });
    const selected = marks.find(({ finding }) => finding.id === "movement.range");
    const plan = choosePlan(report, marks, keys, selected)!;
    expect(plan.command, "Seed " + seed).toBe("move");
    expect(plan.kind).toBe("contact");
    const original = frames.find((frame) => frame.t + 1e-8 >= plan.at)!;
    expect(original.inMelee).toBe(false);
    const restored = rehearsal.begin(plan)!;
    expect(restored.snapshot(), "Seed " + seed).toEqual(original);
    rolls.add(original.damage);
    restored.advance(2);
    restored.motion!({ ...neutral, forward: -1 });
    restored.advance(10);
    restored.dispose();
    expect(rehearsal.last?.successes).toBe(0);
  }
  expect(rolls.size).toBeGreaterThan(1);
});

it("rejects a foreign recording, replay, an unbound target, and an impossible window", () => {
  const { rehearsal, report, marks, keys } = practice();
  const plan = choosePlan(report, marks, keys)!;
  expect(choosePlan({ ...report, replay: true }, marks, keys)).toBeUndefined();
  expect(choosePlan({ ...report, mode: "autopilot" }, marks, keys)).toBeUndefined();
  expect(choosePlan(report, marks, new Map())).toBeUndefined();
  expect(rehearsal.begin({ ...plan, timeline: structuredClone(plan.timeline) })).toBeUndefined();
  expect(rehearsal.begin({ ...plan, command: "missing" })).toBeUndefined();
  expect(rehearsal.active).toBe(false);
  expect(rehearsal.last).toBeUndefined();
});

it("replays every motion, press and clock step through an intermediate handoff", () => {
  const config = engine.defaultConfig("Troll");
  config.encounter.duration = 30;
  config.encounter.variation = 0;
  config.session.autoPrepull = false;
  const original: unknown[] = [];
  const replay: unknown[] = [];
  function trace(raw: Session, log: unknown[]): Session {
    return {
      ...raw,
      advance(seconds) { log.push(seconds); return raw.advance(seconds); },
      motion(input) { log.push({ ...input }); raw.motion!(input); },
      press(command) { log.push(command); return raw.press(command); },
      pressAt(command, point) { log.push([command, { ...point }]); return raw.pressAt!(command, point); },
    };
  }
  const rehearsal = createRehearsal({
    ...engine,
    createSession: (...args) => trace(engine.createSession(...args), replay),
  });
  const raw = trace(engine.createSession(config, 7, "manual"), original);
  let full = 0, light = 0;
  const session = rehearsal.record({
    ...raw,
    snapshot() { full++; return raw.snapshot(); },
    motionFrame: raw.motionFrame && (() => { light++; return raw.motionFrame!(); }),
  }, config, 7);
  expect(session.advance(0.15, true)).toEqual([]);
  const prep = session.motionFrame!();
  expect(session.motionFrame!()).toBe(prep);
  expect([full, light]).toEqual(raw.motionFrame ? [0, 1] : [1, 0]);
  expect(session.snapshot()).toEqual(raw.snapshot());
  expect(full).toBe(1);
  const pressed = session.press("bloodrage");
  pressed.route = { sequence: 1, step: 1, stance: prep.stance, source: "key", key: "X" };
  expect(session.advance(0, true)).toContainEqual(expect.objectContaining({ kind: "cast", command: "bloodrage" }));
  expect(session.motionFrame!()).toBe(session.snapshot());
  expect(full).toBe(2);
  session.motion!({ ...neutral, forward: 1 });
  session.advance(0, true);
  session.advance(1.6);
  session.motion!(neutral);
  session.advance(0, true);
  session.advance(2);
  const point = { x: 0.25, z: 0.5 };
  session.pressAt!("sunder_armor", point);
  point.x = 10;
  session.advance(0, true);
  session.motion!({ ...neutral, facing: Math.PI });
  session.advance(0, true);
  const beforeDrag = [full, light];
  for (let i = 0; i < 60; i++) {
    session.advance(0.005, true);
    session.motionFrame!();
    if (i < 59) {
      session.motion!({ ...neutral, facing: Math.PI + 0.001 * i });
      session.advance(0, true);
    }
  }
  expect((full - beforeDrag[0]) + (light - beforeDrag[1])).toBe(119);
  if (raw.motionFrame) expect(light - beforeDrag[1]).toBeGreaterThan(110);
  const handoff = raw.snapshot();
  const prefix = original.slice();
  session.advance(3.7);
  session.motion!({ ...neutral, facing: 0 });
  session.advance(0);
  session.advance(30);
  const report = session.finish();
  session.dispose();
  const timeline = report.timeline!;
  const gap = timeline.wrongFacing![0];
  expect(handoff.t).toBeCloseTo(gap.start + 0.3, 8);
  const retry = rehearsal.begin({
    timeline, id: "movement.facing", kind: "contact", command: "face",
    name: "Face the target", key: "Right drag", at: gap.start + 0.3, end: gap.end,
  })!;
  expect(replay).toEqual(prefix);
  expect(retry.snapshot()).toEqual(handoff);
  expect(rehearsal.previouslyCast).toContain("bloodrage");
  retry.advance(10);
  retry.dispose();
  expect(rehearsal.last).toMatchObject({ tries: 1, successes: 0 });
});

function physical(seconds: number, seed = 7) {
  const events: CombatEvent[] = [];
  const scene = {
    standIn: true, noGL: true, frozen: true,
    show(event: CombatEvent) { events.push(event); }, frame() {}, zoom() {}, home() {},
  };
  const app = createPractice(engine, structuredClone(profile), false, scene, "?duration=" + seconds);
  const surface = new EventTarget();
  app.attach(surface as Window);
  const send = (code: string, release = false) => {
    const key = new Event(release ? "keyup" : "keydown", { cancelable: true });
    surface.dispatchEvent(Object.assign(key, { code }));
  };
  app.start("manual", seed);
  send("KeyW");
  app.step(1.6);
  send("KeyW", true);
  return { app, send, surface, events };
}

function executePull(seed: number, deathWish: boolean) {
  const controls = physical(60, seed);
  const { app, send } = controls;
  for (let i = 0; i < 60; i++) {
    send("KeyX");
    send("KeyX", true);
    if (deathWish && i === 31) {
      send("Minus");
      send("Minus", true);
    }
    app.step(1);
  }
  const report = app.report()!;
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const findings = coaching(engine.analyze(report, {
    ...report.expectation, coachingSamples: 128, pressClock: report.presses.map((press) => String(press.t)),
  }), keys);
  const { marks, eligible } = practiceList(findings, false);
  return { ...controls, report, findings, marks, eligible, keys };
}

it("keeps unadvised Execute and an independently negative wheel correction in review", () => {
  for (const deathWish of [false, true]) {
    const { app, report, marks, eligible, keys } = executePull(7, deathWish);
    const excluded = marks.find((m) => m.finding.id === (deathWish ? "rage" : "cast.execute"))!;
    if (deathWish) {
      expect(excluded.finding.evidence.method).toBe("recorded");
      expect(Number(excluded.finding.evidence.effect)).toBeLessThan(0);
      expect(eligible.some((m) => m.finding.id === "cast.execute")).toBe(true);
    } else {
      expect(excluded.span.readySeconds).toBeGreaterThan(1.5);
      expect(Math.abs(excluded.span.idleSeconds)).toBe(0);
      expect(Number(excluded.finding.evidence.effect)).toBeGreaterThan(0);
    }
    expect(eligible).not.toContain(excluded);
    expect(choosePlan(report, marks, keys, excluded)).toBeUndefined();
    app.back();
  }
});

it("credits an Execute bind and a released wheel strike independently on the same original report", () => {
  const { app, send, surface, events, report, findings, eligible: marks, keys } = executePull(1, true);
  const original = structuredClone(report);
  const select = (id: string) => {
    const mark = marks.find(({ finding }) => finding.id === id);
    expect(mark, id).toBeDefined();
    const plan = choosePlan(report, marks, keys, mark, undefined, findings);
    expect(plan, id).toBeDefined();
    return plan!;
  };
  const execute = select("cast.execute");
  expect(execute.key).toBe("7");
  expect(report.timeline!.lanes.find((lane) => lane.command === "execute")!.advised
    .some((w) => w.start <= execute.at && w.end >= execute.at + 1.5)).toBe(true);
  expect(app.rehearse(execute)).toBe(true);
  app.step(2.2);
  send("Digit7");
  send("Digit7", true);
  expect(useFrame.getState().press?.result).toMatchObject({ command: "execute", outcome: "cast" });
  app.step(1);
  expect(app.rehearsal.last?.best).toBeCloseTo(0.2, 7);
  const outcome = () => renderToStaticMarkup(createElement(Rehearse, { app, marks, findings, keys }));
  expect(outcome()).toContain("0 casts on pull → 1 in practice at");
  expect(outcome()).toContain("Cast in 0.20 s");
  expect(outcome()).toContain("Repeat moment");
  expect(app.rehearse(execute)).toBe(true);
  app.step(2.1);
  send("Digit7");
  send("Digit7", true);
  app.step(1);
  expect(app.rehearsal.last?.previousDelay).toBeCloseTo(0.2, 7);
  expect(app.rehearsal.last?.best).toBeCloseTo(0.1, 7);
  expect(outcome()).toContain("0.10 s faster than last try");
  const wheel = findings.find((f) => f.id === "rage")!;
  expect(marks.some((m) => m.finding === wheel)).toBe(false);
  const missed = coaching(practiceWindows(report, []), keys).find((f) => f.id === "rage")!;
  const measured = { ...missed, evidence: { ...missed.evidence, ...replayChange(engine, report, missed, 16) } };
  const { eligible: opportunities } = practiceList([measured], false);
  const swing = choosePlan(report, opportunities, keys)!;
  expect(swing.command).toBe("heroic_strike");
  const swingResult = () => renderToStaticMarkup(createElement(Rehearse, { app, marks: opportunities, keys }));
  expect(app.rehearse(swing)).toBe(true);
  app.step(2);
  const from = app.state().snapshot!.t;
  events.length = 0;
  const strikes = () => events.filter((e) => e.kind === "cast" && e.command === "heroic_strike" && e.queued);
  surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { deltaY: -1 }));
  expect(app.state().snapshot!.heroicStrikeQueued).toBe(true);
  expect(strikes()).toHaveLength(0);
  expect(app.rehearsal.result(swing.id)).toBeUndefined();
  app.step(0.034);
  surface.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { deltaY: -1 }));
  app.step(4);
  expect(strikes()).toHaveLength(1);
  const at = strikes()[0].t;
  expect(at).toBeGreaterThan(from);
  expect(app.rehearsal.result(swing.id)).toMatchObject({ successes: 1, tries: 1, from, queuedAt: from, at, best: at - from });
  expect(swingResult()).toContain("Queued in 0.00 s");
  expect(swingResult()).toContain("Strike in " + (at - from).toFixed(2) + " s");
  expect(app.rehearsal.result(execute.id)).toMatchObject({ successes: 2, tries: 2 });
  expect(app.report()).toEqual(original);
  app.back();
});

it("returns from a physical movement retry to the original results and leaves a fresh pull fully manual", () => {
  const { app, send } = physical(20);
  app.step(2);
  send("KeyS");
  app.step(1.2);
  send("KeyS", true);
  send("Digit8");
  app.step(4);
  send("KeyW");
  app.step(0.8);
  send("KeyW", true);
  app.step(20);
  const original = structuredClone(app.report()!);
  const completed = structuredClone(app.state().snapshot);
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const marks = coaching(app.report()!.findings, keys)
    .flatMap((finding) => (finding.spans ?? []).map((span) => ({ finding, span })));
  const selected = marks.find(({ finding }) => finding.id === "movement.range");
  expect(selected).toBeDefined();
  const plan = choosePlan(app.report()!, marks, keys, selected)!;
  expect(app.rehearse(plan)).toBe(true);
  expect(app.report()).toBeNull();
  expect(plan.kind).toBe("contact");
  expect(app.state()).toMatchObject({ phase: "fight", inMelee: false, mode: "manual" });
  expect(useFrame.getState().count).toBe(2);
  send("Digit8");
  expect(useFrame.getState().press).toBeUndefined();
  app.step(2);
  send("KeyW");
  app.step(0.4);
  send("KeyW", true);
  expect(app.state().inMelee).toBe(true);
  app.step(4);
  expect(app.state().phase).toBe("results");
  expect(app.state().snapshot).toEqual(completed);
  expect(app.report()).toEqual(original);
  expect(app.rehearsal.last).toMatchObject({ successes: 1, tries: 1 });
  app.start("manual", 8);
  expect(app.state()).toMatchObject({ phase: "prepull", mode: "manual", rage: 0, t: 0, damage: 0 });
  expect(app.rehearsal.last).toBeUndefined();
  expect(app.rehearsal.begin(plan)).toBeUndefined();
  app.back();
});
