import type { CombatHistoryEntry, PressResult, SessionReport } from "../../../contracts/engine";
import type { Mark } from "./coaching";
import { denialReason, historicalPassive, keyLabel, number } from "./compare";
import { shortKey } from "../input/binds";

export function routeLabel(p: PressResult, verbose = true) {
  const route = p.route;
  if (!route) return;
  const key = route.key
    ?.replace("MOUSEWHEELUP", "Wheel up")
    .replace("MOUSEWHEELDOWN", "Wheel down");
  const input =
    route.source === "slot"
      ? "Clicked"
      : key
        ? key.startsWith("Wheel ")
          ? key
          : "Key " + keyLabel(shortKey(key))
        : route.source === "target"
          ? "Target"
          : undefined;
  return [
    input,
    verbose && route.slot != null ? "Slot " + route.slot : undefined,
    route.stance[0].toUpperCase() + route.stance.slice(1) + " Stance",
    route.macro,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function deniedRoutes(report: SessionReport, verbose = true) {
  const all = [...report.presses, ...(report.timeline?.deniedAtRelease ?? [])];
  const groups = new Map<string, Map<string, number>>();
  for (const p of all) {
    if (p.outcome !== "denied" || historicalPassive(p)) continue;
    const label = routeLabel(p, verbose);
    if (!label) continue;
    const routes = groups.get(p.command) ?? new Map<string, number>();
    routes.set(label, (routes.get(label) ?? 0) + 1);
    groups.set(p.command, routes);
  }
  return groups;
}

type Event = CombatHistoryEntry;
export type HistoryLine = {
  event: Event;
  label: string;
  reason?: string;
  parent?: string;
  trigger?: string;
  depth: number;
};
export type HistoryRow = {
  id: string;
  first: Event;
  lines: HistoryLine[];
  press?: PressResult;
  route?: string;
  damage: number;
  hits: number;
  search: string;
};
export type HistoryScope = { mark: Mark } | {
  command: string;
  label: string;
  denied?: boolean;
  at?: number;
};

function description(event: Event, names: Map<string, string>) {
  const name =
    event.label ||
    (event.command && names.get(event.command)) ||
    (event.command ?? event.source ?? event.kind).replace(/^Empty slot \d+$/, "Empty binding").replaceAll("_", " ");
  if (/\((main|off) hand\)/i.test(name)) return name;
  return (
    name + (event.hand === "off" ? " (off hand)" : event.hand === "main" ? " (main hand)" : "")
  );
}

export function buildHistory(report: SessionReport) {
  const timeline = report.timeline;
  const events = timeline?.history ?? [];
  const names = new Map(timeline?.lanes.map((lane) => [lane.command, lane.name]));
  const presses = [...(timeline?.prepPresses ?? []), ...report.presses].filter(
    (p) => !historicalPassive(p),
  );
  const linked = new Map<number, PressResult>();
  const used = new Set<PressResult>();
  const rows: HistoryRow[] = [];
  const seen = new Map<number, { row: HistoryRow; line: HistoryLine }>();
  const duplicates = new Set<number>();
  const ids = new Set<number>();
  let gaps = 0;
  for (const e of events) {
    if (ids.has(e.id)) duplicates.add(e.id);
    ids.add(e.id);
  }
  for (const p of presses) {
    if (p.historyId == null) continue;
    if (linked.has(p.historyId)) duplicates.add(p.historyId);
    linked.set(p.historyId, p);
  }

  function attach(event: Event, direct?: PressResult) {
    const valid = !duplicates.has(event.id);
    const parent = valid && event.parentId != null ? seen.get(event.parentId) : undefined;
    const trigger = valid && event.triggerId != null ? seen.get(event.triggerId) : undefined;
    if (!valid || (event.parentId != null && !parent) || (event.triggerId != null && !trigger))
      gaps++;
    const origin = valid && event.kind === "press" ? linked.get(event.id) : undefined;
    const press = direct ?? (origin && origin.command === event.command ? origin : undefined);
    if (press) used.add(press);
    const label = description(event, names);
    const line: HistoryLine = {
      event,
      label,
      reason: event.reason && denialReason(event.reason, timeline, event.command, event.t),
      parent: parent?.line.label,
      trigger: trigger && trigger.line.label + " at " + number(trigger.line.event.t, 3) + " s",
      depth: parent ? parent.line.depth + 1 : 0,
    };
    const row: HistoryRow = parent?.row ?? {
      id: valid ? String(event.id) : event.id + "-" + rows.length,
      first: event,
      lines: [],
      press,
      route: press && routeLabel(press),
      damage: 0,
      hits: 0,
      search: "",
    };
    if (!parent) rows.push(row);
    row.lines.push(line);
    if (event.kind === "damage") {
      if (event.amount == null || !Number.isFinite(event.amount)) gaps++;
      row.damage += event.amount ?? 0;
      row.hits++;
    }
    if (valid) seen.set(event.id, { row, line });
  }
  for (const e of events) attach(e);
  let localId = -1;
  for (const p of presses) {
    if (used.has(p) || (!events.length && !p.route)) continue;
    if (events.length && !p.clientOnly) gaps++;
    const prep = timeline?.prepPresses?.includes(p);
    const t = prep ? p.t - (timeline?.pullAt ?? 0) : p.t;
    attach(
      {
        kind: "press",
        id: localId--,
        t,
        command: p.command,
        outcome: p.outcome,
        reason: p.reason,
        ...(prep && { prep: true }),
      },
      p,
    );
  }
  rows.sort((a, b) => {
    const delta = a.first.t - b.first.t;
    const left = a.press?.route, right = b.press?.route;
    if (Math.abs(delta) > 1e-7 || !left || !right) return delta;
    return left.sequence - right.sequence || left.step - right.step;
  });
  for (const row of rows) {
    row.search = [
      row.route,
      row.press?.route?.key,
      row.press?.detail,
      ...row.lines.flatMap(({ event: e, label, reason, trigger }) => [
        label,
        e.command,
        e.source,
        e.kind,
        e.outcome,
        e.reason, reason,
        number(e.t, 3),
        trigger,
      ]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }
  const damage = rows.reduce((n, row) => n + row.damage, 0);
  const reconciled = events.length > 0 && Math.abs(damage - report.tally.damage) < 1e-5;
  return { rows, damage, reconciled, gaps, captured: events.length > 0 };
}

export function inScope(row: HistoryRow, scope?: HistoryScope) {
  if (!scope) return true;
  if ("command" in scope)
    return row.lines.some(
      ({ event: e }) =>
        e.command === scope.command &&
        (!scope.denied || e.outcome === "denied") &&
        (scope.at == null || (!e.prep && Math.abs(e.t - scope.at) < 1e-6 &&
          (scope.denied || e.kind === "cast"))),
    );
  const { span, finding } = scope.mark;
  if (finding.id === "opener") return !!row.first.prep;
  const start = Math.min(span.start, span.refused?.t ?? span.start);
  const end = Math.max(span.end, span.answeredAt ?? span.end);
  return row.lines.some(({ event: e }, i) =>
    (i === 0 || e.kind === "cast" || e.kind === "release") &&
    !e.prep && e.t >= start - 1e-7 && e.t <= end + 1e-7);
}
