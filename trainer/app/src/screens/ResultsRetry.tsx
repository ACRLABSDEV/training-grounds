import type { Finding } from "../../../contracts/engine";
import { Badge } from "@/components/reui/badge";
import { contact, number, openerSteps, type Attempt } from "./compare";
import type { Report, ResultsApp } from "./coaching";

type Start = ResultsApp["start"];
type Goal = { seed: number; damage: number; finding: Finding; before: number };

const goals = new WeakMap<Start, Goal>();

function measure(f: Finding, r: Report, rows: Finding[]) {
  const trace = r.timeline;
  if (!trace) return;
  const { command, habit, ability } = f.evidence;
  const windows = contact(trace, r.tally.seconds);
  if (f.id === "movement.range" && windows) return {
    label: "Time out of range", value: Math.max(0, windows.range - (windows.approach?.seconds ?? 0)), unit: " s",
  };
  if (f.id === "movement.facing" && windows)
    return { label: "Facing away", value: windows.facing, unit: " s" };
  if (f.id === "opener") {
    const casts = new Set(trace.prepCasts?.map((p) => p.command));
    const steps = openerSteps(f);
    const prepared = steps.filter((name) => {
      const lane = trace.lanes.find((l) => l.name === name);
      return lane && (casts.has(lane.command) || lane.casts.includes(0));
    });
    return { label: "Opener", value: prepared.length, target: steps.length, unit: " of " + steps.length };
  }
  if (habit === "gap") return {
    label: "Longest pause over 3 s", value: Number(rows.find((row) => row.id === f.id)?.evidence.seconds ?? 0), unit: " s",
  };
  if (habit === "repeat") return {
    label: ability + " presses denied", value: r.presses.filter((p) =>
      p.command === command && ["rage", "cooldown", "gcd"].includes(p.reason ?? "")).length, unit: "",
  };
  if (habit === "late") return {
    label: "Late " + ability + " casts", value: Number(rows.find((row) => row.id === f.id)?.evidence.lateCasts ?? 0), unit: "",
  };
  const lane = trace.lanes.find((l) => l.command === command);
  if (!lane) return;
  const target = Math.max(1, Math.round(Number(f.evidence.expectedCasts ?? 1)));
  return { label: lane.name + " casts", value: lane.casts.length, target, unit: "" };
}

export function rememberGoal(start: Start, report: Report, first?: Finding) {
  goals.delete(start);
  if (!first) return;
  const before = measure(first, report, [first])?.value;
  if (before !== undefined) goals.set(start, {
    seed: report.seed, damage: report.tally.damage, finding: first, before,
  });
}

export function RetryGoal({ start, report, previous, rows }: {
  start: Start; report: Report; previous: Attempt; rows: Finding[];
}) {
  const goal = goals.get(start);
  if (!goal || previous.seed !== goal.seed || previous.tally.damage !== goal.damage) return null;
  const result = measure(goal.finding, report, rows);
  if (!result) return null;
  const { label, value, unit, target } = result;
  const before = goal.before;
  const { command, habit, ability } = goal.finding.evidence;
  if ((habit === "repeat" || habit === "late") &&
    !report.timeline?.lanes.find((l) => l.command === command)?.casts.length) return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <Badge variant="outline">Try again</Badge>
      <span>No {ability} cast to compare</span>
    </div>
  );
  const fixed = target ? value >= target : value < 0.005;
  const progress = target ? value > before : value < before;
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <Badge variant={fixed ? "success-light" : "warning-light"}>
        {fixed ? "Fixed" : progress ? "Improved" : "Still to fix"}
      </Badge>
      <span className="font-medium">{label} · {number(before, 1)}{unit} → {number(value, 1)}{unit}</span>
    </div>
  );
}
