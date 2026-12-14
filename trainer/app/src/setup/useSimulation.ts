import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Expectation, TrainerConfig } from "../../../contracts/engine";
import type { App } from "../controller";
import type { GearCatalog } from "./catalog";
import type { Job, Reply } from "./simulation.worker";

function run<T extends GearCatalog | Expectation>(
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

export function useCatalog(race: string) {
  const [reply, setReply] = useState<Reply<GearCatalog>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => run<GearCatalog>({ race }, setReply), [attempt, race]);
  return {
    catalog: reply && "result" in reply ? reply.result : undefined,
    error: reply && "error" in reply ? reply.error : undefined,
    retry() {
      setReply(undefined);
      setAttempt((n) => n + 1);
    },
  };
}

export function usePreview(setup: App["setup"]) {
  const [request, setRequest] = useState({ config: setup.current.config });
  const cache = useRef(new Map<string, Expectation>());
  const [values, setValues] = useState<{ accepted?: Expectation; previous?: Expectation; baseline?: Expectation;
    pendingPrevious?: boolean; pendingBaseline?: boolean }>({});
  const [rejection, setRejection] = useState<{ config: TrainerConfig; message: string }>();
  const [error, setError] = useState<string>();
  const [comparisonError, setComparisonError] = useState<string>();
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const jobs = new Map<string, TrainerConfig>();
    const remember = (config: TrainerConfig) => {
      const key = JSON.stringify(config);
      jobs.set(key, config);
      return key;
    };
    const current = remember(request.config);
    const baseline = remember(setup.defaults);
    const previous = setup.previous && remember(setup.previous);
    const results = cache.current;
    for (const key of results.keys()) if (!jobs.has(key)) results.delete(key);
    const finish = () => {
      if (!results.has(current)) return;
      setValues({
        accepted: results.get(current),
        baseline: results.get(baseline),
        previous: previous ? results.get(previous) : undefined,
        pendingPrevious: !!previous && !results.has(previous),
        pendingBaseline: !results.has(baseline),
      });
      setLoading(false);
    };
    const stops = Array.from(jobs, ([key, config]) => {
      if (results.has(key)) return;
      return run<Expectation>({ config }, (reply) => {
        if ("error" in reply) {
          if (key === current) {
            setError(reply.error);
            setLoading(false);
          } else setComparisonError(reply.error);
        } else {
          results.set(key, reply.result);
          finish();
        }
      });
    });
    finish();
    return () => stops.forEach((stop) => stop?.());
  }, [request, setup]);

  function change(next: TrainerConfig, confirm = false) {
    try {
      if (!setup.apply(next, confirm)) {
        toast.error("Couldn’t save setup", { description: "Changes apply until you restart." });
      }
      setRejection(undefined);
      setRequest({ config: next });
      setError(undefined);
      setComparisonError(undefined);
      setLoading(true);
      return true;
    } catch (err) {
      setRejection({ config: next, message: err instanceof Error ? err.message : String(err) });
      return false;
    }
  }

  return {
    config: request.config, change, ...values, error, comparisonError, loading, rejection,
    dismiss: () => setRejection(undefined),
    retry: () => change(request.config, setup.current.confirmed),
  };
}
