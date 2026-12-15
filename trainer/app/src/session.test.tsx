import { readFileSync, existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { createPractice } from "./controller";
import { mockEngine } from "./engine/mockEngine";
import { wrap } from "./engine/wasmEngine";
import { enginePackage as pkg } from "./input/movementFixture";
import { Start } from "./screens/Start";
import { Results } from "./screens/Results";
import type { Profile } from "../../contracts/profile";
import type { TrainerEngine } from "../../contracts/engine";

const sample: Profile = JSON.parse(readFileSync("public/profile/profile.sample.json", "utf8"));
const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };

function exercise(engine: TrainerEngine, profile: Profile) {
  const app = createPractice(engine, profile, profile === sample, scene, "?duration=20");
  const setup = renderToStaticMarkup(<Start app={app} />);
  for (const n of [...profile.assumptions, ...profile.gaps]) {
    expect(setup).toContain(
      n.text.replaceAll("'", "&#x27;").replaceAll('"', "&quot;").replaceAll("& ", "&amp; "),
    );
  }
  app.start("autopilot", 42);
  expect(app.state().phase).toBe("countdown");
  app.fastForward(7);
  expect(app.state().phase).toBe("fight");
  app.fastForward(20 - app.state().t!);
  expect(app.state().phase).toBe("results");
  expect(renderToStaticMarkup(<Results app={app} />)).toContain("Session results");
  app.back();
  app.start("manual", 43);
  app.fastForward(2);
  if (engine !== mockEngine) {
    expect(app.state()).toMatchObject({ phase: "prepull", elapsed: 2, t: 0, rage: 0, distance: 15, damage: 0 });
    app.pressKey("X");
    app.pressKey("2");
    expect(app.state()).toMatchObject({ phase: "fight", t: 0, travel: { kind: "intercept" } });
    app.step(0.5);
    app.pressKey("SHIFT-1");
  }
  app.pressKey("5");
  app.pressKey("MOUSEWHEELUP");
  app.pressKey("F");
  app.fastForward(3);
  app.pressKey("3");
  app.pressKey("3");
  app.pressKey("META-3");
  app.fastForward(20 - app.state().t!);
  const report = app.report()!;
  expect(report.inputLog.join("\n")).toMatch(/Bloodthirst[\s\S]*Heroic Strike[\s\S]*Pummel[\s\S]*Battle Stance[\s\S]*Overpower/);
  if (engine === mockEngine) {
    expect(report.inputLog.join("\n")).toMatch(/Pummel · not modeled[\s\S]*Skipped \/equipslot/);
    expect(report.presses.find((x) => x.command === "Pummel")).toMatchObject({
      outcome: "denied", reason: "not_modeled",
    });
    expect(renderToStaticMarkup(<Results app={app} />)).toContain("not modeled × 1");
  } else {
    expect(report.timeline?.pullAt).toBe(2);
    expect(report.timeline?.prepPresses?.map((press) => press.command)).toEqual(["bloodrage"]);
    expect(report.presses[0]).toMatchObject({ command: "intercept", t: 0 });
    expect(report.presses.find((press) => press.command === "pummel")).toBeDefined();
    expect(report.inputLog.join("\n")).not.toMatch(/Pummel · not modeled|Skipped \/equipslot/);
    expect(report.expectation).toEqual(app.setup.expectation(report.config));
  }
  return report;
}

it("routes real number, wheel and modifier binds through the sample, re-pages OPweave, and records unsupported lines", () => {
  exercise(mockEngine, sample);
});

const imported: Profile = existsSync("../profile/profile.json")
  ? JSON.parse(readFileSync("../profile/profile.json", "utf8"))
  : sample;
const available =
  existsSync(pkg + ".js") && readFileSync(pkg + ".js", "utf8").includes("engine_version");
it.skipIf(!available)(
  "integrates the sibling WebAssembly build with the current profile, sessions and results",
  async () => {
    const wasm = await import(/* @vite-ignore */ pkg + ".js");
    wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const report = exercise(wrap(wasm), imported);
    expect(report.tally.damage).toBeGreaterThan(0);
    expect(report.expectation.dps.mean).toBeGreaterThan(0);
    expect(report.tally.seconds).toBe(20);
    expect(report.findings.length).toBeGreaterThan(0);
  },
);

it.skipIf(!available)(
  "plays a full default practice length and enters execute before closing",
  async () => {
    const wasm = await import(/* @vite-ignore */ pkg + ".js");
    wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const engine = wrap(wasm);
    const app = createPractice(engine, imported, imported === sample, scene, "");
    app.start("autopilot", 76);
    app.step(3.6);
    expect(app.state()).toMatchObject({ phase: "fight", t: 0, elapsed: 3.6 });
    app.fastForward(90);
    expect(app.state()).toMatchObject({ phase: "fight", targetHealthPct: 0.5, inExecute: false });
    app.fastForward(88);
    expect(app.state().inExecute).toBe(true);
    app.fastForward(2);
    const report = app.report()!;
    expect(report.tally.seconds).toBe(180);
    expect(report.expectation).toMatchObject({ iterations: 5000, seed: 42 });
    expect(report.tally.damage).toBeGreaterThan(0);
    expect(report.standIns).not.toContain("stand-in engine");
  },
);
