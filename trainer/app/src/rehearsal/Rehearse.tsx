import { useState, type ReactNode } from "react";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { denialReason, keyLabel } from "../screens/compare";
import type { Finding, SessionReport } from "../../../contracts/engine";
import { choosePlan, type Mark, type RehearsalPlan } from "./plan";
import type { createRehearsal } from "./session";

type Rehearsal = ReturnType<typeof createRehearsal>;
type Props = {
  app: {
    report: () => SessionReport | null;
    rehearsal?: Rehearsal;
    rehearse?: (plan: RehearsalPlan) => boolean;
  };
  marks: Mark[];
  findings?: Finding[];
  selected?: Mark;
  target?: Mark;
  keys: Map<string, string>;
  first?: boolean;
  fallback?: ReactNode;
};

const seconds = (t: number) => t.toFixed(2) + " s";

function Outcome({ plan, rehearsal }: { plan: RehearsalPlan; rehearsal: Rehearsal }) {
  const result = rehearsal.result(plan.id);
  if (!result) return null;
  const delay = result.at !== undefined ? result.at - result.from : undefined;
  const change = delay !== undefined && result.previousDelay !== undefined
    ? result.previousDelay - delay : undefined;
  const prompt = result.queuedAt !== undefined ? result.queuedAt - result.from : delay;
  const step = plan.steps?.[result.completed ?? 0];
  const pause = plan.kind === "pause";
  const grade = pause ? (result.passed ? "Kept attacking" : "Incomplete") + " · " +
    (result.completed ?? 0) + (result.completed === 1 ? " cast" : " casts") + " in " + seconds(plan.end - plan.at) +
    (result.early ? " · wait for Go" : !result.passed ? " · follow each Go" : "")
    : result.wrong ? "Wrong key · use " + keyLabel(step?.key ?? plan.key)
    : result.early ? "Too early · wait for Go"
    : result.late ? "Late · try again sooner"
    : plan.steps && result.passed ? plan.name + " complete · " + plan.steps.length + " of " + plan.steps.length + " steps"
    : prompt !== undefined ? (plan.kind === "contact" ? "Contact" : "Well timed") +
      " · " + (result.queuedAt !== undefined ? "Queued" : plan.kind === "contact" ? "Back" : "Cast") + " in " + seconds(prompt)
    : result.canceled ? "Queue canceled"
    : result.denial ? "Denied · " + denialReason(result.denial)
    : step ? "Incomplete · press " + keyLabel(step.key) + " for " + step.name
    : plan.kind === "contact" ? "Still out of reach" : "No press";
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 lg:col-span-full">
      <Badge variant={result.passed ? "success-light" : "warning-light"}>{grade}</Badge>
      {result.passed && !pause && !plan.steps && plan.timeline.lanes.find((lane) => lane.command === plan.command)?.casts.length === 0 &&
        <span className="text-xs text-muted-foreground">0 casts on pull → 1 in practice at {seconds(result.at!)}</span>}
      {result.passed && result.queuedAt !== undefined && delay !== undefined && <span>Strike in {seconds(delay)}</span>}
      <span className="text-xs text-muted-foreground">
        {result.passed && !pause && change !== undefined && Math.abs(change) >= 0.005 &&
          seconds(Math.abs(change)) + (change > 0 ? " faster" : " slower") + " than last try · "}
        {result.successes} of {result.tries} {result.tries === 1 ? "attempt" : "attempts"} passed
        {result.passed && !pause && result.best !== undefined && result.tries > 1 && " · Best " + seconds(result.best)}
      </span>
    </div>
  );
}

export function Rehearse({ app, marks, findings, keys, selected, target, first = true, fallback }: Props) {
  const [failure, setFailure] = useState<string>();
  const report = app.report();
  const { rehearsal, rehearse } = app;
  if (!report || !rehearsal || !rehearse || report.mode !== "manual" || report.replay) return null;
  const plan = choosePlan(report, marks, keys, selected ?? target, rehearsal.lastPlan, findings);
  if (!plan) return fallback ?? (selected ? (
    <p className="text-xs text-muted-foreground">Use Repeat pull to try this in a full fight.</p>
  ) : null);
  const failed = failure === plan.id;
  const outcome = rehearsal.result(plan.id);
  const label = plan.kind === "pause" ? "pause" : plan.kind === "opener" ? "opener" : plan.kind === "stance" ? plan.name :
    plan.kind === "contact" ? "movement" : target ? seconds(plan.at) : first ? "moment" :
    plan.id.startsWith("no_input.") ? "after a pause" : plan.name;
  const button = (
    <Button
      type="button"
      size="sm"
      variant={first ? "default" : "outline"}
      className="lg:justify-self-end"
      title={"2 s countdown · " + seconds(plan.at) + " · " + plan.name + " · " + keyLabel(plan.key)}
      onClick={() => { if (!rehearse(plan)) setFailure(plan.id); }}
    >
      {failed ? "Retry" : (outcome ? "Repeat " : "Practice ") + label}
    </Button>
  );
  return (
    <>
      {selected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{plan.kind === "swing" && "Queue "}{plan.name}</span>
            <Badge variant="outline">{keyLabel(plan.key)}</Badge>
            <span className="text-xs text-muted-foreground">2 s countdown · wait for Go</span>
          </div>
          {button}
        </div>
      ) : button}
      <Outcome plan={plan} rehearsal={rehearsal} />
      {failed && (
        <div className="flex flex-wrap items-center gap-2 lg:col-span-full">
          <p role="alert">Couldn’t restore this moment. Retry or repeat the pull.</p>
          {fallback}
        </div>
      )}
    </>
  );
}
