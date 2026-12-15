import { useMemo, useSyncExternalStore } from "react";
import type { Finding, FindingSpan } from "../../../contracts/engine";
import type { App } from "../controller";
import {
  estimate, mergeTrials, missedCooldown, openerSteps, practiceOrder, recorded, recordedDrill, reviewOnly,
  skippedPrep, trialCount,
} from "./compare";
import { needsReplay, practiceWindows } from "../rehearsal/changes";
export { estimate, reviewOnly } from "./compare";

export type Report = NonNullable<ReturnType<App["report"]>>;
export type ResultsApp = Pick<
  App,
  "report" | "profile" | "lookup" | "equipped" | "back" | "start"
> &
  Partial<Pick<App, "rehearsal" | "rehearse" | "setup" | "previousAttempt">>;
export type Mark = { finding: Finding; span: FindingSpan };

export function currentMark(marks: Mark[], selected?: Mark) {
  if (!selected) return marks[0];
  return (
    marks.find(
      (m) =>
        m.finding.id === selected.finding.id &&
        Math.abs(m.span.start - selected.span.start) < 1e-7 &&
        Math.abs(m.span.end - selected.span.end) < 1e-7,
    ) ?? selected
  );
}

type Prices = { rows: Finding[]; loading: boolean; error?: boolean };
type Subscription = () => void;

function priceStore(report: Report) {
  const rows = practiceWindows(report, report.findings);
  let view: Prices = { rows, loading: rows.some((f) => f.evidence.pending === 1 || needsReplay(f)) };
  let stop: (() => void) | undefined;
  const listeners = new Set<Subscription>();
  function update(next: Prices) {
    view = next;
    listeners.forEach((notify) => notify());
  }
  function start() {
    if (view.loading && !stop) stop = startWorkers(report, rows, update);
  }
  return {
    snapshot: () => view,
    subscribe(notify: Subscription) {
      listeners.add(notify);
      start();
      return () => {
        listeners.delete(notify);
        queueMicrotask(() => {
          if (listeners.size) return;
          stop?.();
          stop = undefined;
          if (view.loading) view = { rows, loading: true };
        });
      };
    },
    retry() {
      stop?.();
      stop = undefined;
      update({ rows, loading: true });
      start();
    },
  };
}

const stores = new WeakMap<Report, ReturnType<typeof priceStore>>();
const idle = () => () => {};
const noPrices = () => null;

export function usePrices(report: Report, enabled: boolean) {
  const store = useMemo(() => {
    if (!enabled) return;
    const value = stores.get(report) ?? priceStore(report);
    stores.set(report, value);
    return value;
  }, [report, enabled]);
  const snapshot = store?.snapshot ?? noPrices;
  const view = useSyncExternalStore<Prices | null>(store?.subscribe ?? idle, snapshot, snapshot);
  return {
    rows: view?.rows ?? report.findings,
    loading: view?.loading ?? false,
    error: view?.error,
    retry: store?.retry,
  };
}

function startWorkers(report: Report, initial: Finding[], notify: (view: Prices) => void) {
  let alive = true;
  const pool: Worker[] = [];
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let refresh: ReturnType<typeof setTimeout> | undefined;
  const batches: Finding[][] = [];
  const changes = initial.filter(needsReplay).sort(practiceOrder);
  const prices = new Map<string, Finding["evidence"]>();
  let latest = initial;
  const started = performance.now();
  const actions = report.findings.filter((f) => f.evidence.pending === 1).length;
  const longestPause = report.findings.reduce(
    (seconds, f) =>
      f.id.startsWith("no_input.") ? Math.max(seconds, Number(f.evidence.seconds ?? 0)) : seconds,
    0,
  );
  const samples = Math.max(
    1024,
    Math.min(4096, trialCount(report.tally.seconds, actions, longestPause)),
  );
  const limit = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const count = actions ? limit : 0;
  let left = count + changes.length;
  const remaining = report.findings.filter((f) => f.id.startsWith("unbound-"));
  const stop = () => {
    alive = false;
    clearTimeout(watchdog);
    clearTimeout(refresh);
    pool.forEach((w) => w.terminate());
  };
  const fail = () => {
    if (alive) {
      stop();
      notify({ rows: latest, loading: false, error: true });
    }
  };
  const url = new URL("./engine/forever_trainer_engine.js", document.baseURI).href;
  const { findings, expectation, inputLog, standIns, ...session } = report;
  const input = { ...session, timeline: session.timeline && { ...session.timeline, history: undefined } };
  const publish = () => {
    refresh = undefined;
    if (batches.length) {
      latest = practiceWindows(report, observed(mergeTrials(batches), report.tally.dps));
      latest.push(...remaining);
    }
    latest = latest.map((f) => {
      const price = prices.get(f.id);
      return price ? { ...f, evidence: { ...f.evidence, ...price } } : f;
    });
    if (left === 0) {
      const summary = latest.find((f) => f.id === "paired");
      if (summary) summary.evidence.elapsedMs = Math.round(performance.now() - started);
      report.findings = latest;
      stop();
    }
    notify({ rows: latest, loading: left > 0 });
  };
  try {
    watchdog = setTimeout(fail, 60_000);
    for (let i = 0; i < Math.min(limit, left); i++) {
      const worker = new Worker(new URL("./coaching.worker.ts", import.meta.url), {
        type: "module",
      });
      pool.push(worker);
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (!alive) return;
        if (data.error) return fail();
        try {
          if (data.id) prices.set(data.id, data.evidence);
          else batches.push(data.findings);
          if (!data.partial) left--;
          if (!left) {
            clearTimeout(refresh);
            publish();
          } else if (refresh === undefined && (data.id || batches.length === count)) {
            refresh = setTimeout(() => {
              try {
                publish();
              } catch {
                fail();
              }
            }, 60);
          }
        } catch {
          fail();
        }
      };
    }
    changes.forEach((change, i) => {
      const samples = report.tally.seconds > 90 ? 48 : report.tally.seconds > 45 ? 96 : 160;
      pool[i % pool.length].postMessage({
        url, report: input, change, samples,
      });
    });
    for (let i = 0; i < count; i++) {
      const offset = Math.floor((i * samples) / count);
      pool[i].postMessage({
        url, report: input, expectation, offset, stream: true,
        samples: Math.floor(((i + 1) * samples) / count) - offset,
      });
    }
  } catch {
    fail();
  }
  return stop;
}

export function observed(rows: Finding[], dps?: number) {
  const oldTrials = rows.some(
    (f) =>
      f.id === "paired" &&
      (f.evidence.roll !== undefined ||
        f.evidence.mean !== undefined ||
        f.title === "Same presses on different rolls"),
  );
  return rows
    .filter((f) => !oldTrials || f.id !== "paired")
    .map((f) => {
      if (f.evidence.verifiedChange === 1 && (oldTrials ||
        typeof f.evidence.verifiedDps !== "number" || !Number.isFinite(f.evidence.verifiedDps) ||
        (dps != null && Math.abs(f.evidence.verifiedDps - dps) > 1e-6))) {
        const { verifiedChange, ...evidence } = f.evidence;
        return { ...f, dpsGap: null, evidence: { ...evidence, repeatUnavailable: "Recording changed." } };
      }
      const exact = recorded(f);
      const matched =
        exact &&
        (dps == null || !exact.comparison || Math.abs(exact.comparison.before - dps) <= 1e-6);
      if (!oldTrials && (f.evidence.effect === undefined || estimate(f) || matched)) return f;
      const {
        effect: _effect,
        standardError: _standardError,
        extraCasts: _extraCasts,
        ...evidence
      } = f.evidence;
      if (!oldTrials && evidence.trial && evidence.reviewOnly !== 1)
        evidence.unpriced =
          evidence.method === "recorded"
            ? "The recorded change could not be verified."
            : "The script trials did not resolve a DPS cost.";
      return { ...f, evidence, dpsGap: null };
    });
}

export function drillMarks(marks: Mark[], pending: boolean) {
  return marks.filter(({ finding, span }) => {
    if (
      finding.evidence.correction === "prep" ||
      finding.evidence.key === "Unbound" ||
      (reviewOnly(finding) && !priority(finding) && !missed(finding))
    )
      return false;
    if (finding.evidence.habit) return true;
    if (finding.evidence.method === "recorded")
      return recordedDrill(finding) && span === finding.spans?.[0];
    if (finding.id.startsWith("movement.") || finding.evidence.lateCasts) return true;
    if (finding.id.startsWith("cast.") &&
      (span.firstReady == null || span.idleSeconds < 1.5 || span.readySeconds < 1.5))
      return false;
    return !pending && !finding.evidence.pending;
  });
}

function priority(f: Finding) {
  const e = f.evidence;
  if (f.id === "movement.range" && Number(e.seconds) > 3) return 6;
  if (e.prerequisite || e.reviewOnly || (!f.spans?.some((s) => s.firstReady != null) && e.flaskAt == null)) return 0;
  if (e.habit === "missing" && e.main && e.command !== "heroic_strike") return 5;
  if (e.habit === "potion" && e.flaskAt != null) return 4;
  if ((e.habit === "missing" && e.command === "heroic_strike") || missedCooldown(f)) return 3;
  if (e.habit === "potion" || e.habit === "cooldown") return 2;
  return 0;
}

function missed(f: Finding) {
  return f.evidence.habit === "missing" && f.spans?.some((s) => s.firstReady != null);
}

export function practiceList(findings: Finding[], pending: boolean, belowRange = false) {
  const actionable = findings.filter((f) => f.spans?.length).sort((a, b) => {
    const byPriority = priority(b) - priority(a);
    if (byPriority) return byPriority;
    if (priority(a) === 5)
      return Number(b.evidence.sourceDps ?? 0) - Number(a.evidence.sourceDps ?? 0) || practiceOrder(a, b);
    return practiceOrder(a, b);
  });
  const bound = actionable.filter((f) => f.evidence.key !== "Unbound");
  const opener = bound.find((f) => skippedPrep(f) && !reviewOnly(f));
  const preparing = new Set(opener ? openerSteps(opener) : []);
  const blocked = new Set(
    actionable
      .filter(
        (f) =>
          (f.id.startsWith("cast.") || f.id === "rage" || f.id === "overpower") &&
          (reviewOnly(f) || f.evidence.key === "Unbound"),
      )
      .map((f) => f.evidence.ability),
  );
  const ranked = bound.filter(
    (f, i) =>
      (priority(f) > 0 || !reviewOnly(f)) &&
      !(f.evidence.habit === "gap" && f.evidence.command && f.spans?.length === 1 && bound.slice(0, i).some((higher) =>
        higher.evidence.habit === "missing" && higher.evidence.command === f.evidence.command &&
        !reviewOnly(higher) && higher.spans?.some((w) => w.start <= f.spans![0].end && w.end >= f.spans![0].start))) &&
      !(f !== opener && preparing.has(String(f.evidence.ability)) && f.spans![0].start < 1) &&
      !(
        f.id.startsWith("no_input.") && !f.evidence.habit &&
        !recordedDrill(f) &&
        blocked.has(f.evidence.ability ?? f.evidence.firstMove)
      ),
  );
  const omissions = bound.filter((f) => missed(f) && !ranked.includes(f))
    .sort((a, b) => Number(b.evidence.sourceDps ?? 0) - Number(a.evidence.sourceDps ?? 0));
  ranked.push(...omissions);
  if (belowRange && !ranked.length) {
    const fallback = bound.filter((f) => !f.evidence.prerequisite &&
      (f.evidence.habit === "rotation" || f.evidence.habit === "late" ||
        (f.evidence.habit === "gap" && f.evidence.ability) || f.id.startsWith("movement.")));
    const shortfall = (f: Finding) => Number(f.evidence.expectedCasts ?? 0) - Number(f.evidence.yourCasts ?? 0);
    ranked.push(...fallback.sort((a, b) => shortfall(b) - shortfall(a)));
  }
  const review = bound.filter((f) => !ranked.includes(f));
  const unbound = actionable.filter((f) => f.evidence.key === "Unbound");
  const marks = [...ranked, ...review, ...unbound].flatMap((finding) =>
    (finding.spans ?? []).map((span) => ({ finding, span })),
  );
  const eligible = drillMarks(
    marks.filter((m) => ranked.includes(m.finding)),
    pending,
  );
  return { ranked, review, unbound, marks, eligible };
}

export function isReplay(r: Report) {
  return !!(r.replay || r.expectation.replay || r.findings.some((f) => f.id === "replay"));
}
