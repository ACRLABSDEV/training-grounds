import { memo, useState, useCallback, useMemo, useEffect, useRef, type ReactNode } from "react";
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
import { Alert, AlertAction, AlertTitle, AlertDescription } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { RotateCcwIcon } from "lucide-react";
import {
  actionKeys,
  historicalPassive,
  coaching,
  compare,
  cooldowns,
  denialReason,
  flaskLock,
  clock,
  number,
  percent,
  signed,
  keyLabel,
  sameSetup,
} from "./compare";
import {
  currentMark,
  practiceList,
  observed,
  isReplay,
  usePrices,
  type Report,
  type ResultsApp,
  type Mark,
} from "./coaching";
import { rememberGoal } from "./ResultsRetry";
import { Practice } from "./ResultsPractice";
import { Timeline } from "./ResultsTimeline";
import { RecordedSetup, Summary } from "./ResultsSummary";
import { setupSummary } from "../setup/summary";
import { ActionHistory } from "./ResultsHistory";
import { deniedRoutes, type HistoryScope } from "./compareHistory";
import type { Finding } from "../../../contracts/engine";
import { cue, instruction, verdict } from "../rehearsal/cues";
import { Rehearse } from "../rehearsal";
import "../setup/scope.css";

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
    getRowId: (row, index) => index + "-" + String(row[0]),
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

const ReportTables = memo(function ReportTables({
  report: r,
  keys,
  replay,
}: {
  report: Report;
  keys: Map<string, string>;
  replay: boolean;
}) {
  const { tally: t, expectation: e } = r;
  const src = replay ? "Simulated " : "";
  const uses = cooldowns(t, e.perFight);
  const sourceRows = compare(t, e.perFight).map(({ label, own, mean, delta }) => {
    return [
      label,
      number(own.count),
      number(mean.count, 2),
      number(own.damage),
      number(mean.damage),
      number(own.dps, 1),
      number(mean.dps, 1),
      signed(delta),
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
    signed(t.dps - e.dps.mean),
  ]);
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <ResultGrid
            title={replay ? "Simulated damage by source" : "Damage by source"}
            description={"Averages come from " + number(e.iterations) + " scripted fights with this setup. Heroic Strike replaces a main-hand swing. The DPS gap for a source is not the gain from pressing it."}
            headings={[
              "Source",
              "Count",
              "Avg count",
              "Damage",
              "Avg damage",
              "DPS",
              "Avg DPS",
              "DPS gap",
            ]}
            rows={sourceRows}
          />
          <p className="text-xs text-muted-foreground">
            Counts include attacks, triggers and ticks.
            {r.config.encounter.variation > 0 &&
              " Source DPS divides average damage by average duration. Total DPS averages individual fights."}
          </p>
        </div>
        <Frame spacing="default">
          <FrameHeader>
            <FrameTitle>{src}Execution</FrameTitle>
            <FrameDescription>Single numbers describe this pull. Where two are shown, the script average comes second.</FrameDescription>
          </FrameHeader>
          <FramePanel>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries({
                "Rage lost while full":
                  number(t.rageWasted, 1) + " vs " + number(e.perFight.rageWasted, 1),
                "Rage lost when changing stance": number(r.stanceChanges.rageLost, 1),
                "Heroic Strike queued / landed or missed":
                  number(t.utility.find((u) => u.name === "Heroic Strike queues")?.count ?? 0) +
                  " / " +
                  number(t.sources.find((s) => s.source === "heroic_strike")?.count ?? 0),
                "Time with no global cooldown running": number(r.gcdIdleSeconds, 1) + " s",
                "Time with a suggested attack ready": number(r.castableIdleSeconds, 1) + " s",
                "Overpower casts / chances": r.overpowerWindows.used + " / " + r.overpowerWindows.opened,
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
          description="Uses counted toward the fight, including effects carried in from preparation"
          headings={["Ability", "Key", "Uses", "Script avg"]}
          rows={uses.map((u) => [
            u.name,
            keyLabel(keys.get(u.name) ?? "Unbound"),
            number(u.own),
            number(u.mean, 2),
          ])}
        />
        {r.warnings?.map((warning) => <p key={warning} className="text-xs text-muted-foreground">{warning}</p>)}
      </div>
    </div>
  );
});

export function Results({ app }: { app: ResultsApp }) {
  const [selected, select] = useState<Mark>();
  const r = app.report()!;
  const [history, showHistory] = useState<{ revision: number; scope?: HistoryScope }>({
    revision: 0,
  });
  const routes = useMemo(() => deniedRoutes(r, false), [r]);
  const hasHistory =
    !isReplay(r) &&
    Boolean(
      r.timeline?.history?.length ||
      r.timeline?.prepPresses?.some((p) => p.route) ||
      r.presses.some((p) => p.route),
    );
  const inspect = useCallback((scope?: HistoryScope) => {
    showHistory((before) => ({ revision: before.revision + 1, scope }));
  }, []);
  const clearHistory = useCallback(() => inspect(), [inspect]);
  const trace = hasHistory ? inspect : undefined;
  useEffect(() => {
    if (history.revision) document.getElementById("action-history")?.focus();
  }, [history.revision]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [r]);
  const { expectation: e, tally: t } = r;
  const replay = isReplay(r);
  const comparable = sameSetup(r.config, e.config);
  const manual = !replay && r.mode === "manual" && comparable;
  const trial = usePrices(r, manual);
  const settings = useMemo(
    () =>
      !replay && app.setup?.source && app.setup.fields.length
        ? setupSummary(app.setup, r.config)
        : undefined,
    [app.setup, r.config, replay],
  );
  const timing = useMemo(() => {
    if (
      !manual ||
      !app.setup ||
      !sameSetup(r.config, app.setup.current.config) ||
      !r.findings.some((f) => f.id === "opener")
    )
      return;
    const steps = app.setup.opening().steps;
    return new Map(steps.map(({ time, command }) => [app.lookup(command)?.name ?? command, time]));
  }, [manual, app, r]);
  const keys = useMemo(() => actionKeys(app.profile, app.lookup, app.equipped), [app, r]);
  const findings = manual
    ? coaching(observed(trial.rows, t.dps), keys)
    : r.findings.filter((f) => f.id === "replay" || f.id === "demo");
  const { ranked, review, unbound, marks, eligible } = practiceList(findings, trial.loading, t.dps < e.dps.p10);
  const focus = currentMark(marks, selected);
  const missing = new Set([
    ...cooldowns(t, e.perFight)
      .filter((u) => u.mean > 0 && !keys.has(u.name))
      .map((u) => u.name),
    ...unbound.map((f) =>
      String(
        f.evidence.missingBinds ??
          f.evidence.keyAbility ??
          f.evidence.ability ??
          f.evidence.firstMove,
      ),
    ),
  ]);
  const denials = findings.filter((f) => f.id.startsWith("denied."));
  const ready = !trial.loading && !trial.error;
  const first = ready ? ranked[0] : undefined;
  const checked = findings.filter((f) => f.evidence.repeatMean != null || f.evidence.repeatUnavailable).length;
  const practice = { loading: trial.loading, checked, keys, select, selected: focus, timing,
    lastDrill: app.rehearsal?.lastPlan?.id };
  const retryGoal = (goal?: Finding) => {
    rememberGoal(app.start, r, goal);
    app.start("manual", r.seed);
    if (goal) {
      const message = goal.evidence.habit === "gap" ? cue(goal) + "." : instruction(goal);
      app.rehearsal?.remind(message[0].toUpperCase() + message.slice(1));
    }
  };
  const repeat = () => retryGoal(first);
  const again = () => app.start("manual");
  const rehearseRow = (finding: Finding, first: boolean) => {
    const windows = eligible.filter((m) => m.finding === finding);
    const fallback = (
      <Button type="button" size="sm" variant={first ? "default" : "outline"} className="lg:justify-self-end" onClick={() => retryGoal(finding)}>
        Practice full pull
      </Button>
    );
    if (!windows.length || !app.rehearse || !app.rehearsal) return fallback;
    return <Rehearse app={app} marks={windows} findings={findings} keys={keys} first={first}
      target={selected?.finding.id === finding.id ? selected : undefined} fallback={fallback} />;
  };
  return (
    <main
      className="results practice-setup bg-background! font-sans text-sm text-foreground tabular-nums"
      aria-labelledby="session-results"
      data-pricing={trial.loading ? "pending" : trial.error ? "failed" : "complete"}
    >
      <div className="mx-auto flex min-w-0 max-w-[116rem] flex-col gap-6 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-[38rem] flex-col gap-1">
            <h1
              id="session-results"
              ref={heading}
              tabIndex={-1}
              className="text-xl font-semibold tracking-tight text-balance focus:outline-none"
            >
              {manual ? verdict(r, e.dps.mean, first, ready && !unbound.length && !!r.timeline?.samples.length, e.dps.p10) : replay ? "Replay on trainer dice" : "Session results"}
            </h1>
            <p className="text-muted-foreground">
              {manual && "Session results · "}{r.mode === "manual" ? "Manual" : "Autopilot"} · {clock(t.seconds)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {trace && (
              <a
                href="#action-history"
                onClick={clearHistory}
                className="text-xs underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
              >
                Action history
              </a>
            )}
            <Button type="button" size="sm" variant="outline" onClick={app.back}>
              Setup
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={trial.loading}
              onClick={() => save({ ...r, findings, replay })}
            >
              Save JSON
            </Button>
            {!replay && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                title="Repeat the pull from the same starting conditions. Changed actions can change later rolls."
                onClick={repeat}
              >
                Repeat pull
              </Button>
            )}
            {r.mode === "autopilot" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => app.start("autopilot")}
              >
                Run again
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              title="Start a fresh manual pull"
              aria-description="Start a fresh manual pull"
              onClick={again}
            >
              <RotateCcwIcon data-icon="inline-start" aria-hidden />
              {r.mode === "autopilot" || replay ? "Practice fresh" : "Try again"}
            </Button>
          </div>
        </div>
        <Summary
          report={r}
          replay={replay}
          comparable={comparable}
          previous={app.previousAttempt?.()}
          start={app.start}
          first={first}
          loading={trial.loading}
          findings={findings}
          settings={settings}
          keys={keys}
        />
        {trial.error && (
          <Alert variant="warning">
            <AlertTitle>Replay checks stopped</AlertTitle>
            <AlertDescription>
              The recorded windows and counts are still available.
            </AlertDescription>
            <AlertAction>
              <Button type="button" size="sm" variant="outline" onClick={trial.retry}>
                Retry
              </Button>
            </AlertAction>
          </Alert>
        )}
        {manual && missing.size > 0 && (
          <Alert variant="warning">
            <AlertTitle>Missing bindings</AlertTitle>
            <AlertDescription>
              This profile has no matching key for {[...missing].join(", ")}. These actions are
              excluded from practice priorities.
            </AlertDescription>
          </Alert>
        )}
        {!trial.error && <Practice findings={ranked} rehearsal={rehearseRow} {...practice} />}
        <Practice findings={review} review showReview={manual && ready && !ranked.length && !unbound.length && !!r.timeline?.samples.length} {...practice} />
        {denials.length > 0 && (
          <Frame spacing="default">
            <FrameHeader>
              <FrameTitle>Denied presses</FrameTitle>
              <FrameDescription>These presses didn’t fire. Open the inputs to see why.</FrameDescription>
            </FrameHeader>
            <FramePanel className="flex flex-col gap-2">
              {denials.map((f) => {
                const command = String(f.evidence.command ?? f.id.slice("denied.".length));
                const label = String(f.evidence.ability ?? f.title);
                const inputs = routes.get(command);
                const locked = r.presses.find((p) => p.command === command && p.reason === "cooldown" &&
                  flaskLock(r.timeline, command, p.t) != null);
                const reason = locked ? denialReason("cooldown", r.timeline, command, locked.t) :
                  String(f.evidence.reason ?? "").replaceAll("ability cooldown", "before it was ready")
                  .replaceAll("global cooldown", "while the last cast still blocked other attacks")
                  .replace(/repeats? within 400 ms of a cast/g, "extra presses within 0.4 s after it fired")
                  .replaceAll("short on rage", "without enough rage");
                const { firstAt, lastAt } = f.evidence;
                return (
                  <div key={f.id} className="flex flex-wrap items-center gap-2">
                    {inputs &&
                      [...inputs].map(([route, n]) => (
                        <Badge key={route} variant="outline">
                          {route}
                          {n > 1 ? " × " + n : ""}
                        </Badge>
                      ))}
                    <span className="font-medium">{f.title}</span>
                    <span>
                      {reason && typeof firstAt === "number" ? <>
                        {number(firstAt, 2)}{typeof lastAt === "number" && lastAt !== firstAt && "–" + number(lastAt, 2)} s · {reason}
                      </> : f.detail}
                    </span>
                    {trace && inputs && (
                      <a
                        href="#action-history"
                        onClick={() => trace({ command, label, denied: true })}
                        className="text-xs underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
                        aria-label={"Trace denied " + label}
                      >
                        View inputs
                      </a>
                    )}
                  </div>
                );
              })}
            </FramePanel>
          </Frame>
        )}
        {r.timeline?.lanes.length ? (
          <Timeline
            replay={replay}
            trace={r.timeline}
            seconds={t.seconds}
            denied={[
              ...r.presses.filter((p) => p.outcome === "denied" && !historicalPassive(p)),
              ...(r.timeline.deniedAtRelease ?? []),
            ]}
            marks={marks}
            selected={focus}
            select={select}
            inspect={trace}
            rehearsal={ready && selected && focus && (
              <Rehearse app={app} marks={eligible} findings={findings} keys={keys} selected={focus} />
            )}
          />
        ) : (
          <p role="status">This report has no timeline. Try again to record ability windows.</p>
        )}
        {trace && (
          <ActionHistory
            key={history.revision}
            report={r}
            scope={history.scope}
            clear={clearHistory}
          />
        )}
        <Practice findings={unbound} unbound {...practice} />
        {settings && <RecordedSetup settings={settings} />}
        {comparable && <ReportTables report={r} replay={replay} keys={keys} />}
      </div>
    </main>
  );
}
