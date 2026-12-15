import type { Finding, FindingSpan, SessionReport, SessionTimeline, Snapshot } from "../../../contracts/engine";
import { openerSteps, recorded, recordedDrill, reviewOnly } from "../screens/compare";

export type Mark = { finding: Finding; span: FindingSpan };

export type DrillStep = { command: string; name: string; key: string };

export type RehearsalPlan = {
  timeline: SessionTimeline;
  id: string;
  command: string;
  name: string;
  key: string;
  at: number;
  end: number;
  testedAt?: number;
  kind: "cast" | "contact" | "swing" | "opener" | "stance" | "pause";
  options?: DrillStep[];
  steps?: DrillStep[];
};

function idOf({ finding, span }: Mark) {
  return [finding.id, span.start, span.end].join("/");
}

function directCast(id: string) {
  return id.startsWith("cast.") || id === "overpower" || id === "rage";
}

function unsupported(finding: Finding) {
  if (finding.evidence.habit) return false;
  if (finding.evidence.correction === "prep" || reviewOnly(finding)) return true;
  if (finding.evidence.method !== "recorded")
    return !finding.evidence.method && typeof finding.evidence.effect === "number";
  return !recordedDrill(finding);
}

function target(report: SessionReport, { finding, span }: Mark, keys: Map<string, string>): RehearsalPlan | undefined {
  const timeline = report.timeline;
  if (!timeline || finding.evidence.key === "Unbound" || unsupported(finding)) return;
  const id = idOf({ finding, span });
  if (finding.id === "opener") {
    const names = openerSteps(finding);
    const steps: DrillStep[] = [];
    for (const name of names) {
      const lane = timeline.lanes.find((item) => item.name === name);
      const key = keys.get(name);
      if (!lane || !key) return;
      steps.push({ name, key, command: lane.command });
    }
    if (!steps.length || steps.at(-1)?.command !== "intercept") return;
    return { timeline, id, kind: "opener", command: steps[0].command, name: "Opener",
      key: steps.map((step) => step.key).join(" → "), steps, at: 0, end: 12 };
  }
  const end = Math.min(report.tally.seconds, span.end);
  const ask = Math.max(span.start, span.askedAt ?? span.start);
  if (!Number.isFinite(ask) || ask < 0 || !Number.isFinite(end) || end <= ask) return;
  const command = finding.id === "movement.range" ? "move" : finding.id === "movement.facing" ? "face" : null;
  if (command) {
    const key = keys.get(command);
    if (!key || end - ask < 0.4) return;
    const stop = finding.evidence.stoppedAt;
    const at = typeof stop === "number" && stop >= ask && stop < end - 0.4
      ? stop + 0.05 : ask + Math.min(0.3, (end - ask) / 3);
    const name = command === "move" ? "Get back in melee range" : "Face the target in melee range";
    return { timeline, id, at, end: Math.min(end, at + 4), name, key, command, kind: "contact" };
  }
  if (finding.id === "stance.rage" || finding.id === "stance.return") {
    const lane = timeline.lanes.find((l) => l.command === "berserker_stance");
    const key = lane && keys.get(lane.name);
    const window = lane?.ready.find((w) => Math.min(w.end, span.end) - Math.max(w.start, span.start) >= 0.15);
    if (key && lane && window) {
      const at = Math.max(window.start, span.start);
      return { timeline, id, command: lane.command, name: lane.name, key, at,
        end: Math.min(report.tally.seconds, at + 3.5), kind: "cast" };
    }
  }
  const ability = finding.evidence.habit ? span.ready : finding.evidence.ability ?? finding.evidence.firstMove;
  const attack = timeline.lanes.find((item) => item.name === ability);
  if (finding.evidence.habit === "gap") {
    if (!attack || span.firstReady == null || end - span.start < 3) return;
    const options = timeline.lanes.flatMap(({ name, command }) => {
      const key = keys.get(name);
      if (!key || key.includes(" → ") || command.endsWith("_stance") ||
        (report.config.debuffs.sunderArmor && command === "sunder_armor")) return [];
      return [{ name, command, key }];
    });
    const first = options.find((step) => step.command === attack.command);
    if (!first) return;
    return { timeline, id, kind: "pause", at: span.start, end, ...first, options };
  }
  if (finding.evidence.habit === "potion" && finding.evidence.flaskAt != null) return;
  if (attack && (attack.command === "overpower" || attack.command === "rend")) {
    const key = keys.get(attack.name);
    if (!key || !key.includes(" → ")) return;
    const [enter, hit, back] = key.split(" → ");
    if (!enter || !hit || !back) return;
    const at = span.firstReady ?? ask;
    const swap = report.presses.findLast((p) => p.outcome === "cast" && p.t <= at + 1e-7 &&
      (p.command === "battle_stance" || p.command === "berserker_stance"));
    const start = swap?.command === "battle_stance" ? swap.t : at;
    if (at - start > 3 || report.tally.seconds - start < 1) return;
    const steps = [
      { command: "battle_stance", name: "Battle Stance", key: enter },
      { command: attack.command, name: attack.name, key: hit },
      { command: "berserker_stance", name: "Berserker Stance", key: back },
    ];
    return { timeline, id, kind: "stance", command: attack.command, name: attack.name, key,
      at: start, end: Math.min(report.tally.seconds, at + 5), steps };
  }
  if (finding.evidence.habit) {
    const lane = timeline.lanes.find((item) => item.name === span.ready);
    const at = span.firstReady;
    if (!lane || at == null) return;
    const key = keys.get(lane.name);
    const until = Math.min(report.tally.seconds, at + (lane.command === "heroic_strike" ? 3.5 : 3));
    if (!key || until - at < 0.15) return;
    return { timeline, id, kind: lane.command === "heroic_strike" ? "swing" : "cast",
      command: lane.command, name: lane.name, key, at, end: until };
  }
  if (!directCast(finding.id) && !finding.id.startsWith("no_input.") && finding.id !== "stance.return") return;
  const name = finding.evidence.ability ?? finding.evidence.firstMove;
  if (finding.evidence.keyAbility && finding.evidence.keyAbility !== name) return;
  const lane = timeline.lanes.find((item) => item.name === name);
  if (!lane) return;
  const key = keys.get(lane.name);
  if (!key) return;
  const kind = lane.command === "heroic_strike" ? "swing" : "cast";
  const testedAt = recorded(finding)?.testedAt;
  for (const window of lane.ready) {
    const at = Math.max(window.start, ask);
    const until = Math.min(end, window.end, at + 3);
    if (until - at < 0.15 || testedAt !== undefined && !(testedAt >= at && testedAt < until)) continue;
    const original = lane.casts.find((t) => t >= at);
    if (original !== undefined && original < until) continue;
    return { timeline, id, kind, command: lane.command, name: lane.name, key, at, end: until, testedAt };
  }
}

export function choosePlan(
  report: SessionReport, marks: Mark[], keys: Map<string, string>, selected?: Mark, repeat?: RehearsalPlan,
  findings: Finding[] = marks.map(({ finding }) => finding),
): RehearsalPlan | undefined {
  if (report.mode !== "manual" || report.replay) return;
  const blocked = new Set(findings.filter((f) => directCast(f.id) && unsupported(f))
    .map((f) => f.evidence.ability));
  const current = (mark: Mark) => {
    const plan = target(report, mark, keys);
    return plan && (mark.finding.evidence.habit || plan.testedAt !== undefined || !blocked.has(plan.name))
      ? plan : undefined;
  };
  if (selected) {
    const mark = marks.find((item) => idOf(item) === idOf(selected));
    return mark && current(mark);
  }
  if (repeat && repeat.timeline === report.timeline) {
    const mark = marks.find((item) => idOf(item) === repeat.id);
    const plan = mark && current(mark);
    if (plan && plan.command === repeat.command) return plan;
  }
  for (const mark of marks) {
    const plan = current(mark);
    if (plan) return plan;
  }
}

export function canResume(plan: RehearsalPlan, frame: Snapshot) {
  if (!frame.started || frame.finished || frame.t + 1e-8 < plan.at || frame.t >= plan.end) return false;
  if (plan.kind === "pause") return true;
  if (plan.kind === "stance") return frame.stance === "berserker" && !!frame.commands.battle_stance?.usable;
  if (plan.kind === "contact")
    return !frame.travel && (plan.command === "move" ? frame.inMelee === false :
      frame.inMelee && frame.facingTarget === false);
  if (plan.kind === "swing" && (frame.heroicStrikeQueued || !frame.autoAttacking ||
    frame.t + frame.swing.main.remaining > plan.end)) return false;
  return frame.commands[plan.command]?.usable;
}
