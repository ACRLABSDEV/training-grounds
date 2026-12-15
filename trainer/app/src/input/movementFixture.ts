import { resolve } from "node:path";
import type { TrainerEngine } from "../../../contracts/engine";

export const enginePackage = resolve(
  process.env.TRAINER_TEST_ENGINE ?? process.env.TRAINER_WASM_DIR ?? "../engine-wasm/pkg",
  "forever_trainer_engine",
);

export function atPull(engine: TrainerEngine): TrainerEngine {
  return {
    ...engine,
    createSession(config, seed, mode) {
      const session = engine.createSession(config, seed, mode);
      session.start();
      return session;
    },
  };
}
