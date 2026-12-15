import type { Expectation, TrainerConfig, TrainerEngine } from "../../../contracts/engine";
import type { GearCatalog } from "./catalog";
import type { Job, Reply } from "./simulation.worker";
import { reference, referenceKey } from "./reference";

export function run<T extends GearCatalog | Expectation>(
  request: { config: TrainerConfig } | { race: string },
  complete: (reply: Reply<T>) => void,
) {
  let worker: Worker | undefined;
  let watchdog: ReturnType<typeof setTimeout>;
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    clearTimeout(watchdog);
    worker?.terminate();
  }
  function finish(reply: Reply<T>) {
    if (stopped) return;
    stop();
    complete(reply);
  }
  const timer = setTimeout(() => {
    try {
      worker = new Worker(new URL("./simulation.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<Reply<T>>) => finish(data);
      worker.onerror = (event) => finish({ error: event.message || "Could not start the simulator." });
      watchdog = setTimeout(() => finish({ error: "The simulator took more than a minute. Try again or shorten the fight." }), 60_000);
      const url = new URL("./engine/forever_trainer_engine.js", document.baseURI).href;
      worker.postMessage({ url, ...request } satisfies Job);
    } catch (error) {
      finish({ error: String(error) });
    }
  }, "config" in request ? 150 : 0);
  return stop;
}

type Listener = (reply: Reply<Expectation>) => void;
type JobState = { listeners: Set<Listener>; stop: () => void };

export function createEstimates(engine: TrainerEngine, supported: boolean) {
  const estimates = new Map<string, Expectation>();
  const jobs = new Map<string, JobState>();
  let launch: string | undefined;

  function schedule(config: TrainerConfig, key: string) {
    const pending = jobs.get(key);
    if (pending) return pending;
    const listeners = new Set<Listener>();
    const stop = run<Expectation>({ config }, (reply) => {
      jobs.delete(key);
      if ("result" in reply) estimates.set(key, reply.result);
      for (const listener of listeners) listener(reply);
    });
    const job = { listeners, stop };
    jobs.set(key, job);
    return job;
  }

  function cancelIdle(key: string) {
    const job = jobs.get(key);
    if (!job || key === launch || job.listeners.size) return;
    job.stop();
    jobs.delete(key);
  }

  return {
    estimates,
    preview(config: TrainerConfig, key: string, listener: Listener) {
      const job = schedule(config, key);
      job.listeners.add(listener);
      return () => {
        job.listeners.delete(listener);
        cancelIdle(key);
      };
    },
    prime(config: TrainerConfig) {
      if (!supported || typeof Worker === "undefined" || typeof document === "undefined") return;
      const previous = launch;
      launch = referenceKey(config);
      if (previous) cancelIdle(previous);
      if (!estimates.has(launch)) schedule(config, launch);
    },
    expectation(config: TrainerConfig) {
      const key = referenceKey(config);
      const cached = estimates.get(key);
      if (cached) return cached;
      const result = reference(engine, config, supported ? 5000 : 32);
      estimates.set(key, result);
      const pending = jobs.get(key);
      if (pending) {
        pending.stop();
        jobs.delete(key);
        for (const listener of pending.listeners) listener({ result });
      }
      return result;
    },
  };
}
