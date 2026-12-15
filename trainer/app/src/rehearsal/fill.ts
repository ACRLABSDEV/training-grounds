import type { Finding, Session, SessionReport, TimeSpan } from "../../../contracts/engine";

const eps = 1e-7;

export function fillWindows(session: Session, report: SessionReport, finding: Finding, retimed: Set<number>) {
  const { command, habit, from } = finding.evidence;
  const trace = report.timeline!;
  const gap = habit === "gap";
  const queue = !gap && command === "heroic_strike";
  const burst = !gap && command === "death_wish";
  const secondary = ["rend", "overpower", "hamstring", "sunder_armor"].includes(String(command));
  const threshold = Number(report.config.rotation.heroicStrikeThreshold);
  const reaction = Math.max(0, Number(report.config.rotation.reaction ?? 0.1));
  const fields = finding.spans ?? [];
  const late = habit === "late";
  const periods: TimeSpan[] = late ? fields.map((w) => ({ start: w.firstReady!, end: w.end })) :
    gap || habit === "rotation" ? [...fields].sort((a, b) => a.start - b.start)
    : [{ start: command === "execute" ? trace.executeAt : Number(from ?? 0),
        end: burst || command === "execute" || command === "overpower" ? report.tally.seconds : trace.executeAt }];
  const original = new Set(trace.lanes.flatMap((lane) =>
    lane.casts.filter((t) => t > 0).map((t) => Math.round(t * 1e6))));
  let next = periods[0]?.start ?? Infinity;
  let index = 0;
  let restoreAt = Infinity;
  const frame = () => session.motionFrame?.() ?? session.snapshot();

  function cast(at: number, until: number) {
    const state = frame();
    if (at >= restoreAt - eps) {
      if (state.stance === "battle") session.press("berserker_stance");
      restoreAt = Infinity;
    }
    if (!state.started || state.finished || state.travel || state.inMelee === false || state.facingTarget === false)
      return 0;
    if (queue) {
      if (state.heroicStrikeQueued || state.cleaveQueued || !state.autoAttacking || state.rage < threshold ||
          state.swing.main.remaining + at > report.tally.seconds) return 0;
      return Number(session.press("heroic_strike").outcome === "queued");
    }
    if (state.gcd.remaining > eps) {
      next = Math.max(next, at + state.gcd.remaining + reaction);
      return 0;
    }
    const advice = gap || secondary || habit === "rotation" ? session.advise() : null;
    const target = gap ? advice : String(command);
    if (target === "sunder_armor" && report.config.debuffs.sunderArmor) return 0;
    if (!target || (!gap && (secondary || habit === "rotation") && advice !== target)) return 0;
    if (!gap && !burst && until - at < reaction && original.has(Math.round(until * 1e6))) return 0;
    const weave = target === "overpower" || target === "rend";
    if (weave && state.stance === "berserker") {
      if (session.press("battle_stance").outcome !== "cast") return 0;
      restoreAt = at + 1;
    }
    const available = session.snapshot().commands[target];
    if (!available?.usable) {
      if (!gap && available?.cooldown.remaining) next = Math.max(next, at + available.cooldown.remaining + reaction);
      return 0;
    }
    if (session.press(target).outcome !== "cast") return 0;
    const after = frame();
    const cooldown = !gap ? session.snapshot().commands[target].cooldown.remaining : 0;
    next = Math.max(next, at + Math.max(cooldown, after.gcd.remaining) + reaction);
    return 1;
  }

  return (start: number, end: number) => {
    let cursor = start;
    let count = 0;
    while (index < periods.length || restoreAt < end) {
      const window = periods[index];
      const tick = window ? Math.max(cursor, next, window.start + reaction) : Infinity;
      const at = Math.min(tick, Math.max(cursor, restoreAt));
      if (at >= end - eps) break;
      if (window && at >= window.end - eps) {
        index++;
        next = periods[index]?.start ?? Infinity;
        continue;
      }
      if (at > cursor) session.advance(at - cursor);
      cursor = at;
      if (at >= restoreAt - eps && tick > at + eps) {
        if (frame().stance === "battle") session.press("berserker_stance");
        restoreAt = Infinity;
        continue;
      }
      next = at + Math.max(0.05, Math.min(0.15, reaction));
      const success = cast(at, end);
      if (success && late) retimed.add(Math.round(window.end * 1e6));
      count += success;
    }
    if (cursor < end) session.advance(end - cursor);
    return count;
  };
}
