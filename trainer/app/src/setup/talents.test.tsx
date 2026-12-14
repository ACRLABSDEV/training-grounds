import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, it } from "vitest";
import init, * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import profileJson from "../../../profile/profile.json";
import type { Profile } from "../../../contracts/profile";
import type { TrainerConfig } from "../../../contracts/engine";
import { TooltipProvider } from "@/components/ui/tooltip";
import { wrap } from "../engine/wasmEngine";
import { createSetup } from "./config";
import { hasLayout, TalentTree } from "./TalentTree";
import { ranks, type Trees } from "./talents";

const profile = profileJson as Profile;
const engine = wrap(wasm);
let trees: Trees;
let initial: TrainerConfig;

beforeAll(async () => {
  const path = new URL("../../../engine-wasm/pkg/forever_trainer_engine_bg.wasm", import.meta.url);
  await init({ module_or_path: await readFile(path) });
  trees = engine.catalog().talentTrees!;
  initial = createSetup(engine, profile, "").defaults;
});

function render(talents: string) {
  if (!hasLayout(trees)) throw Error("Missing talent data");
  const build = ranks(talents, trees);
  const left = 51 - build.flat().reduce((a, b) => a + b, 0);
  const { trees: rules } = engine.talentPlan!(talents);
  return renderToStaticMarkup(
    <TooltipProvider>
      {trees.map((tree, i) => (
        <TalentTree key={tree.name} tree={tree} ranks={build[i]} rules={rules[i]} left={left} assign={() => {}} />
      ))}
    </TooltipProvider>,
  );
}

function buttons(html: string, label: string) {
  return (html.match(/<button [^>]+>/g) ?? []).filter((s) => s.includes(`aria-label="${label}`));
}

it("renders all links, summaries, simulation marks and no enabled plus at 51 points", () => {
  const html = render(initial.talents);
  expect(html.match(/data-talent="/g)).toHaveLength(53);
  expect(html.match(/data-effect="[^"]+"/g)).toHaveLength(53);
  expect(html.match(/data-model="modelled"/g)).toHaveLength(26);
  expect(html.match(/data-model="not modelled"/g)).toHaveLength(14);
  expect(html.match(/data-model="no effect on damage"/g)).toHaveLength(13);
  expect(html.match(/data-prerequisite=/g)).toHaveLength(8);
  expect(html).toContain('data-prerequisite="Death Wish" data-unlocks="Bloodthirst"');
  expect(html).toContain("30 Fury points and Death Wish 1/1");
  expect(buttons(html, "Increase ")).toHaveLength(53);
  expect(buttons(html, "Increase ").filter((s) => !s.includes("disabled="))).toHaveLength(0);
  expect(buttons(html, "Decrease Death Wish")[0]).toContain("disabled=");
  expect(buttons(html, "Decrease Flurry")[0]).not.toContain("disabled=");
});

it("permits the first row only, then unlocks Bloodthirst at 30 legal Fury points with Death Wish", () => {
  const empty = render("");
  expect(buttons(empty, "Increase ").filter((s) => !s.includes("disabled="))).toHaveLength(8);
  expect(buttons(empty, "Increase Bloodthirst")[0]).toContain("30 Fury");
  for (const before of ["", "-0505300451221001", "-05053004512200023"]) {
    expect(buttons(render(before), "Increase Bloodthirst")[0]).toContain("disabled=");
  }
  expect(buttons(render("-0505300451221002"), "Increase Bloodthirst")[0]).not.toContain("disabled=");
});

it("reports illegal imports without discarding their talents or disabling simulation", () => {
  const setup = createSetup(engine, profile, "");
  const odd = { ...initial, talents: "00000000000-000000000000000001" };
  setup.apply(odd);
  const warning = setup.current.plan!.warning!;
  expect(warning).toMatch(/not legal in the game.*Bloodthirst.*30 Fury.*Death Wish/);
  expect(setup.current.lookup("Bloodthirst")).toBeDefined();
  const session = engine.createSession(setup.current.config, 5, "autopilot");
  try {
    session.start();
    session.advance(180);
    const report = session.finish();
    expect(report.config.talents).toEqual(odd.talents);
    expect(report.warnings).toContain(warning);
    const expected = engine.expectation(report.config, 50, 5);
    expect(expected.perFight.sources.some((s) => s.source === "bloodthirst" && s.count > 0)).toBe(true);
    expect(engine.analyze(report, expected)).toBeInstanceOf(Array);
  } finally {
    session.dispose();
  }
  setup.apply(initial);
  expect(setup.current.plan?.warning).toBeNull();
});

it("matches all 53 simulation marks to observable effects, including practice-only ranks", () => {
  const special = ["twohandedWeaponSpecialization", "enrage", "improvedCharge", "lingeringRage", "improvedIntercept", "vanguard"];
  const dps = (talents: string, config = initial) => engine.expectation({ ...config, talents }, 100, 42).dps.mean;
  const empty = dps("");
  for (const [i, tree] of trees.entries()) {
    for (const talent of tree.talents) {
      if (special.includes(talent.fieldName!)) {
        expect(talent.model, talent.name).toBe("modelled");
        continue;
      }
      const code = "-".repeat(i) + "0".repeat(talent.order) + talent.maxRank;
      expect(dps(code) !== empty, talent.name).toBe(talent.model === "modelled");
    }
  }
  const twoHander = { ...initial, gear: [{ slot: "mainHand", id: 647, enchant: 0 }] };
  expect(dps("0000000003", twoHander)).toBeGreaterThan(dps("", twoHander));
  const explosive = { ...initial, consumables: { ...initial.consumables, sapper: true } };
  const triggersEnrage = (talents: string) => {
    const config = { ...explosive, talents };
    const command = engine.commands(config).find((cmd) => cmd.name === "Goblin Sapper Charge")!;
    const session = engine.createSession(config, 1, "manual");
    try {
      session.start();
      expect(session.press(command.id).outcome).toBe("cast");
      return session.snapshot().auras.some((aura) => aura.name === "Enrage");
    } finally {
      session.dispose();
    }
  };
  expect(triggersEnrage("")).toBe(false);
  expect(triggersEnrage("-00000005")).toBe(true);
  const intercept = (talents: string) => engine.commands({ ...initial, talents }).find((cmd) => cmd.id === "intercept")?.cooldown;
  expect(intercept("")).toBe(30);
  expect(intercept("-000000000000002")).toBe(20);
  const opening = (talents: string, keys: string[], time = 0) => {
    const session = engine.createSession({ ...initial, talents }, 1, "manual");
    try {
      keys.forEach((key) => session.press(key));
      if (time) session.advance(time);
      return session.snapshot().rage;
    } finally {
      session.dispose();
    }
  };
  expect(opening("", ["battle_stance", "charge"])).toBe(15);
  expect(opening("0002", ["battle_stance", "charge"])).toBe(21);
  expect(opening("", ["defensive_stance", "charge"])).toBe(0);
  expect(opening("--000000000001", ["defensive_stance", "charge"])).toBe(15);
  expect(opening("-000000000002", ["berserker_rage"], 5)).toBe(7);
  expect(opening("-005000000002", ["berserker_rage"], 5)).toBe(10);
});
