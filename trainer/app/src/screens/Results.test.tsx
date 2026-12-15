import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createPractice } from "../controller";
import type { Profile } from "../../../contracts/profile";
import profileJson from "../../../profile/profile.json";
import type { Finding, TrainerEngine, SessionReport, Expectation } from "../../../contracts/engine";
import { wrap } from "../engine/wasmEngine";
import { commandLookup, equipment } from "../input/macros";
import { actionKeys, coaching, mergeTrials, number, priceLabel, rangeLabel, cooldowns } from "./compare";
import { Results } from "./Results";
import { Practice } from "./ResultsPractice";
import { Measurements } from "./ResultsSummary";
import { needsReplay, practiceWindows, replayChange } from "../rehearsal/changes";
import { currentMark } from "./coaching";
import { createRehearsal } from "../rehearsal";
import { createSetup } from "../setup/config";

function priced(engine: TrainerEngine, report: SessionReport, expectation: Expectation, findings: Finding[]) {
  if (findings.some((f) => f.evidence.pending)) return findings;
  return practiceWindows({ ...report, expectation }, findings).map((f) => {
    if (!needsReplay(f)) return f;
    const check = (f.id === "cast.execute" || f.evidence.habit === "gap" && report.presses.length === 0
      ? replayChange(engine, report, f, 4) : undefined) ?? { repeatUnavailable: "Unavailable" };
    return { ...f, evidence: { ...f.evidence, ...check } };
  });
}

async function configuredEngine() {
  const pkg =
    (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") +
    "/forever_trainer_engine";
  const wasm = await import(pkg + ".js");
  wasm.initSync({ module: await readFile(pkg + "_bg.wasm") });
  const engine = wrap(wasm);
  const profile = profileJson as Profile;
  const cfg = engine.defaultConfig(profile.character.race);
  cfg.gear = profile.gear.trainer
    .filter((g) => g.id)
    .map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  cfg.talents = profile.talents.trainer.string;
  cfg.encounter.duration = 60;
  cfg.encounter.variation = 0;
  cfg.session.autoPrepull = true;
  const lookup = commandLookup(engine.commands(cfg), profile);
  return { engine, profile, cfg, lookup };
}

it("coaches with playable keys and timing before the source table, including a stance weave", async () => {
  const { engine, profile, cfg, lookup } = await configuredEngine();
  const keys = actionKeys(profile, lookup);
  expect(keys.get("Battle Stance")).toBe("3");
  expect(keys.get("Overpower")).toBe("3 → 3 → ⌘3");
  expect(keys.get("Rend")).toBe("6 → 6 → ⌘3");
  expect(keys.get("Bloodthirst")).toBe("5");
  expect(keys.get("Heroic Strike")).toBe("Wheel up");
  expect(keys.get("Reckless Swings")).toBe("1");
  expect(keys.get("Death Wish")).toBe("-");
  expect(keys.get("Berserking")).toBe("0");
  expect(keys.get("Berserker Stance")).toBe("⌘3");
  expect(keys.get("move")).toBe("W");
  expect(keys.get("face")).toBe("Right drag");
  const session = engine.createSession(cfg, 7, "manual");
  session.start();
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 6; j++) {
      session.advance(1);
      if (j !== 5) session.press("execute");
    }
    session.press("bloodthirst");
    session.press("bloodthirst");
  }
  for (let i = 0; i < 11; i++) {
    session.advance(1);
    session.press("death_wish");
  }
  session.advance(1);
  const report = session.finish();
  session.dispose();
  const expectation = engine.expectation(cfg, 100, 7);
  const quick = engine.analyze(report, expectation);
  const batch = (offset: number, n: number) =>
    engine.analyze(report, { ...expectation, coachingOffset: offset, coachingSamples: n });
  const findings = mergeTrials([batch(0, 12), batch(12, 20)]);
  const whole = batch(0, 32);
  for (const f of findings.filter((f) => f.spans?.length || f.id === "paired")) {
    const v = whole.find((item) => item.id === f.id)!.evidence;
    for (const key of [
      "effect",
      "extraCasts",
      "standardError",
      "samples",
      "changed",
      "reproducedDps",
    ])
      if (f.id === "paired" && key === "standardError") expect(f.evidence).not.toHaveProperty(key);
      else if (key in v) expect(f.evidence[key]).toBeCloseTo(Number(v[key]), 6);
  }
  const mergedSummary = findings.find((f) => f.id === "paired")!.evidence;
  expect(mergedSummary.samples).toBe(32);
  for (const key of [
    "sum",
    "mean",
    "joint",
    "jointError",
    "p10",
    "p90",
    "roll",
    "interaction",
    "remaining",
  ]) {
    expect(mergedSummary).not.toHaveProperty(key);
  }
  const render = (
    profile: Profile,
    result = report,
    actions: Finding[] = findings,
    reference = expectation,
  ) =>
    renderToStaticMarkup(
      <Results
        app={{
          profile,
          lookup,
          equipped: equipment(profile),
          start() {},
          back() {},
          report: () => ({
            ...result,
            expectation: reference,
            findings: priced(engine, result, reference, actions),
            inputLog: [],
            standIns: [],
          }),
        }}
      />,
    );
  const pending = render(profile, report, quick);
  expect(pending).toContain("Checking your inputs");
  expect(pending).not.toMatch(/Practice moment|Practice full pull|Clean pull|Practice opener/);
  expect(pending).toContain("Practice next");
  expect(pending).toContain('data-pricing="pending"');
  expect(pending).toContain("Session timeline");
  expect(pending).toContain("Damage by source");
  const html = render(profile);
  expect(html).not.toMatch(
    /All changes together|Your presses average|This run rolled|Same presses vs script|Your rolls|0 ± 0 DPS/,
  );
  expect(html).toContain("Script average");
  expect(html).toContain("How this was measured");
  expect(html).not.toMatch(/paired replays|standard error|Advisor agreement|margin on mean|percentile|Script seed|Slot [0-9]+/);
  const details = renderToStaticMarkup(
    <Measurements report={{ ...report, expectation, findings, inputLog: [], standIns: [] }} findings={findings} />,
  );
  expect(details).toContain("WF means Windfury");
  expect(html).toContain("Avg DPS");
  expect(details).toContain("100 fights");
  expect(details).toContain("95% margin on mean");
  expect(details).toContain("Script 10th–90th percentile");
  expect(html).toContain("Try again");
  expect(html).toContain("Repeat pull");
  expect(html).toContain(number(report.tally.dps, 1));
  expect(html).toContain(number(expectation.dps.mean, 1));
  expect(html).not.toContain("No execution loss assigned");
  const replay = render(
    profile,
    { ...report, replay: true },
    engine.analyze(report, { ...expectation, coachingSamples: 8, replay: true }),
  );
  expect(replay).toContain("Replay on trainer dice");
  expect(replay).toContain("Simulated timeline");
  expect(replay).toContain("cannot tell whether you died");
  expect(replay).not.toMatch(
    /Practice next|Script advantage|Testing script changes|Try another pull/,
  );
  expect(replay).toContain("Simulated damage by source");
  expect(replay).not.toContain("Your DPS");
  expect(replay).not.toContain("Repeat pull");
  const top = html.split("Session timeline")[0];
  expect(top).toContain("Key 7");
  expect(top).toContain("below 20% health");
  const derived = practiceWindows({ ...report, expectation }, findings);
  const execute = derived.find((f) => f.id === "cast.execute")!;
  expect(execute.evidence).toMatchObject({ habit: "missing", main: 1, yourCasts: 0 });
  const window = rangeLabel(execute.spans![0]);
  expect(execute.spans![0].start).toBeGreaterThanOrEqual(48);
  expect(html).toContain(window);
  expect(html).not.toMatch(/use_\d|whirlwind_mh|bloodthirst/);
  expect(details).toContain("Advisor agreement");
  expect(details).toContain("GCD casts");
  expect(html).toContain("denied presses");
  expect(html).toContain('data-slot="frame"');
  expect(html).toContain("ready at");
  expect(html).toContain("Bloodthirst cast at 6 s");
  expect(html).toContain("Bloodthirst denied at 6 s");
  expect(html).toContain("Execute ready");
  expect(html).toContain("Execute at " + window);
  const adaptive = mergedSummary.method === "adaptive";
  if (expectation.config) expect(adaptive).toBe(true);
  if (adaptive) {
    expect(details).toContain("32 paired fights");
    expect(details).toContain("one standard error");
    expect(html).not.toMatch(/Tested deviation|Skip Execute|Pause scripted decisions/);
    expect(top).not.toMatch(/0 casts vs |Replaying your inputs|Whole-fight script tests|±/);
    expect(top).toContain("About +");
    expect(top).toContain("Estimated gain");
    const rawExecute = findings.find((f) => f.id === "cast.execute")!;
    expect(rawExecute.dpsGap).toBeGreaterThan(0);
    const price = priceLabel(rawExecute.dpsGap!);
    expect(html.split("Damage by source")[1]).not.toContain(price);
  } else {
    expect(html).not.toMatch(/Standard script advantage|paired fights|casts on average/);
    expect(html).not.toContain("Replaying your inputs");
  }
  const choice: Finding = {
    id: "overpower",
    title: "Overpower or Execute",
    detail: "Overpower required Battle Stance first. Execute used the global cooldown at 28.050 s.",
    evidence: {
      ability: "Overpower",
      reviewOnly: 1,
      prerequisite: "Battle Stance",
      alternative: "Execute",
      unpriced: "These actions compete for one global cooldown.",
    },
    dpsGap: null,
    severity: "info",
    spans: [
      {
        ...execute.spans![0],
        start: 27 + 59 / 60,
        end: 28.05,
        ready: "Overpower",
        firstReady: null,
        readyRage: null,
        readySeconds: 0,
        idleSeconds: 4 / 60,
        askedAt: 27 + 59 / 60,
        ask: "Battle Stance, then Overpower",
        answeredAt: 28.05,
        answer: "Cast Execute",
        cost: "67 ms advised. No directly castable Overpower in this opening.",
      },
    ],
  };
  const reviewed = render(profile, report, [choice]);
  expect(reviewed).toContain("Other moments reviewed");
  expect(reviewed).toContain("Show details");
  expect(reviewed).not.toMatch(/67 ms advised|directly castable|Whole-fight script tests|Same-seed gain/);
  expect(reviewed).toContain("Execute unused");
  expect(reviewed).toContain("Practice full pull");
  const noExecute = render({ ...profile, binds: profile.binds.filter((b) => b.key !== "7") });
  expect(noExecute).toContain("no matching key");
  expect(noExecute).not.toContain("Key 7");
  expect(noExecute.split("Session timeline")[0]).not.toContain("below 20% health");
  expect(noExecute.split("Missing key bindings")[1]).toContain(window);
  if (adaptive)
    expect(noExecute.split("Damage by source")[1]).not.toContain(priceLabel(findings.find((f) => f.id === "cast.execute")!.dpsGap!));
  const mismatch = render(profile, report, findings, {
    ...expectation,
    config: { ...report.config, race: "Other" },
  });
  expect(mismatch).toContain("Setup mismatch");
  expect(mismatch).not.toContain("Practice next");
  expect(mismatch).not.toContain("DPS gap");
  const legacy = render(
    profile,
    { ...report, timeline: undefined, deniedByReason: { not_modeled: 1 } },
    [],
  );
  expect(legacy).toContain("not modeled × 1");
  expect(legacy).not.toContain("Melee contact");
  const silent = engine.createSession(cfg, 7, "manual");
  silent.start();
  silent.advance(60);
  const noInput = silent.finish();
  silent.dispose();
  const only = engine.analyze(noInput, { ...expectation, coachingSamples: 16 });
  expect(only.filter((f) => f.dpsGap !== null).map((f) => f.id)).toEqual(["no_input.1"]);
  const absent = render(profile, noInput, only);
  expect(absent).toContain("No presses for 60 s");
  expect(absent).not.toMatch(/No single fix|Within range/);
  expect(absent).toContain("No input at 0–60 s");
  expect(absent).toContain("Practice full pull");
  const pilot = engine.createSession(cfg, 21, "autopilot");
  pilot.start();
  pilot.advance(60);
  const script = pilot.finish();
  pilot.dispose();
  const demo = render(profile, script, engine.analyze(script, expectation));
  expect(demo).toContain("The script played this fight.");
  expect(demo).not.toContain("Practice next");
  expect(demo).toContain("Execute cast at");
});

it("anchors movement costs, preparation and stance recovery to actual moments from a manual pull", async () => {
  const { engine, profile } = await configuredEngine();
  const setup = createSetup(engine, profile, "?duration=60");
  const cfg = structuredClone(setup.current.config);
  cfg.session.autoPrepull = false;
  cfg.session.startingDistance = 10;
  cfg.rotation.prepull = true;
  cfg.rotation.startingRage = 0;
  const rehearsal = createRehearsal(engine);
  setup.apply(cfg);
  const lookup = setup.current.lookup;
  const session = rehearsal.record(engine.createSession(cfg, 7, "manual"), cfg, 7);
  expect(session.snapshot().phase).toBe("prepull");
  session.press("bloodrage");
  session.press("intercept");
  session.advance(2);
  const motion = (forward: number, facing = 0) =>
    session.motion!({ forward, turn: 0, strafe: 0, facing });
  motion(-1);
  session.advance(2);
  session.press("bloodthirst");
  session.advance(1);
  motion(1);
  session.advance(2);
  motion(0, Math.PI);
  session.advance(3);
  expect(session.snapshot()).toMatchObject({ inMelee: true, facingTarget: false });
  session.press("bloodthirst");
  motion(0);
  session.advance(1);
  expect(session.snapshot()).toMatchObject({ inMelee: true, facingTarget: true });
  expect(session.press("battle_stance").outcome).toBe("cast");
  for (let i = 0; i < 12; i++) {
    session.advance(1);
    session.press("bloodthirst");
  }
  session.advance(1);
  session.press("berserker_stance");
  session.advance(60);
  const report = session.finish();
  session.dispose();
  const expectation = engine.expectation(cfg, 32, 42);
  const initial = engine.analyze(report, expectation);
  const choices = (rows: Finding[]) =>
    rows.flatMap((finding) => (finding.spans ?? []).map((span) => ({ finding, span })));
  const picked = choices(initial).find((m) => m.finding.id === "movement.range")!;
  const findings = engine.analyze(report, { ...expectation, coachingSamples: 16 });
  const reordered = choices(findings).sort(
    (a, b) =>
      Number(a.finding.id === picked.finding.id) - Number(b.finding.id === picked.finding.id),
  );
  const updated = currentMark(reordered, picked);
  expect(reordered[0].finding.id).not.toBe(picked.finding.id);
  expect(updated.finding.id).toBe(picked.finding.id);
  expect(updated.span.start).toBeCloseTo(picked.span.start);
  expect(updated).not.toBe(picked);
  expect(currentMark([], picked)).toBe(picked);
  const app = {
    profile,
    lookup,
    equipped: equipment(profile),
    rehearsal,
    rehearse: () => true,
    setup,
    start() {},
    back() {},
    report: () => ({ ...report, expectation, findings: priced(engine, report, expectation, findings), inputLog: [], standIns: [] }),
  };
  const html = renderToStaticMarkup(<Results app={app} />);
  const keys = actionKeys(profile, lookup);
  const top = html.split("Session timeline")[0] + renderToStaticMarkup(
    <Practice loading={false} select={() => {}} keys={keys} timing={new Map(setup.opening().steps.map((step) =>
      [lookup(step.command)!.name, step.time]))}
      findings={coaching(findings, keys).filter((f) => ["movement.range", "stance.return", "opener"].includes(f.id))} />,
  );
  expect(top).toContain("Practice next");
  expect(top).toContain("Melee contact");
  expect(top).toContain("How this was measured");
  expect(top).not.toMatch(/Rage before pull|Out of range includes|swings blocked/);
  expect(html).toContain("Preparation from entering the yard");
  expect(top).toContain("View walk");
  expect(top).toContain("Key W");
  const remapped: Profile = {
    ...profile,
    binds: [
      { key: "W", command: "JUMP", slot: null, paged: false, origin: "bindings-file" },
      ...profile.binds.filter((b) => b.key !== "W" && b.command !== "MOVEFORWARD"),
    ],
  };
  const mouseKeys = actionKeys(remapped, lookup);
  const mouse = renderToStaticMarkup(<Practice loading={false} select={() => {}} keys={mouseKeys}
    findings={coaching(findings, mouseKeys).filter((f) => f.id === "movement.range")} />);
  expect(mouse).toContain("Both mouse buttons");
  expect(mouse).not.toContain("Key Both mouse buttons");
  expect(coaching(findings, keys).find((f) => f.id === "movement.facing")?.evidence.key).toBe("Right drag");
  expect([keys.get("turn"), keys.get("strafe")]).toEqual(["Q/E", "A/D"]);
  expect(top).toContain("Show details");
  expect(top).toContain("Key ⌘3");
  expect(top).toContain("Skipped preparation");
  const missing = findings.find((f) => f.id === "opener")!.evidence.missing;
  expect(missing).toBe("Berserker Rage, Battle Shout, Reckless Swings");
  expect(top).toContain(missing);
  expect(top).toContain("Berserker Rage G");
  expect(top).toContain("Times start when you enter the yard.");
  expect(top).not.toContain("DPS cost unknown");
  expect(html).not.toContain("Swing waiting");
  for (const id of ["movement.range", "movement.facing", "stance.return", "opener"]) {
    const row = findings.find((f) => f.id === id)!;
    const moment = row.spans![0];
    if (id !== "movement.facing") {
      expect(top).toContain(rangeLabel(moment));
      expect(top).not.toContain(moment.cost);
      if (id === "movement.range") expect(top).toContain("Auto attacks stopped while you were away");
    }
    if (id.startsWith("movement.")) {
      expect(row.evidence.blockedSeconds).toBeGreaterThan(0);
      if (id === "movement.facing" && row.evidence.trial) {
        expect(row.evidence.trial).toMatch(/fac|turn/i);
        expect(row.evidence.samples).toBe(16);
      } else {
        expect(row.dpsGap).toBeNull();
        expect(row.evidence).not.toHaveProperty("effect");
        if (id === "movement.range") expect(top).not.toContain("Replaying your inputs");
      }
    }
  }
  const replay = renderToStaticMarkup(
    <Results app={{ ...app, report: () => ({ ...app.report(), replay: true }) }} />,
  );
  expect(replay).not.toContain("Practice moment");
});

it.each([false, true])(
  "shows which action actually left the preparation queue when replaced=%s",
  async (replace) => {
    const { engine, cfg, profile, lookup } = await configuredEngine();
    cfg.session.autoPrepull = false;
    cfg.session.prepullRage = true;
    cfg.session.startingDistance = 15;
    cfg.session.queueWindowMs = 400;
    cfg.rotation.prepull = true;
    cfg.rotation.startingRage = 50;
    const session = engine.createSession(cfg, 7, "manual");
    session.press("berserker_rage");
    session.advance(1.25);
    expect(session.press("reckless_swings").outcome).toBe("queued");
    if (replace) expect(session.press("battle_shout").outcome).toBe("queued");
    session.advance(0.5);
    expect(session.press("intercept").outcome).toBe("cast");
    session.advance(60);
    const report = session.finish();
    session.dispose();
    const expectation = engine.expectation(cfg, 20, 42);
    const findings = engine.analyze(report, expectation);
    const app = {
      profile,
      lookup,
      equipped: equipment(profile),
      start() {},
      back() {},
      report: () => ({ ...report, expectation, findings, inputLog: [], standIns: [] }),
    };
    const html = renderToStaticMarkup(<Results app={app} />);
    expect(html).toContain("1.25 s Reckless Swings queued");
    expect(html).toContain(
      "1.5 s " + (replace ? "Battle Shout" : "Reckless Swings") + " cast from queue",
    );
    expect(html).not.toContain(
      "1.5 s " + (replace ? "Reckless Swings" : "Battle Shout") + " cast from queue",
    );
    const count = cooldowns(report.tally, expectation.perFight).find(
      (x) => x.name === "Reckless Swings",
    );
    expect(count?.own).toBe(replace ? 0 : 1);
    const skipped = String(findings.find((f) => f.id === "opener")?.evidence.missing);
    expect(skipped.includes("Reckless Swings")).toBe(replace);
  },
);

it("starts a fresh manual pull without retaining the previous report, seed or drill", async () => {
  const { engine, profile } = await configuredEngine();
  const app = createPractice(
    engine,
    profile,
    false,
    { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} },
    "?duration=20",
  );
  const finish = () => {
    expect(app.report()).toBeNull();
    expect(app.state()).toMatchObject({ phase: "prepull", t: 0, elapsed: 0 });
    expect(app.state().rehearsal).toBeUndefined();
    app.pressKey("X");
    app.pressKey("2");
    app.step(20);
    return app.report()!;
  };
  app.start("manual", 7);
  const original = finish();
  expect(original.seed).toBe(7);
  app.start("manual", original.seed);
  const same = finish();
  expect(same.tally).toEqual(original.tally);
  expect(same.presses).toEqual(original.presses);
  const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
  try {
    app.start("manual");
  } finally {
    random.mockRestore();
  }
  const fresh = finish();
  expect(fresh.mode).toBe("manual");
  expect(fresh.seed).not.toBe(original.seed);
  expect(fresh.config).toEqual(original.config);
  expect(fresh.expectation).toEqual(original.expectation);
});
