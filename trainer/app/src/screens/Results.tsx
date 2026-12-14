import { useEffect, useState, type ReactNode } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/reui/badge";
import {
  Frame,
  FrameHeader,
  FrameTitle,
  FramePanel,
  FrameDescription,
} from "@/components/reui/frame";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { Finding, FindingSpan, SessionTimeline, TimeSpan } from "../../../contracts/engine";
import type { App } from "../controller";
import {
  actionKeys,
  coaching,
  compare,
  cooldowns,
  clock,
  clockTicks,
  number,
  percent,
  signed,
  keyLabel,
  rangeLabel,
  instead,
  priceLabel,
  pressLabel,
  swapWindows,
  trialCount,
  mergeTrials,
} from "./compare";
import "../setup/scope.css";

type Report = NonNullable<ReturnType<App["report"]>>;
type ResultsApp = Pick<App, "report" | "profile" | "lookup" | "equipped" | "back" | "start">;
type Mark = { finding: Finding; span: FindingSpan };

function usePrices(report: Report) {
  const [attempt, retry] = useState(0);
  const [view, setView] = useState<{
    report: Report;
    rows?: Finding[];
    error?: boolean;
  }>();
  const current = view?.report === report ? view : undefined;
  const active = report.mode === "manual" && !!report.timeline?.lanes.length;
  const complete = report.findings.some((f) => f.id === "paired");
  useEffect(() => {
    if (!active || complete) return;
    let alive = true;
    const pool: Worker[] = [];
    const batches: Finding[][] = [];
    const started = performance.now();
    const actions = report.findings.filter((f) => f.spans?.length).length;
    const longestPause = report.findings.reduce(
      (seconds, f) =>
        f.id.startsWith("no_input.") ? Math.max(seconds, Number(f.evidence.seconds)) : seconds,
      0,
    );
    const samples = trialCount(report.tally.seconds, actions, longestPause);
    const count = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    const remaining = report.findings.filter((f) => f.id.startsWith("unbound-"));
    const stop = () => {
      alive = false;
      pool.forEach((w) => w.terminate());
    };
    const fail = () => {
      if (alive) {
        stop();
        setView({ report, error: true });
      }
    };
    const url = new URL("./engine/forever_trainer_engine.js", document.baseURI).href;
    const send = (w: Worker, offset: number, n: number) =>
      w.postMessage({ url, report, expectation: report.expectation, offset, samples: n });
    try {
      for (let i = 0; i < count; i++) {
        const worker = new Worker(new URL("./coaching.worker.ts", import.meta.url), {
          type: "module",
        });
        pool.push(worker);
        worker.onerror = fail;
        worker.onmessageerror = fail;
        worker.onmessage = ({ data }) => {
          if (!alive) return;
          if (data.error) {
            fail();
            return;
          }
          try {
            batches.push(data.findings);
            const done = batches.length === count;
            const rows = mergeTrials(batches);
            rows.push(...remaining);
            if (done) {
              const summary = rows.find((f) => f.id === "paired")!;
              summary.evidence.elapsedMs = Math.round(performance.now() - started);
              report.findings = rows;
              stop();
            }
            setView({ report, rows });
          } catch {
            fail();
          }
        };
        const offset = Math.floor((i * samples) / count);
        send(worker, offset, Math.floor(((i + 1) * samples) / count) - offset);
      }
    } catch {
      fail();
    }
    return stop;
  }, [active, complete, report, attempt]);
  return {
    rows: current?.rows ?? report.findings,
    loading: active && !complete && !current?.error,
    error: current?.error,
    retry: () => {
      setView(undefined);
      retry(attempt + 1);
    },
  };
}

function save(report: Report) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  a.download = "fury-" + report.mode + "-" + report.seed + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function ResultGrid({
  title,
  description,
  headings,
  rows,
}: {
  title: string;
  description: string;
  headings: string[];
  rows: ReactNode[][];
}) {
  const columns: ColumnDef<DataGridFeatures, ReactNode[]>[] = headings.map((header, i) => ({
    id: header,
    header: () => <div className={i ? "text-right" : "text-left"}>{header}</div>,
    cell: ({ row }) => <div className={i ? "text-right" : "font-medium"}>{row.original[i]}</div>,
  }));
  const table = useTable({
    features: dataGridFeatures,
    manualPagination: true,
    autoResetPageIndex: false,
    data: rows,
    columns,
    getRowId: (row) => String(row[0]),
  });
  return (
    <DataGrid
      table={table}
      recordCount={rows.length}
      emptyMessage="No activity recorded"
      tableLayout={{
        dense: true,
        width: "auto",
        columnsVisibility: false,
        columnsResizable: false,
        columnsMovable: false,
      }}
      tableClassNames={{ base: headings.length > 4 ? "min-w-[740px]" : "min-w-[380px]" }}
    >
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>{title}</FrameTitle>
          <FrameDescription>{description}</FrameDescription>
        </FrameHeader>
        <FramePanel className="p-0">
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        </FramePanel>
      </Frame>
    </DataGrid>
  );
}

function Practice({
  finding: f,
  rank,
  select,
}: {
  finding: Finding;
  rank?: number;
  select: (mark: Mark) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const spans = f.spans ?? [];
  return (
    <Frame spacing="default">
      <FramePanel className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {rank && (
              <span className="text-xs text-muted-foreground">{String(rank).padStart(2, "0")}</span>
            )}
            {f.evidence.effect !== undefined && (
              <Badge variant={f.dpsGap === null ? "outline" : "warning-light"}>
                {signed(Number(f.evidence.effect))} ± {number(Number(f.evidence.standardError), 1)}{" "}
                DPS
              </Badge>
            )}
            {f.dpsGap !== null && f.evidence.effect === undefined && (
              <Badge variant="warning-light">{priceLabel(f.dpsGap)}</Badge>
            )}
            {f.evidence.key && <Badge variant="outline">Key {keyLabel(f.evidence.key)}</Badge>}
            {f.dpsGap !== null && f.dpsGap <= 2 * Number(f.evidence.standardError) && (
              <Badge variant="outline">Uncertain gain</Badge>
            )}
          </div>
          <span className="font-semibold tracking-tight">{f.title}</span>
          <p className="text-muted-foreground">{f.detail}</p>
          {f.evidence.extraCasts !== undefined && (
            <span className="text-xs">
              {Number(f.evidence.extraCasts) > 0 ? "+" : ""}
              {number(Number(f.evidence.extraCasts), 2)} casts on average after this change
            </span>
          )}
          {f.dpsGap === null && f.evidence.effect !== undefined && (
            <span className="text-xs">No clear DPS gain from this change alone.</span>
          )}
        </div>
        <div className="flex flex-col gap-1">
          {spans.slice(0, expanded ? undefined : 3).map((span, i) => (
            <a
              key={i}
              href="#session-timeline"
              onClick={() => select({ finding: f, span })}
              className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs hover:bg-muted focus-visible:outline focus-visible:outline-ring"
            >
              <span className="font-semibold underline underline-offset-2">{rangeLabel(span)}</span>
              <span>{number(span.rage, 1)} starting rage</span>
              <span className="text-muted-foreground">
                {span.firstReady === null && f.id === "overpower"
                  ? "No playable opening"
                  : instead(span)}
              </span>
            </a>
          ))}
          {spans.length > 3 && (
            <div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Show less" : "Show " + (spans.length - 3) + " more moments"}
              </Button>
            </div>
          )}
        </div>
      </FramePanel>
    </Frame>
  );
}

function MomentDetail({ mark }: { mark: Mark }) {
  const { finding: f, span: s } = mark;
  const stance = f.id === "stance.rage";
  const gap = f.id.startsWith("no_input.");
  return (
    <div
      className="flex flex-col gap-1 text-xs"
      aria-live="polite"
      id="moment-detail"
      tabIndex={-1}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold text-sm">
          {rangeLabel(s)}　{f.evidence.ability ?? "No input"}
        </span>
        <span>{number(s.rage, 1)} trainer rage at start</span>
        {gap || stance ? (
          <span>
            {s.idleByAbility
              ? "Advised during pause — " +
                Object.entries(s.idleByAbility)
                  .map(([name, time]) => name + " " + number(time, 1) + " s")
                  .join(", ")
              : "Advised move — " + s.ready}
          </span>
        ) : s.firstReady !== null ? (
          <span>
            {f.id === "starved"
              ? "Available without that queue at"
              : s.readySeconds === 0
                ? "Advisor called for this at"
                : "First available at"}{" "}
            {number(s.firstReady, 2)} s with {number(s.readyRage!, 1)} rage
          </span>
        ) : (
          <span>No playable opening</span>
        )}
        {f.id === "starved" && <span>Skipping this queue freed {s.ready}</span>}
        {s.idleSeconds > 0 && <span>{number(s.idleSeconds, 2)} s idle while advised</span>}
        {s.capLoss > 0 && <span>{number(s.capLoss, 1)} lost at cap</span>}
        {stance && <span>{number(s.swapLoss, 1)} lost on swaps</span>}
      </div>
      <div className="text-muted-foreground">
        {s.refused && <span>{pressLabel(s.refused)}. </span>}
        {gap ? "No presses recorded" : instead(s, true)}
      </div>
    </div>
  );
}

function Timeline({
  replay,
  trace,
  seconds,
  marks,
  selected,
  select,
  denied,
}: {
  replay: boolean;
  trace: SessionTimeline;
  seconds: number;
  marks: Mark[];
  selected: Mark | undefined;
  select: (mark: Mark) => void;
  denied: Report["presses"];
}) {
  const pct = (t: number) => Math.max(0, Math.min(100, (t / seconds) * 100)) + "%";
  const position = (s: TimeSpan) => ({ left: pct(s.start), width: pct(s.end - s.start) });
  const ticks = clockTicks(seconds);
  const gaps = marks.filter((m) => m.finding.id.startsWith("no_input."));
  const lanes = trace.lanes;
  const marker = (mark: Mark, i: number) => {
    const { span, finding } = mark;
    const label = (finding.evidence.ability ?? "No input") + " at " + rangeLabel(span);
    return (
      <a
        key={i}
        href="#moment-detail"
        title={label}
        aria-label={label}
        aria-current={selected?.span === span ? "location" : undefined}
        onClick={() => select(mark)}
        style={position(span)}
        className="absolute inset-y-0 min-w-px border-x border-b-2 border-amber-700 bg-amber-600/10 transition-colors hover:bg-amber-500/30 focus-visible:z-10 focus-visible:outline focus-visible:outline-ring aria-[current]:bg-amber-500/40 dark:border-amber-400 dark:bg-amber-400/10 dark:hover:bg-amber-400/30 dark:aria-[current]:bg-amber-400/40"
      />
    );
  };
  return (
    <Frame spacing="default" id="session-timeline" tabIndex={-1}>
      <FrameHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FrameTitle>{replay ? "Simulated timeline" : "Session timeline"}</FrameTitle>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="flex items-center gap-1">
              <span className="h-3 w-1 bg-foreground" />
              Cast
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-4 bg-sky-600 dark:bg-sky-400" />
              Ready
            </span>
            {trace.executeAt > 0 && trace.executeAt < seconds && (
              <span className="flex items-center gap-1">
                <span className="h-3 border-l border-dashed border-foreground" />
                Execute from {number(trace.executeAt, 1)} s
              </span>
            )}
            <span className="flex items-center gap-1">
              <span className="w-4 border-b-2 border-dashed border-sky-700 dark:border-sky-300" />
              Swap advised
            </span>
            {marks.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="h-2 w-4 border-x border-b-2 border-amber-700 dark:border-amber-400" />
                Review
              </span>
            )}
            {denied.length > 0 && <span>× Denied</span>}
            {gaps.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="size-3 bg-muted-foreground/40" />
                No input
              </span>
            )}
          </div>
        </div>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <div className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-[10rem_1fr] items-center gap-x-3 text-xs">
            <span className="text-muted-foreground">Fight clock</span>
            <div className="relative h-6 text-muted-foreground">
              {ticks.map((t, i) => (
                <span
                  key={i}
                  style={{ left: pct(t) }}
                  className={
                    "absolute whitespace-nowrap " +
                    (t === seconds ? "-translate-x-full" : i ? "-translate-x-1/2" : "")
                  }
                >
                  {number(t, 1)}s
                </span>
              ))}
            </div>
            {gaps.length > 0 && (
              <>
                <span className="font-medium">No input</span>
                <div className="relative h-5">{gaps.map(marker)}</div>
              </>
            )}
            {lanes.map((l) => {
              const results = marks.filter((m) => m.finding.evidence.ability === l.name);
              const refusals = denied.filter((p) => p.command === l.command);
              return (
                <div key={l.command} className="contents">
                  <span className="flex items-center justify-between gap-1">
                    <span className={results.length ? "font-medium" : "text-muted-foreground"}>
                      {l.name}
                    </span>
                    <span className="text-muted-foreground">{l.casts.length}</span>
                  </span>
                  <div className="relative h-5 border-b border-border/60">
                    {trace.executeAt > 0 && trace.executeAt < seconds && (
                      <span
                        style={{ left: pct(trace.executeAt) }}
                        className="absolute inset-y-0 border-l border-dashed border-foreground/60"
                      />
                    )}
                    {ticks.map((t) => (
                      <span
                        key={t}
                        className="absolute inset-y-0 border-l"
                        style={{ left: pct(t) }}
                      />
                    ))}
                    {l.ready.map((w, i) => (
                      <span
                        key={i}
                        title={l.name + " ready " + rangeLabel(w)}
                        style={position(w)}
                        className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-sky-600/70 dark:bg-sky-400/65"
                      />
                    ))}
                    {(l.command === "overpower" || l.command === "rend") &&
                      swapWindows(l).map((w, i) => (
                        <span
                          key={i}
                          title={l.name + " advised " + rangeLabel(w)}
                          style={position(w)}
                          className="absolute top-1/2 -translate-y-1/2 border-b-2 border-dashed border-sky-700 dark:border-sky-300"
                        />
                      ))}
                    {gaps.map(({ span }, i) => (
                      <span
                        key={i}
                        style={position(span)}
                        className="absolute inset-y-0 bg-muted-foreground/40"
                      />
                    ))}
                    {results.map(marker)}
                    {l.casts.map((t, i) => (
                      <span
                        key={i}
                        title={l.name + " cast at " + number(t, 2) + " s"}
                        style={{ left: pct(t) }}
                        className="absolute inset-y-0.5 w-1 -translate-x-1/2 bg-foreground"
                      />
                    ))}
                    {refusals.map((p, i) => (
                      <span
                        key={i}
                        title={l.name + " denied at " + number(p.t, 2) + " s (" + p.reason + ")"}
                        style={{ left: pct(p.t) }}
                        className="absolute -translate-x-1/2 bg-background font-semibold"
                      >
                        ×
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {selected && <MomentDetail mark={selected} />}
        <div className="text-xs text-muted-foreground">
          {marks.length > 0 && "Select a review window for press times and outcomes. "}Blue bars
          show legal casts. Dashed lines show openings that require a stance change. A review window
          can include time spent waiting for rage or a cooldown.
        </div>
      </FramePanel>
    </Frame>
  );
}

export function Results({ app }: { app: ResultsApp }) {
  const [more, setMore] = useState(false);
  const [selected, select] = useState<Mark>();
  const r = app.report()!;
  const { tally: t, expectation: e } = r;
  const delta = t.dps - e.dps.mean;
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  const trial = usePrices(r);
  const findings = coaching(trial.rows, keys);
  const paired = findings.find((f) => f.id === "paired")?.evidence;
  const replay = !!r.replay || !!e.replay || findings.some((f) => f.id === "replay");
  const metric = (name: string) => Number(paired?.[name] ?? 0);
  const src = replay ? "Simulated " : "";
  const same = metric("mean");
  const residual = metric("remaining");
  const loading = trial.loading;
  const uses = cooldowns(t, e.perFight);
  const lanes = r.timeline?.lanes.filter((lane) => {
    if (["start_attack", "stop_attack", "stop_casting"].includes(lane.command)) return false;
    return !lane.command.startsWith("use_") || keys.has(lane.name) ||
      uses.some((u) => u.name === lane.name) || r.presses.some((p) => p.command === lane.command);
  });
  const priced = findings.filter((f) => f.dpsGap !== null);
  const ranked = priced.filter((f) => f.evidence.key !== "Unbound");
  const unbound = priced.filter((f) => f.evidence.key === "Unbound");
  const missing = new Set([
    ...uses.filter((u) => u.mean > 0 && !keys.has(u.name)).map((u) => u.name),
    ...findings.filter((f) => f.evidence.key === "Unbound").map((f) => String(f.evidence.ability)),
  ]);
  const notes = findings.filter(
    (f) => f.id.startsWith("mismatch.") || f.id.startsWith("timing.") || f.id === "demo",
  );
  const marks = findings.flatMap((finding) =>
    (finding.spans ?? []).map((span) => ({ finding, span })),
  );
  const openings = findings.filter((f) => f.evidence.effect !== undefined && f.dpsGap === null);
  const showable = more || !ranked.length ? [...ranked, ...openings] : ranked.slice(0, 3);
  const starved = findings.find((f) => f.id === "starved");
  const match = r.decisions.filter((d) => d.pressed === d.advised).length;
  const denied = Object.values(r.deniedByReason).reduce((a, b) => a + b, 0);
  const gap = metric("sum");
  const inside = t.dps >= e.dps.p10 && t.dps <= e.dps.p90;
  const summary = [
    [replay ? "Simulated DPS" : r.mode === "manual" ? "Your DPS" : "Script DPS", number(t.dps, 1)],
    ["Expected mean", number(e.dps.mean, 1)],
    ["Difference", signed(delta)],
    ["10th–90th percentile", number(e.dps.p10, 1) + " – " + number(e.dps.p90, 1)],
  ];
  const sourceRows = compare(t, e.perFight).map(({ label, own, mean }) => {
    const price = priced
      .filter((f) => f.evidence.ability === label)
      .map((f) => priceLabel(f.dpsGap!))
      .join(" + ");
    return [
      label,
      number(own.count),
      number(mean.count, 2),
      number(own.damage),
      number(mean.damage),
      number(own.dps, 1),
      number(mean.dps, 1),
      price || "—",
    ];
  });
  sourceRows.push([
    "Total",
    "—",
    "—",
    number(t.damage),
    number(e.perFight.damage),
    number(t.dps, 1),
    number(e.dps.mean, 1),
    paired ? priceLabel(gap) : "—",
  ]);
  return (
    <main className="results practice-setup font-sans text-sm text-foreground tabular-nums">
      <div className="flex min-w-0 flex-col gap-6 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {replay ? "Replay on trainer dice" : "Session results"}
            </h1>
            <p className="text-muted-foreground">
              {r.mode === "manual" ? "Manual" : "Autopilot"}　/　{clock(t.seconds)}　/　Seed{" "}
              {r.seed}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={app.back}>
              Setup
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => save({ ...r, findings, replay })}
            >
              Save JSON
            </Button>
            <Button type="button" size="sm" onClick={() => app.start(r.mode)}>
              Run again
            </Button>
          </div>
        </div>
        <Frame spacing="default">
          <FramePanel className="flex flex-col gap-3">
            {replay && (
              <p>
                Only the mapped presses come from the log. Trainer dice determine all combat figures
                here, including damage, rage, dodges, denials and prices. The replay cannot tell
                whether you died or had to stop.
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {summary.map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-2xl font-semibold tracking-tight tabular-nums">
                    {value}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={inside ? "outline" : delta > 0 ? "success-light" : "warning-light"}>
                {inside
                  ? "Within reference range"
                  : delta > 0
                    ? "Above reference range"
                    : "Below reference range"}
              </Badge>
              {r.mode === "autopilot" && <span>Script run. Variation is unpriced.</span>}
              <span className="text-muted-foreground">
                Advisor agreement {percent(r.agreement)} ({match}/{r.decisions.length} GCD
                casts)　/　{denied} denied {denied === 1 ? "press" : "presses"}
              </span>
            </div>
            {trial.error ? (
              <div role="alert" className="flex items-center gap-2">
                Could not measure repairs. Your timeline and counts are still available.
                <Button type="button" size="sm" variant="outline" onClick={trial.retry}>
                  Retry
                </Button>
              </div>
            ) : loading && !paired ? (
              <div role="status" className="flex items-center gap-3 text-xs">
                Replaying your presses to measure each change… <Skeleton className="h-4 w-32" />
              </div>
            ) : paired ? (
              <div className="flex flex-col gap-1 text-sm" role="status">
                <span>
                  <strong>
                    {replay ? "Replayed" : "Your"} presses average {number(same, 1)} DPS
                  </strong>{" "}
                  · This run rolled {number(t.dps, 1)} ({signed(metric("roll"))} DPS). Middle 80%
                  with these presses is {number(metric("p10"), 1)}–{number(metric("p90"), 1)}.
                </span>
                <span>
                  Same presses vs script <strong>{signed(-metric("referenceGap"))} DPS</strong> ·
                  All changes together{" "}
                  <strong>
                    {signed(metric("joint"))} ± {number(metric("jointError"), 1)} DPS
                  </strong>{" "}
                  ·{" "}
                  {loading
                    ? "Refining prices…"
                    : number(metric("samples")) + " paired fights per change"}
                </span>
              </div>
            ) : null}
          </FramePanel>
        </Frame>
        {missing.size > 0 && (
          <p>
            This profile has no matching key for {[...missing].join(", ")}. These actions are
            excluded from practice priorities.
          </p>
        )}
        {(ranked.length > 0 || openings.length > 0) && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight">
                {src}
                {ranked.length ? "Practice next" : "Openings to review"}
              </h2>
              {ranked.length > 0 && (ranked.length > 3 || openings.length > 0) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={more}
                  onClick={() => setMore(!more)}
                >
                  {more
                    ? "Show priorities"
                    : "Review " +
                      (Math.max(0, ranked.length - 3) + openings.length) +
                      " more changes"}
                </Button>
              ) : null}
            </div>
            {!ranked.length && (
              <p>No clear gain from the available changes. Review the measured openings below.</p>
            )}
            <div
              className={
                "grid min-w-0 grid-cols-1 gap-3 " + (showable.length === 1 ? "" : "lg:grid-cols-3")
              }
            >
              {showable.map((f, i) => (
                <Practice
                  key={f.id}
                  finding={f}
                  rank={f.dpsGap === null ? undefined : i + 1}
                  select={select}
                />
              ))}
            </div>
          </section>
        )}
        {paired && !ranked.length && !openings.length && (
          <p role="status">
            No missed opportunities found. Run again to compare another set of rolls.
          </p>
        )}
        {r.timeline && lanes?.length ? (
          <Timeline
            replay={replay}
            trace={{ ...r.timeline, lanes }}
            seconds={t.seconds}
            denied={[
              ...r.presses.filter((p) => p.outcome === "denied"),
              ...(r.timeline.deniedAtRelease ?? []),
            ]}
            marks={marks}
            selected={
              marks.find(
                (m) =>
                  m.finding.id === selected?.finding.id && m.span.start === selected.span.start,
              ) ?? marks[0]
            }
            select={select}
          />
        ) : (
          <p role="status">This report has no timeline. Run again to record ability windows.</p>
        )}
        {unbound.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-semibold tracking-tight">Missing key bindings</h2>
            <p className="text-muted-foreground">
              These estimates count toward the total. Bind a key before practicing these actions.
            </p>
            <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-3">
              {unbound.map((f) => (
                <Practice key={f.id} finding={f} select={select} />
              ))}
            </div>
          </section>
        )}
        <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <ResultGrid
              title={replay ? "Simulated damage by source" : "Damage by source"}
              description={e.iterations + " scripted fights. Targets are full-fight averages."}
              headings={[
                "Source",
                "Count",
                "Target",
                "Damage",
                "Avg damage",
                "DPS",
                "Avg DPS",
                "Practice",
              ]}
              rows={sourceRows}
            />
            <div className="text-xs text-muted-foreground">
              Practice shows the change in whole-fight DPS with a single repair. Counts include
              attacks, triggers and ticks. Targets are full-fight averages. The total includes
              cooldowns, pauses and changes with no clear gain.
            </div>
            {paired && (
              <Frame spacing="default">
                <FrameHeader>
                  <FrameTitle>{src}Rolls and execution</FrameTitle>
                </FrameHeader>
                <FramePanel className="flex flex-col gap-2 text-sm">
                  <p>
                    {replay ? "Trainer rolls" : "Your rolls"} changed damage by{" "}
                    {signed(metric("roll"))} DPS against the same presses. Main hand{" "}
                    {signed(metric("mainHandRoll"))}, off hand {signed(metric("offHandRoll"))},
                    Windfury {signed(metric("windfuryRoll"))}, item procs{" "}
                    {signed(metric("itemRoll"))} DPS.
                  </p>
                  <p>
                    Separate changes, including decreases, sum to {signed(gap)} DPS. Together they
                    give {signed(metric("joint"))} DPS, a difference of{" "}
                    {signed(metric("interaction"))} because moves share rage and cooldowns. The
                    repaired run averages {number(same + metric("joint"), 1)} DPS,{" "}
                    {number(Math.abs(residual), 1)} {residual >= 0 ? "below" : "above"} the script.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Each test replays the same keys and timings on matched seeds. ± shows one
                    standard error. A change near zero may have no benefit. The script adapts to
                    every roll. Your recorded keys stay fixed.
                  </p>
                </FramePanel>
              </Frame>
            )}
            <Frame spacing="default">
              <FrameHeader>
                <FrameTitle>{src}Execution</FrameTitle>
              </FrameHeader>
              <FramePanel>
                {starved?.spans?.[0] && (
                  <p className="mb-3">
                    {starved.evidence.starved} Heroic Strike queues below{" "}
                    {starved.evidence.threshold} rage delayed a primary attack.{" "}
                    <a
                      className="underline underline-offset-2"
                      href="#session-timeline"
                      onClick={() => select({ finding: starved, span: starved.spans![0] })}
                    >
                      Inspect {starved.spans[0].ready} at {rangeLabel(starved.spans[0])}
                    </a>
                    {starved.evidence.effect !== undefined && (
                      <>
                        {" "}
                        · Skipping these queues changed DPS by{" "}
                        {signed(Number(starved.evidence.effect))} ±{" "}
                        {number(Number(starved.evidence.standardError), 1)}.
                      </>
                    )}
                  </p>
                )}
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries({
                    "Trainer rage lost at cap":
                      number(t.rageWasted, 1) + " vs " + number(e.perFight.rageWasted, 1),
                    "Rage lost on swaps": number(r.stanceChanges.rageLost, 1),
                    "Heroic Strike queued / landed or missed":
                      number(t.utility.find((u) => u.name === "Heroic Strike queues")?.count ?? 0) +
                      " / " +
                      number(t.sources.find((s) => s.source === "heroic_strike")?.count ?? 0),
                    "Idle GCD": number(r.gcdIdleSeconds, 1) + " s",
                    "Idle while advised": number(r.castableIdleSeconds, 1) + " s",
                    "Overpower used": r.overpowerWindows.used + " / " + r.overpowerWindows.opened,
                    "Flurry uptime":
                      percent(t.flurryUptime) + " vs " + percent(e.perFight.flurryUptime),
                    "Enrage uptime":
                      percent(t.enrageUptime) + " vs " + percent(e.perFight.enrageUptime),
                    "Battle Stance":
                      percent(t.battleStanceShare) + " vs " + percent(e.perFight.battleStanceShare),
                  }).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </FramePanel>
            </Frame>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <ResultGrid
              title={src + "Cooldowns"}
              description="In-fight uses by key"
              headings={["Ability", "Key", "Uses", "Target"]}
              rows={uses.map((u) => [
                u.name,
                keyLabel(keys.get(u.name) ?? "Unbound"),
                number(u.own),
                number(u.mean, 2),
              ])}
            />
            <Frame spacing="default">
              <FrameHeader>
                <FrameTitle>{src}Advisor notes</FrameTitle>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-3">
                <span>
                  Matched {match} of {r.decisions.length} global cooldown casts.
                </span>
                {notes.map((f) => (
                  <div key={f.id}>
                    {f.evidence.key && (
                      <Badge variant="outline">Key {keyLabel(f.evidence.key)}</Badge>
                    )}{" "}
                    {f.detail}
                  </div>
                ))}
                <span>
                  Denied presses ({denied}){" — "}
                  {Object.entries(r.deniedByReason)
                    .map(([key, n]) => key.replaceAll("_", " ") + " × " + n)
                    .join(", ") || "None"}
                </span>
                <span className="text-xs text-muted-foreground">
                  A queue can be canceled or remain pending at the end. The trainer simulates rage
                  independently of combat logs. Each break is reviewed once. Death Wish counts use{" "}
                  {Math.min(32, e.iterations)} scripted fights.
                </span>
              </FramePanel>
            </Frame>
          </div>
        </div>
      </div>
    </main>
  );
}
