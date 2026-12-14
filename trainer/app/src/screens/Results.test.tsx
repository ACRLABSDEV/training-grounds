import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import profileJson from "../../../profile/profile.json";
import init, * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import { wrap } from "../engine/wasmEngine";
import { commandLookup, equipment } from "../input/macros";
import { actionKeys, mergeTrials, number, priceLabel, rangeLabel } from "./compare";
import { Results } from "./Results";

it("coaches with playable keys and timing before the source table, including a stance weave", async () => {
  await init({
    module_or_path: await readFile(
      new URL("../../../engine-wasm/pkg/forever_trainer_engine_bg.wasm", import.meta.url),
    ),
  });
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
  const keys = actionKeys(profile, lookup);
  expect(keys.get("Battle Stance")).toBe("3");
  expect(keys.get("Overpower")).toBe("3 → 3 → ⌘3");
  expect(keys.get("Rend")).toBe("6 → 6 → ⌘3");
  expect(keys.get("Bloodthirst")).toBe("5");
  expect(keys.get("Heroic Strike")).toBe("Wheel up");
  expect(keys.get("Reckless Swings")).toBe("1");
  expect(keys.get("Death Wish")).toBe("-");
  expect(keys.get("Berserking")).toBe("0");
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
      "sum",
      "mean",
      "joint",
      "jointError",
      "p10",
      "p90",
      "roll",
      "interaction",
      "remaining",
    ])
      if (key in v) expect(f.evidence[key]).toBeCloseTo(Number(v[key]), 6);
  }
  const render = (profile: Profile, result = report, actions = findings) =>
    renderToStaticMarkup(
      <Results
        app={{
          profile,
          lookup,
          equipped: equipment(profile),
          start() {},
          back() {},
          report: () => ({ ...result, expectation, findings: actions, inputLog: [], standIns: [] }),
        }}
      />,
    );
  const pending = render(profile, report, quick);
  expect(pending).toContain("Replaying your presses");
  expect(pending).toContain("Session timeline");
  expect(pending).toContain("Damage by source");
  const html = render(profile);
  expect(html).toContain("All changes together");
  expect(html).toContain("Your presses average");
  expect(html).toContain("32 paired fights");
  expect(html).not.toContain("No execution loss assigned");
  const replay = render(
    profile,
    { ...report, replay: true },
    engine.analyze(report, { ...expectation, coachingSamples: 8, replay: true }),
  );
  expect(replay).toContain("Replay on trainer dice");
  expect(replay).toContain("Simulated timeline");
  expect(replay).toContain("cannot tell whether you died");
  expect(html).toContain("casts on average after this change");
  expect(replay).toContain("Simulated damage by source");
  expect(replay).not.toContain("Your DPS");
  const top = html.split("Session timeline")[0];
  expect(top).toContain("Key 7");
  expect(top).toContain("Below 20% health");
  const execute = findings.find((f) => f.id === "cast.execute")!;
  const window = rangeLabel(execute.spans![0]);
  expect(execute.spans![0].start).toBeGreaterThanOrEqual(48);
  expect(top).toContain(window);
  expect(html).not.toMatch(/use_\d|whirlwind_mh|bloodthirst/);
  expect(html).toContain("Advisor agreement");
  expect(html).toContain("GCD casts");
  expect(html).toContain("denied presses");
  expect(html).toContain('data-slot="frame"');
  expect(html).toContain("First available");
  expect(html).toContain("Bloodthirst cast at 6 s");
  expect(html).toContain("Bloodthirst denied at 6 s");
  expect(html).toContain("Execute ready");
  expect(html).toContain("Execute at " + window);
  const price = priceLabel(execute.dpsGap!);
  expect(top).toContain(
    number(execute.dpsGap!, 1) + " ± " + number(Number(execute.evidence.standardError), 1) + " DPS",
  );
  expect(html.split("Damage by source")[1]).toContain(price);
  const noExecute = render({ ...profile, binds: profile.binds.filter((b) => b.key !== "7") });
  expect(noExecute).toContain("no matching key");
  expect(noExecute).not.toContain("Key 7");
  expect(noExecute.split("Session timeline")[0]).not.toContain("Below 20% health");
  expect(noExecute.split("Missing key bindings")[1]).toContain(window);
  expect(noExecute.split("Damage by source")[1]).toContain(price);
  const silent = engine.createSession(cfg, 7, "manual");
  silent.start();
  silent.advance(60);
  const noInput = silent.finish();
  silent.dispose();
  const only = engine.analyze(noInput, { ...expectation, coachingSamples: 16 });
  expect(only.filter((f) => f.dpsGap !== null).map((f) => f.id)).toEqual(["no_input.1"]);
  const absent = render(profile, noInput, only);
  expect(absent).toContain("No input from 0.0 s to the end");
  expect(absent).toContain("No input at 0–60 s");
  expect(absent).toContain("follow the advisor");
  const pilot = engine.createSession(cfg, 21, "autopilot");
  pilot.start();
  pilot.advance(60);
  const script = pilot.finish();
  pilot.dispose();
  const demo = render(profile, script, engine.analyze(script, expectation));
  expect(demo).toContain("Script run. Variation is unpriced.");
  expect(demo).not.toContain("Practice next");
  expect(demo).toContain("Execute cast at");
});
