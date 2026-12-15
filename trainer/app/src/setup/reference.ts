import type { TrainerConfig, TrainerEngine } from "../../../contracts/engine";

export function referenceKey(config: TrainerConfig) {
  return JSON.stringify(config, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value,
  );
}

export function reference(engine: TrainerEngine, config: TrainerConfig, iterations = 5000) {
  return engine.expectation(config, iterations, 42);
}
