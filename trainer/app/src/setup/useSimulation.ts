import { useEffect, useLayoutEffect, useState } from "react";
import { toast } from "sonner";
import type { Expectation, TrainerConfig } from "../../../contracts/engine";
import type { App } from "../controller";
import type { GearCatalog } from "./catalog";
import type { Reply } from "./simulation.worker";
import { run } from "./simulation";
import { referenceKey } from "./reference";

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

export function usePreview(setup: App["setup"], compare = true) {
  const [request, setRequest] = useState({ current: setup.current });
  const [values, setValues] = useState<{ accepted?: Expectation; previous?: Expectation; baseline?: Expectation;
    hypothetical?: Expectation; pendingHypothetical?: boolean; pendingPrevious?: boolean; pendingBaseline?: boolean }>({});
  const [rejection, setRejection] = useState<{ config: TrainerConfig; message: string }>();
  const [error, setError] = useState<string>();
  const [comparisonError, setComparisonError] = useState<string>();
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    if (!setup.fields.length) return;
    let subscribed = true;
    const jobs = new Map<string, TrainerConfig>();
    const remember = (config: TrainerConfig) => {
      const key = referenceKey(config);
      jobs.set(key, config);
      return key;
    };
    const { config, draft } = request.current;
    const current = remember(config);
    const hypothetical = draft !== config ? remember(draft) : undefined;
    const baseline = compare ? remember(setup.defaults) : current;
    const previous = compare && setup.previous && remember(setup.previous);
    const results = setup.estimates;
    if (compare) for (const key of results.keys()) if (!jobs.has(key)) results.delete(key);
    const finish = () => {
      if (!subscribed || !results.has(current)) return;
      setValues({
        accepted: results.get(current),
        hypothetical: hypothetical ? results.get(hypothetical) : undefined,
        pendingHypothetical: !!hypothetical && !results.has(hypothetical),
        baseline: results.get(baseline),
        previous: previous ? results.get(previous) : undefined,
        pendingPrevious: !!previous && !results.has(previous),
        pendingBaseline: !results.has(baseline),
      });
      setLoading(false);
    };
    const stops = Array.from(jobs, ([key, config]) => {
      if (results.has(key)) return;
      return setup.preview(config, key, (reply) => {
        if ("error" in reply) {
          if (!subscribed) return;
          if (key === current) {
            setError(reply.error);
            setLoading(false);
          } else setComparisonError(reply.error);
        } else finish();
      });
    });
    finish();
    return () => {
      subscribed = false;
      stops.forEach((stop) => stop?.());
    };
  }, [request, setup, compare]);

  function change(next: TrainerConfig, confirm = false, review?: boolean) {
    try {
      if (!setup.apply(next, confirm, review)) {
        toast.error("Couldn’t save setup", { description: "Changes apply until you restart." });
      }
      setRejection(undefined);
      setRequest({ current: setup.current });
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
    config: request.current.draft, change, ...values, error, comparisonError, loading, rejection,
    dismiss: () => setRejection(undefined),
    retry: () => {
      setError(undefined);
      setComparisonError(undefined);
      setLoading(true);
      setRequest({ current: request.current });
    },
  };
}
