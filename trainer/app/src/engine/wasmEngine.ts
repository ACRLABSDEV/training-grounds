import { ENGINE_ABI, type TrainerEngine } from "../../../contracts/engine";

const json = JSON.stringify;
const read = JSON.parse;

export async function wasmEngine(): Promise<TrainerEngine> {
  const path = new URL("./engine/forever_trainer_engine.js", document.baseURI).href;
  const wasm = await import(/* @vite-ignore */ path);
  await wasm.default();
  return wrap(wasm);
}

interface RawSession {
  start(): void;
  motion?(input: string): void;
  advance(seconds: number): string;
  press(command: string): string;
  press_at?(command: string, x: number, z: number): string;
  snapshot(): string;
  motion_frame?(): string;
  advise(): string | undefined;
  finish(): string;
  free(): void;
}

export function wrap(wasm: {
  engine_abi?(): number;
  engine_version(): string;
  default_config(race: string): string;
  describe_config(): string;
  commands(config: string): string;
  expectation(config: string, iterations: number, seed: number): string;
  analyze(report: string, expectation: string): string;
  catalog(): string;
  talent_plan?(code: string): string;
  Session: new (config: string, seed: number, mode: string) => RawSession;
}): TrainerEngine {
  const abi = wasm.engine_abi?.() ?? 4;
  if (abi === 4 && import.meta.env?.DEV)
    console.warn("Stale engine ABI 4 loaded for development. Live movement requires ABI 5.");
  else if (
    abi !== ENGINE_ABI ||
    typeof wasm.Session?.prototype?.motion !== "function" ||
    typeof wasm.Session?.prototype?.press_at !== "function"
  ) throw Error("The combat engine and trainer versions differ.");
  return {
    version: () => wasm.engine_version(),
    defaultConfig: (race) => read(wasm.default_config(race)),
    describeConfig: () => read(wasm.describe_config()),
    commands: (config) => read(wasm.commands(json(config))),
    expectation: (config, iterations, seed) =>
      read(wasm.expectation(json(config), iterations, seed)),
    analyze(report, expectation) {
      const input = report.replay || expectation.replay || expectation.pressClock
        ? expectation
        : { ...expectation, pressClock: report.presses.map(press => String(press.t)) };
      const data = report.timeline?.history
        ? { ...report, timeline: { ...report.timeline, history: undefined } }
        : report;
      return read(wasm.analyze(json(data), json(input)));
    },
    catalog: () => read(wasm.catalog()),
    talentPlan: wasm.talent_plan && ((code) => read(wasm.talent_plan!(code))),
    createSession(config, seed, mode) {
      const session = new wasm.Session(json(config), seed, mode);
      return {
        start: () => session.start(),
        motion: session.motion && ((input) => session.motion!(json(input))),
        advance(seconds) {
          const events = session.advance(seconds);
          return events === "[]" ? [] : read(events);
        },
        press: (command) => read(session.press(command)),
        pressAt: session.press_at && ((command, point) => read(session.press_at!(command, point.x, point.z))),
        snapshot: () => read(session.snapshot()),
        motionFrame: session.motion_frame && (() => read(session.motion_frame!())),
        advise: () => session.advise() ?? null,
        finish: () => read(session.finish()),
        dispose: () => session.free(),
      };
    },
  };
}

export async function loadEngine() {
  try {
    const engine = await wasmEngine();
    engine.version();
    return engine;
  } catch (cause) {
    throw Error("The live combat engine is missing or out of date. Reload the trainer. If this continues, reinstall the matching trainer and engine together.", { cause });
  }
}
