import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, expect, it, vi } from "vitest";
import { ENGINE_ABI, type MotionInput, type TrainerConfig, type TrainerEngine } from "../../../contracts/engine";
import { loadEngine, wrap } from "./wasmEngine";

let engine: TrainerEngine;
let raw: Parameters<typeof wrap>[0];

beforeAll(async () => {
  const dir = process.env.TRAINER_TEST_ENGINE ?? process.env.TRAINER_WASM_DIR;
  const url = dir
    ? pathToFileURL(resolve(dir, "forever_trainer_engine.js"))
    : new URL("../../../engine-wasm/pkg/forever_trainer_engine.js", import.meta.url);
  const wasm = await import(url.href);
  await wasm.default({
    module_or_path: await readFile(new URL("forever_trainer_engine_bg.wasm", url)),
  });
  expect(wasm.engine_abi()).toBe(ENGINE_ABI);
  raw = wasm;
  engine = wrap(wasm);
});

it("rejects incompatible modules and incomplete session bindings", () => {
  expect(() => wrap({ ...raw, engine_abi: () => ENGINE_ABI + 1 })).toThrow(/versions differ/);
  for (const method of ["motion", "press_at"]) {
    class Incomplete extends raw.Session {}
    Object.defineProperty(Incomplete.prototype, method, { value: undefined });
    expect(() => wrap({ ...raw, Session: Incomplete })).toThrow(/versions differ/);
  }
});

it("refuses the transitional ABI 4 package outside development", () => {
  const old = { ...raw, engine_abi: undefined };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    vi.stubEnv("DEV", false);
    expect(() => wrap(old)).toThrow(/versions differ/);
    expect(() => wrap({ ...old, engine_abi: () => 4 })).toThrow(/versions differ/);
    expect(warn).not.toHaveBeenCalled();
    vi.stubEnv("DEV", true);
    expect(wrap(old).version()).toBe(engine.version());
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ABI 4"));
  } finally {
    warn.mockRestore();
    vi.unstubAllEnvs();
  }
});

it("keeps held axes and same-frame turns on the live session clock", () => {
  const config = engine.defaultConfig("Troll");
  config.encounter.duration = 10;
  config.encounter.variation = 0;
  config.encounter.events = [{ id: "contact", kind: "marker", trigger: { kind: "time", at: 0 } }];
  const session = engine.createSession(config, 42, "manual");
  const neutral = { forward: 0, strafe: 0, turn: 0 };
  try {
    expect(session.motion).toBeTypeOf("function");
    session.motion!({ ...neutral, forward: 1 });
    expect(session.advance(1).some(e => e.kind === "damage")).toBe(false);
    expect(session.snapshot().distance).toBeCloseTo(8);
    const events = session.advance(0.6);
    const contact = events.find(e => e.kind === "marker" && e.id === "contact");
    expect(contact?.t).toBe(0);
    expect(contact?.elapsed).toBeCloseTo(10 / 7);
    const frame = session.snapshot();
    expect(frame.started).toBe(true);
    expect(frame.elapsed).toBeCloseTo(1.6);
    expect(frame.t).toBeCloseTo(1.6 - 10 / 7);
    expect(frame.actors?.find(a => a.id === "player")?.position.z).toBeCloseTo(3.8);
    session.motion!({ ...neutral, facing: Math.PI });
    expect(session.press("bloodthirst").reason).toBe("wrong_facing");
    expect(session.advance(0)).toContainEqual(expect.objectContaining({
      kind: "denied", reason: "wrong_facing", elapsed: frame.elapsed,
    }));
    expect(session.advance(0)).toEqual([]);
    session.motion!({ ...neutral, facing: 0 });
    expect(session.snapshot().facingTarget).toBe(true);
    session.advance(10);
    const report = session.finish();
    expect(report.config).toEqual(config);
    expect(report.timeline?.movement?.some(sample => sample.t < 0 && sample.input.forward === 1)).toBe(true);
    const expected = engine.expectation(config, 3, 42);
    expect(expected.config).toEqual(config);
    expect(engine.analyze(report, expected).some(f => f.id === "idle")).toBe(true);
  } finally {
    session.dispose();
  }
});

it("keeps the intermediate motion view exact and feature-detects earlier ABI 5 builds", () => {
  const config = engine.defaultConfig("Troll");
  class EarlierSession extends raw.Session {}
  Object.defineProperty(EarlierSession.prototype, "motion_frame", { value: undefined });
  const old = wrap({ ...raw, Session: EarlierSession }).createSession(config, 42, "manual");
  const current = engine.createSession(config, 42, "manual");
  try {
    expect(old.motionFrame).toBeUndefined();
    expect(typeof current.motionFrame).toBe(typeof raw.Session.prototype.motion_frame);
    for (const dt of [0.125, 0.75, 0.625, 0.15]) {
      for (const session of [old, current]) session.motion!({ forward: 1, strafe: 0, turn: 0 });
      expect(current.advance(dt, true)).toEqual(old.advance(dt));
      const { commands, ...state } = old.snapshot();
      expect(Object.keys(commands).length).toBeGreaterThan(0);
      if (current.motionFrame) expect(current.motionFrame()).toEqual(state);
      expect(current.snapshot()).toEqual({ ...state, commands });
    }
    expect(current.finish()).toEqual(old.finish());
  } finally {
    current.dispose();
    old.dispose();
  }
});

it("preserves the selected ground point across preparation and combat", () => {
  const config = engine.defaultConfig("Troll");
  const session = engine.createSession(config, 42, "manual");
  try {
    const point = { x: -1.25, z: 0.25 };
    expect(session.pressAt).toBeTypeOf("function");
    expect(() => session.pressAt!("thorium_grenade", { ...point, x: NaN })).toThrow(/finite/);
    expect(session.pressAt!("thorium_grenade", { ...point, z: -60 })).toMatchObject({
      outcome: "denied", reason: "out_of_range", ground: { ...point, z: -60 },
    });
    expect(session.pressAt!("thorium_grenade", point)).toMatchObject({ outcome: "cast", ground: point });
    session.advance(1.5);
    const report = session.finish();
    expect(report.timeline?.prepPresses?.at(-1)?.ground).toEqual({ ...point, z: -60 });
    expect(report.presses[0]?.ground).toEqual(point);
  } finally {
    session.dispose();
  }
});

it("passes the same exact press times to immediate and background coaching", () => {
  const analyze = vi.fn(raw.analyze);
  const live = wrap({ ...raw, analyze });
  const config = live.defaultConfig("Troll");
  config.encounter.duration = 10;
  config.encounter.variation = 0;
  const session = live.createSession(config, 42, "manual");
  try {
    session.start();
    session.advance(0.1 + 0.2);
    session.press("bloodrage");
    session.advance(10);
    const report = session.finish();
    const expected = live.expectation(config, 1, 42);
    const annotated = structuredClone(report);
    annotated.timeline!.history ??= [{ id: 1, t: annotated.presses[0].t, command: "bloodrage", kind: "press" }];
    annotated.presses[0].route = { source: "key", stance: "berserker", key: "1", sequence: 1, step: 1 };
    const times = report.presses.map(p => String(p.t));
    expect(times).toContain("0.30000000000000004");
    const instant = live.analyze(annotated, expected);
    expect(JSON.parse(analyze.mock.calls[0][0]).timeline.history).toBeUndefined();
    expect(annotated.timeline!.history!.length).toBeGreaterThan(0);
    expect(JSON.parse(analyze.mock.calls[0][1]).pressClock).toEqual(times);
    expect(expected.pressClock).toBeUndefined();
    expect(live.analyze(report, { ...expected, pressClock: times })).toEqual(instant);
    live.analyze({ ...report, replay: true }, expected);
    expect(JSON.parse(analyze.mock.calls[2][1]).pressClock).toBeUndefined();
  } finally {
    session.dispose();
  }
});

it("prices successive Death Wish and Hamstring presses on the same recorded seed in both analysis paths", async () => {
  const source = new URL("../../../engine-wasm/src/analysis/recorded-test.json", import.meta.url);
  const { config, seed, pull, inputs }: {
    config: TrainerConfig;
    seed: number;
    pull: string;
    inputs: [string, string | MotionInput][];
  } = JSON.parse(await readFile(source, "utf8"));
  const run = (...inserts: [number, string][]) => {
    const session = engine.createSession(config, seed, "manual");
    try {
      const actions = [...inputs];
      for (const [at, command] of inserts) actions.push([String(at), command]);
      actions.sort(([a], [b]) => Number(a) - Number(b));
      let last = -Number(pull);
      session.advance(0);
      for (const [time, input] of actions) {
        session.advance(Number(time) - last);
        last = Number(time);
        if (typeof input === "string") session.press(input);
        else session.motion!(input);
      }
      session.advance(config.encounter.duration - last);
      return session.finish();
    } finally {
      session.dispose();
    }
  };
  const before = run();
  const expected = engine.expectation(config, 1, seed);
  const quick = engine.analyze(before, expected)[0];
  const settled = engine.analyze(before, {
    ...expected, pressClock: before.presses.map(p => String(p.t)), coachingSamples: 48,
  })[0];
  expect(quick.id).toBe("cast.death_wish");
  expect(quick.evidence.method).toBe("recorded");
  expect(quick.evidence.testedAt).toBeCloseTo(5.6, 7);
  const legacy = structuredClone(before);
  legacy.presses.unshift({
    command: "rapid_regeneration", outcome: "denied", reason: "not_modeled",
    clientOnly: true, t: before.presses[0].t,
  });
  legacy.deniedByReason.not_modeled = (before.deniedByReason.not_modeled ?? 0) + 1;
  const preserved = engine.analyze(legacy, expected).find(f => f.id === quick.id);
  expect(preserved?.evidence.reproducedDps).toBeCloseTo(before.tally.dps, 6);
  expect(preserved?.evidence.testedAt).toBe(quick.evidence.testedAt);
  expect(preserved?.evidence.effect).toBe(quick.evidence.effect);
  const first: [number, string] = [Number(quick.evidence.testedAt), "death_wish"];
  const after = run(first);
  expect(before.tally.dps).toBeCloseTo(597.018122489009, 6);
  expect(after.tally.dps).toBeCloseTo(705.5211848738816, 6);
  for (const finding of [quick, settled]) {
    expect(finding.id).toBe(quick.id);
    expect(finding.evidence.method).toBe("recorded");
    expect(finding.evidence.effect).toBeCloseTo(after.tally.dps - before.tally.dps, 6);
    expect(finding.dpsGap).toBeCloseTo(after.tally.dps - before.tally.dps, 6);
    expect(finding.evidence.samples).toBeUndefined();
    expect(finding.evidence.standardError).toBeUndefined();
  }
  const followUp = engine.analyze(after, expected);
  expect(followUp.some(f => f.id === quick.id)).toBe(false);
  const second = followUp[0];
  expect(second.evidence.command).toBe("hamstring");
  expect(second.evidence.testedAt).toBeCloseTo(16.2, 7);
  const again = run(first, [Number(second.evidence.testedAt), String(second.evidence.command)]);
  expect(again.tally.dps).toBeCloseTo(755.440657533616, 6);
  const background = engine.analyze(after, {
    ...expected, pressClock: after.presses.map(p => String(p.t)), coachingSamples: 48,
  });
  for (const finding of [second, background[0]]) {
    expect(finding.evidence.method).toBe("recorded");
    expect(finding.evidence.command).toBe("hamstring");
    expect(finding.evidence.effect).toBeCloseTo(again.tally.dps - after.tally.dps, 6);
    expect(finding.dpsGap).toBeCloseTo(again.tally.dps - after.tally.dps, 6);
  }
});

it.each([[0, 3.5], [3.5, 3.5], [4.5, 4.5], [8, 8], [25, 25], [100, 100]])(
  "places a %d-yard start at %d yards and reproduces the script from that position",
  (requested, placed) => {
    const config = engine.defaultConfig("Troll");
    config.session.startingDistance = requested;
    config.encounter.duration = 10;
    config.encounter.variation = 0;
    config.rotation.prepull = false;
    const script = engine.createSession(config, 42, "autopilot");
    try {
      const frame = script.snapshot();
      expect(frame.distance).toBe(placed);
      expect(frame.actors?.find(a => a.id === "player")?.position.z).toBe(placed);
      script.advance(30);
      expect(script.snapshot().finished).toBe(true);
      const report = script.finish();
      expect(engine.expectation(config, 1, 42).dps.mean).toBe(report.tally.dps);
    } finally {
      script.dispose();
    }
  },
);

it("applies the same numeric bounds on every entry point", () => {
  const config = engine.defaultConfig("Troll");
  config.encounter.variation = 0;
  config.encounter.duration = 601;
  expect(() => engine.commands(config)).toThrow(/1 to 600/);
  expect(() => engine.createSession(config, 42, "manual")).toThrow(/1 to 600/);
  expect(() => engine.expectation(config, 1, 42)).toThrow(/1 to 600/);
});

it("raises a recoverable error when the engine package is missing", async () => {
  vi.stubGlobal("document", { baseURI: new URL("./absent/", import.meta.url).href });
  try {
    await expect(loadEngine()).rejects.toThrow(/Reload the trainer/);
  } finally {
    vi.unstubAllGlobals();
  }
});
