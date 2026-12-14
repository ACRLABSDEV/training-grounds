import type { TrainerEngine } from "../../../contracts/engine";
import { mockEngine } from "./mockEngine";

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
  advance(seconds: number): string;
  press(command: string): string;
  snapshot(): string;
  advise(): string | undefined;
  finish(): string;
  free(): void;
}

export function wrap(wasm: {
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
  return {
    version: () => wasm.engine_version(),
    defaultConfig: (race) => read(wasm.default_config(race)),
    describeConfig: () => read(wasm.describe_config()),
    commands: (config) => read(wasm.commands(json(config))),
    expectation: (config, iterations, seed) =>
      read(wasm.expectation(json(config), iterations, seed)),
    analyze: (report, expectation) => read(wasm.analyze(json(report), json(expectation))),
    catalog: () => read(wasm.catalog()),
    talentPlan: wasm.talent_plan && ((code) => read(wasm.talent_plan!(code))),
    createSession(config, seed, mode) {
      const session = new wasm.Session(json(config), seed, mode);
      return {
        start: () => session.start(),
        advance: (seconds) => read(session.advance(seconds)),
        press: (command) => read(session.press(command)),
        snapshot: () => read(session.snapshot()),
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
  } catch {
    return mockEngine;
  }
}
