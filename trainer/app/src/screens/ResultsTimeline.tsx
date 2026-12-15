import { useState, type ReactNode } from "react";
import type { SessionTimeline, TimeSpan } from "../../../contracts/engine";
import { Frame, FramePanel, FrameHeader, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import {
  clockTicks,
  denialReason,
  number,
  rangeLabel,
  instead,
  pressLabel,
  swapWindows,
  preparation,
  recorded,
} from "./compare";
import type { Mark, Report } from "./coaching";
import { response } from "../rehearsal/cues";
import { routeLabel, type HistoryScope } from "./compareHistory";

export function markTitle(mark: Mark) {
  const f = mark.finding;
  if (f.id.startsWith("no_input.")) return "No input";
  if (f.id === "opener") return "Preparation";
  if (f.id === "movement.range") return "Out of range";
  if (f.id === "movement.facing") return "Facing away";
  if (f.id === "stance.return") return "Stance return";
  return String(f.evidence.ability ?? f.title);
}

export function Response({ mark }: { mark: Mark }) {
  const { span: s } = mark;
  const decision = mark.finding.evidence.reviewOnly === 1;
  if (!s.ask && !s.answer) return <span>{instead(s)}</span>;
  return (
    <span>
      {s.ask && (
        <>
          {decision && "Advisor suggested "}
          {recorded(mark.finding) && mark.finding.spans?.[0] === s && "Opening for "}
          {s.ask}
          {mark.finding.id !== "opener" &&
            s.askedAt != null &&
            " at " + number(s.askedAt, decision ? 3 : 2) + " s"}
        </>
      )}
      {s.ask && " → "}
      {response(s.answer) || "No response"}
      {s.answeredAt != null && " at " + number(s.answeredAt, decision ? 3 : 2) + " s"}
    </span>
  );
}

function MomentDetail({ mark }: { mark: Mark }) {
  const { finding: f, span: s } = mark;
  const absent = f.evidence.habit === "missing" && s.firstReady == null;
  return (
    <div
      className="flex flex-col gap-1 text-xs"
      aria-live="polite"
      id="moment-detail"
      tabIndex={-1}
    >
      <span className="font-semibold text-sm">{markTitle(mark)} · {absent ? "No recorded opportunity" : rangeLabel(s)}</span>
      {s.ask && !f.evidence.habit && !f.id.startsWith("movement.") && <Response mark={mark} />}
      {s.firstReady != null && !f.evidence.prerequisite && !f.id.startsWith("movement.") && (
        <span>
          {f.id === "starved" ? "Available without that queue at " : s.ready + " ready at "}
          {number(s.firstReady, 2)} s
          {s.readyRage != null && " with " + number(s.readyRage, 1) + " rage"}
        </span>
      )}
      {s.refused && <span>{pressLabel(s.refused)}</span>}
      {s.swapLoss > 0 && <span>{number(s.swapLoss, 1)} rage lost on swaps</span>}
      {f.id !== "opener" && !f.id.startsWith("movement.") && s.pressedInstead.length > 0 && (
        <span className="text-muted-foreground">{instead(s, true)}</span>
      )}
    </div>
  );
}

export function Timeline({
  replay,
  trace,
  seconds,
  marks,
  selected,
  select,
  denied,
  inspect,
  rehearsal,
}: {
  replay: boolean;
  trace: SessionTimeline;
  seconds: number;
  marks: Mark[];
  selected: Mark | undefined;
  select: (mark: Mark) => void;
  denied: Report["presses"];
  inspect?: (scope?: HistoryScope) => void;
  rehearsal?: ReactNode;
}) {
  const pct = (t: number) => Math.max(0, Math.min(100, (t / seconds) * 100)) + "%";
  const position = (s: TimeSpan) => ({ left: pct(s.start), width: pct(s.end - s.start) });
  const ticks = clockTicks(seconds);
  const prep = preparation(trace, (p) => routeLabel(p, false));
  const gaps = marks.filter((m) => m.finding.id.startsWith("no_input."));
  const [all, showAll] = useState(false);
  const forLane = (name: string) => marks.filter((m) => markTitle(m) === name);
  const active = trace.lanes.filter(
    (l) => l.casts.length || forLane(l.name).length || denied.some((p) => p.command === l.command),
  );
  const available = trace.lanes.filter(
    (l) => active.includes(l) || (l.ready.length || l.advised.length) &&
      ["bloodthirst", "whirlwind", "execute", "overpower", "heroic_strike", "cleave", "rend", "hamstring"].includes(l.command),
  );
  const lanes = all ? available : active;
  const extras = new Map<string, Mark[]>();
  for (const m of marks) {
    const label = markTitle(m);
    if (lanes.some((lane) => lane.name === label)) continue;
    const row = extras.get(label) ?? [];
    row.push(m);
    extras.set(label, row);
  }
  const movement = new Map<string, TimeSpan[]>([
    ["Out of range", trace.outOfRange ?? []],
    ["Facing away", trace.wrongFacing ?? []],
    ["In front", trace.inFront ?? []],
  ]);
  movement.forEach((ranges, label) => {
    if (ranges.length && !extras.has(label)) extras.set(label, []);
  });
  const swaps = lanes.some(
    (l) => (l.command === "overpower" || l.command === "rend") && swapWindows(l).length,
  );
  const marker = (mark: Mark, i: number) => {
    const { span } = mark;
    if (mark.finding.evidence.habit === "missing" && span.firstReady == null) return null;
    const label = markTitle(mark) + " at " + rangeLabel(span);
    return (
      <a
        key={i}
        href="#moment-detail"
        title={label}
        aria-label={label}
        aria-current={selected?.span === span ? "location" : undefined}
        onClick={() => select(mark)}
        style={position(span)}
        className="absolute inset-y-0 min-w-1 border-x border-b-2 border-amber-700 bg-amber-600/10 transition-colors hover:bg-amber-500/30 focus-visible:z-10 focus-visible:outline focus-visible:outline-ring aria-[current]:bg-amber-500/40 dark:border-amber-400 dark:bg-amber-400/10 dark:hover:bg-amber-400/30 dark:aria-[current]:bg-amber-400/40"
      />
    );
  };
  return (
    <Frame spacing="default" id="session-timeline" tabIndex={-1}>
      <FrameHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <FrameTitle>{replay ? "Simulated timeline" : "Session timeline"}</FrameTitle>
            <a
              href="#session-results"
              className="text-xs underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
            >
              Back to results
            </a>
            {available.length > active.length && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={all}
                onClick={() => showAll(!all)}
              >
                {all
                  ? "Active only"
                  : "Show " + (available.length - active.length) + ((available.length - active.length) === 1 ? " unused attack" : " unused attacks")}
              </Button>
            )}
          </div>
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
            {swaps && (
              <span className="flex items-center gap-1">
                <span className="w-4 border-b-2 border-dashed border-sky-700 dark:border-sky-300" />
                Switch stance
              </span>
            )}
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
        {selected && <MomentDetail mark={selected} />}
        {selected && inspect && (
          <div>
            <a
              href="#action-history"
              onClick={() => {
                select(selected);
                inspect({ mark: selected });
              }}
              className="text-xs underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
            >
              View actions around this moment
            </a>
          </div>
        )}
        {rehearsal}
        {prep.length > 0 && (
          <div className="text-xs text-muted-foreground">
            Preparation from entering the yard — {prep.join("  /  ")}
            {trace.pullAt != null && "  /  " + number(trace.pullAt, 2) + " s pull"}
          </div>
        )}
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
            {[...extras].map(([name, items]) => (
              <div className="contents" key={name}>
                <span className="font-medium">{name}</span>
                <div className="relative h-5 border-b border-border/60">
                  {ticks.map((t) => (
                    <span
                      key={t}
                      className="absolute inset-y-0 border-l"
                      style={{ left: pct(t) }}
                    />
                  ))}
                  {movement.get(name)?.map((span, i) => (
                    <span
                      key={i}
                      style={position(span)}
                      title={
                        name +
                        " " +
                        rangeLabel(span) +
                        " (" +
                        number(span.end - span.start, 2) +
                        " s)"
                      }
                      className="absolute inset-y-0.5 bg-muted-foreground/40"
                    />
                  ))}
                  {items.map(marker)}
                </div>
              </div>
            ))}
            {lanes.map((l) => {
              const results = forLane(l.name);
              const before = trace.prepCasts?.filter((c) => c.command === l.command).length ?? 0;
              const refusals = denied.filter((p) => p.command === l.command);
              return (
                <div key={l.command} className="contents">
                  <span className="flex items-center justify-between gap-1">
                    {inspect && (l.casts.length > 0 || refusals.length > 0) ? (
                      <a
                        href="#action-history"
                        onClick={() => inspect({ command: l.command, label: l.name })}
                        aria-label={"View " + l.name + " actions"}
                        className="underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
                      >
                        {l.name}
                      </a>
                    ) : (
                      <span className={results.length ? "font-medium" : "text-muted-foreground"}>
                        {l.name}
                      </span>
                    )}
                    <span className="text-muted-foreground" title={before ? before + " before the pull, " + l.casts.length + " in combat" : undefined}>
                      {l.casts.length + before}{before > 0 && " incl. prep"}
                    </span>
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
                    {l.casts.map((t, i) => {
                      const title = l.name + " cast at " + number(t, 2) + " s";
                      const bar = "absolute inset-y-0.5 w-1 -translate-x-1/2 bg-foreground";
                      return inspect && trace.history?.length ? (
                        <a
                          key={i}
                          title={title}
                          aria-label={"Open " + title}
                          href="#action-history"
                          onClick={() => inspect({ command: l.command, label: l.name, at: t })}
                          style={{ left: pct(t) }}
                          className="absolute inset-y-0 flex w-3 -translate-x-1/2 justify-center py-0.5 hover:bg-muted focus-visible:z-10 focus-visible:outline focus-visible:outline-ring"
                        >
                          <span className="w-1 bg-foreground" />
                        </a>
                      ) : (
                        <span key={i} title={title} style={{ left: pct(t) }} className={bar} />
                      );
                    })}
                    {refusals.map((p, i) => {
                      const reason = p.reason ? " (" + denialReason(p.reason, trace, p.command, p.t) + ")" : "";
                      const title = [l.name + " denied at " + number(p.t, 2) + " s" + reason, routeLabel(p, false)]
                        .filter(Boolean).join(" — ");
                      const icon = "absolute inset-y-0 w-3 -translate-x-1/2 bg-background text-center font-semibold";
                      return inspect ? (
                        <a
                          key={i}
                          title={title}
                          aria-label={"Open " + title}
                          href="#action-history"
                          onClick={() => inspect({ command: l.command, label: l.name, denied: true, at: p.t })}
                          style={{ left: pct(p.t) }}
                          className={icon + " hover:bg-muted focus-visible:z-10 focus-visible:outline focus-visible:outline-ring"}
                        >
                          ×
                        </a>
                      ) : (
                        <span key={i} title={title} style={{ left: pct(p.t) }} className={icon}>×</span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          {inspect && "Open a cast or a denied press to see the recorded input. "}Blue bars
          show legal casts. {swaps && "Dashed bars require a stance change. "}
          {marks.length > 0 && "A review window can include time waiting for rage or a cooldown."}
        </div>
      </FramePanel>
    </Frame>
  );
}
