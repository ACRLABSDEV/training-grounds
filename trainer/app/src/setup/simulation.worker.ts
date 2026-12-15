import type { Expectation, TrainerConfig } from "../../../contracts/engine";
import { wrap } from "../engine/wasmEngine";
import { loadCatalog, type GearCatalog } from "./catalog";
import { reference } from "./reference";

export type Job = { url: string } & ({ config: TrainerConfig } | { race: string });
export type Reply<T extends GearCatalog | Expectation> = { result: T } | { error: string };

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const wasm = await import(data.url);
    await wasm.default();
    const engine = wrap(wasm);
    const result = "config" in data
      ? reference(engine, data.config)
      : loadCatalog(engine, data.race);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
