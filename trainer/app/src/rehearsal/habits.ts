import type {
  Expectation, Finding, FindingSpan, SessionReport, SessionTimeline, TimeSpan,
} from "../../../contracts/engine";
import { compare, cooldowns, estimate, flaskLock, number } from "../screens/compare";

type Lane = SessionTimeline["lanes"][number];
type Fight = SessionReport & { timeline: SessionTimeline; expectation: Expectation };
const core = new Set(["whirlwind", "bloodthirst", "execute", "heroic_strike"]);
const duration = (s: TimeSpan) => s.end - s.start;
const overlaps = (a: TimeSpan, b: TimeSpan) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
const byStart = (a: TimeSpan, b: TimeSpan) => a.start - b.start;

function moment(trace: SessionTimeline, lane: Lane | undefined, w: TimeSpan, at: number | null): FindingSpan {
  const rage = trace.samples.findLast((s) => s.t <= (at ?? w.start) + 1e-7)?.rage ?? 0;
  return {
    start: w.start, end: w.end, ready: lane?.name ?? "", askedAt: at ?? w.start,
    firstReady: at, rage, readyRage: at == null ? null : rage,
    readySeconds: at == null ? 0 : w.end - at,
    idleSeconds: 0, pressedInstead: [], capLoss: 0, swapLoss: 0,
  };
}

function windows(r: Fight, lane: Lane, from = 0) {
  const ready = lane.ready.map((w) => ({ start: Math.max(from, w.start), end: w.end }))
    .filter((w) => duration(w) >= 0.15);
  const weave = lane.command === "overpower" || lane.command === "rend";
  const advice = lane.advised.map((w) => ({ start: Math.max(from, w.start), end: w.end }))
    .filter((w) => duration(w) >= 0.15);
  const options = (weave || lane.command === "hamstring") && advice.length ? advice : ready;
  const spans = options.map((w) => moment(r.timeline, lane, w, w.start));
  if (lane.command === "heroic_strike") {
    const rage = Number(r.config.rotation.heroicStrikeThreshold);
    const queues = spans.flatMap((w) => {
      const sample = r.timeline.samples.find((s) => s.t >= w.start && s.t < w.end && s.rage >= rage);
      if (!sample || sample.t >= r.timeline.executeAt) return [];
      return [moment(r.timeline, lane, { start: sample.t, end: Math.min(w.end, r.timeline.executeAt) }, sample.t)];
    });
    return queues;
  }
  return spans.length ? spans : [
    moment(r.timeline, lane, { start: from, end: r.tally.seconds }, null),
  ];
}

function gaps(r: Fight) {
  const trace = r.timeline;
  const movements = (trace.movement ?? []).filter(({ t, input }, i, all) => {
    const previous = all[i - 1]?.input;
    return t > 0 && (input.jump || input.forward !== (previous?.forward ?? 0) ||
      input.strafe !== (previous?.strafe ?? 0) || input.turn !== (previous?.turn ?? 0));
  });
  const times = [0, ...r.presses.map((p) => p.t), ...movements.map((m) => m.t), r.tally.seconds]
    .sort((a, b) => a - b);
  const gaps: TimeSpan[] = [];
  for (let i = 1; i < times.length; i++) {
    const start = times[i - 1], end = times[i];
    if (end - start > 3 + 1e-7) gaps.push({ start, end });
  }
  const options = trace.lanes.filter((l) => l.command !== "heroic_strike" &&
    !(l.command === "sunder_armor" && r.config.debuffs.sunderArmor)).flatMap((lane) =>
    lane.advised.flatMap((advice) => lane.ready.flatMap((ready) => {
      const start = Math.max(advice.start, ready.start);
      const end = Math.min(advice.end, ready.end);
      return end > start ? [{ start, end, lane }] : [];
    })),
  ).sort(byStart);
  return gaps.sort((a, b) => duration(b) - duration(a)).map((gap) => {
    const advised = options.find((w) => overlaps(w, gap) >= 0.25);
    const fallback = trace.lanes.filter((l) => core.has(l.command) && l.command !== "heroic_strike")
      .flatMap((lane) => lane.ready.map((w) => ({ ...w, lane })))
      .filter((w) => overlaps(w, gap) >= 0.25)
      .sort((a, b) => Math.max(a.start, gap.start) - Math.max(b.start, gap.start))[0];
    const match = advised ?? fallback;
    const at = match ? Math.max(gap.start, match.start) : null;
    return moment(trace, match?.lane, gap, at);
  });
}

function suggestion(
  id: string, title: string, lane: Lane | undefined, spans: FindingSpan[], evidence: Finding["evidence"],
): Finding {
  return {
    id, title, detail: "", dpsGap: null, severity: "medium", spans,
    evidence: { ...(lane && { command: lane.command, ability: lane.name }), ...evidence },
  };
}

function gapFinding(r: Fight, rows: Finding[]) {
  const spans = gaps(r);
  if (!spans.length) return;
  const first = spans[0];
  const lane = r.timeline.lanes.find((l) => l.name === first.ready);
  const covers = (ranges: TimeSpan[]) => ranges.some((w) => overlaps(w, first) >= duration(first) * 0.7);
  const linked = rows.find((f) => f.id.startsWith("no_input.") &&
    f.spans?.some((w) => Math.abs(w.start - first.start) < 0.01 && Math.abs(w.end - first.end) < 0.01));
  const test = linked && estimate(linked);
  const length = duration(first);
  const duringExecute = first.end >= r.tally.seconds - 1e-6 && first.start <= r.timeline.executeAt &&
    !r.timeline.lanes.find((l) => l.command === "execute")?.casts.length;
  const tied = covers(r.timeline.outOfRange ?? []) || duringExecute;
  const title = spans.length === 1 ? "No presses for " + number(length, 1) + " s"
    : spans.length + " gaps without a press · longest " + number(length, 1) + " s";
  return suggestion("no_input.gaps", title, lane, spans, {
    habit: "gap", seconds: length, priority: 120, related: Number(tied),
    ...(test && spans.length === 1 && { scriptGain: test.effect, scriptError: test.standardError }),
  });
}

function repeatedDenials(r: Fight, observations: Finding[]) {
  const rows: Finding[] = [];
  for (const lane of r.timeline.lanes) {
    const presses = r.presses.filter((p) => p.command === lane.command);
    if (presses.length < 2) continue;
    const denied = presses.filter((p) => p.reason === "cooldown" || p.reason === "gcd" || p.reason === "rage");
    const rage = denied.filter((p) => p.reason === "rage").length > denied.length / 2;
    const observed = observations.find((f) => f.id === "cast." + lane.command);
    const openings = observed?.spans?.filter((s) => s.firstReady != null && s.readySeconds >= 0.15) ?? [];
    const expected = Number(observed?.evidence.expectedCasts ?? 0);
    const short = core.has(lane.command) && expected - lane.casts.length >= 1 && openings.length >= 2 &&
      rage && denied.length >= 2 && denied.length >= presses.length / 2;
    if (!short && (denied.length < 5 || (denied.length < presses.length / 2 && denied.length < r.tally.seconds / 4))) continue;
    const first = denied[0].t;
    const last = denied.at(-1)!.t;
    const spans = short ? openings.sort(byStart) : windows(r, lane, first)
      .filter((s) => s.firstReady != null && s.firstReady <= last)
      .map((s) => ({ ...s, end: Math.min(last, s.end), readySeconds: Math.min(last, s.end) - s.firstReady! }));
    if (!short && !spans.length) spans.push(moment(r.timeline, lane, { start: first, end: last }, null));
    const title = lane.name + (rage ? " pressed without enough rage" : " pressed before it was ready");
    rows.push(suggestion("repeat." + lane.command, title, lane, spans, {
      habit: "repeat", denied: denied.length, rage: Number(rage), priority: 130, first, last,
      ...(short && { main: 1, expectedCasts: expected, yourCasts: lane.casts.length, openings: spans.length }),
      ...(lane.command === "heroic_strike" && rage && {
        threshold: Number(r.config.rotation.heroicStrikeThreshold), presses: presses.length,
      }),
    }));
  }
  return rows;
}

function missedUses(r: Fight, rows: Finding[], replacements: Map<string, Finding>) {
  const trace = r.timeline;
  for (const { own, mean, name } of cooldowns(r.tally, r.expectation.perFight)) {
    if (own || mean <= 0 || name === "Death Wish") continue;
    const lane = trace.lanes.find((l) => l.name === name);
    if (!lane || lane.casts.length || trace.prepCasts?.some((c) => c.command === lane.command)) continue;
    const id = "cast." + lane.command;
    const potion = name.endsWith("Rage Potion");
    if (!potion && (mean < 1 || rows.some((f) => f.id === id && f.spans?.some((s) => s.firstReady != null)))) continue;
    const spans = windows(r, lane);
    if (!potion) {
      if (spans[0]?.firstReady != null) replacements.set(id, suggestion(id, name + " unused", lane, spans, {
        habit: "cooldown", yourCasts: 0, expectedCasts: mean,
      }));
      continue;
    }
    const denied = r.presses.find((p) => p.command === lane.command && p.reason === "cooldown" &&
      flaskLock(trace, p.command, p.t) != null);
    const lock = flaskLock(trace, lane.command, denied?.t ?? r.tally.seconds);
    const chances = spans.flatMap((w) => {
      const sample = trace.samples.find((s) => s.t >= w.start && s.t < w.end && s.rage <= 30);
      return sample && w.firstReady != null ? [moment(trace, lane, { start: sample.t, end: w.end }, sample.t)] : [];
    });
    if (!chances.length && lock == null) continue;
    const wish = trace.lanes.find((l) => l.command === "death_wish")?.casts[0];
    replacements.set(id, suggestion(id, lock != null ? "Diamond Flask blocked " + name : name + " unused",
      lane, chances.length ? chances : spans, {
        habit: "potion", yourCasts: 0, expectedCasts: mean,
        ...(lock != null && { flaskAt: lock }),
        ...(denied && { deniedAt: denied.t }),
        ...(lock != null && wish != null && wish > Math.max(3, r.tally.seconds - 30 + 2) && { wishAt: wish }),
      }));
  }
}

export function habits(report: SessionReport & { expectation?: Expectation }, rows: Finding[]) {
  if (report.config.debuffs.sunderArmor) {
    rows = rows.filter((f) => f.id.startsWith("denied.") ||
      !(f.id.endsWith(".sunder_armor") || f.evidence.command === "sunder_armor" ||
        [f.evidence.ability, f.evidence.keyAbility, f.evidence.firstMove, f.evidence.advised].includes("Sunder Armor")));
  }
  if (!report.timeline || !report.expectation || rows.some((f) => f.evidence.habit)) return rows;
  const r = report as Fight;
  const replacements = new Map<string, Finding>();
  const trace = r.timeline;
  for (const source of compare(r.tally, r.expectation.perFight)) {
    if (source.mean.count < 1) continue;
    const lane = trace.lanes.find((l) => l.command === source.key);
    if (!lane) continue;
    if (lane.casts.length || source.own.count) {
      const id = "cast." + lane.command;
      if (r.tally.dps < r.expectation.dps.p10 && core.has(lane.command) && lane.command !== "heroic_strike" &&
        source.mean.count - source.own.count >= 1 && !rows.some((f) => f.id === id && f.spans?.length)) {
        const chances = windows(r, lane, lane.command === "execute" ? trace.executeAt : 0)
          .filter((w) => w.firstReady != null && w.readySeconds >= 1.5 && !lane.casts.some((t) =>
            t >= w.start && t <= w.end + 1e-7));
        if (chances.length) replacements.set(id, suggestion(id, lane.name + " missed", lane, chances, {
          habit: "rotation", yourCasts: source.own.count, expectedCasts: source.mean.count,
        }));
      }
      continue;
    }
    const id = lane.command === "heroic_strike" ? "rage" :
      lane.command === "overpower" ? "overpower" : "cast." + lane.command;
    const from = lane.command === "execute" ? trace.executeAt : 0;
    const spans = windows(r, lane, from);
    const advised = lane.advised.some((w) => duration(w) >= 0.15);
    const queues = r.tally.utility.find((u) => u.name === "Heroic Strike queues")?.count ?? 0;
    if (id === "rage" && (queues || !spans.length)) continue;
    const title = id === "rage" && r.tally.rageWasted > 0 && !queues ? "Full rage without Heroic Strike"
      : lane.name + " unused";
    const existing = rows.find((f) => f.id === id);
    const script = existing && estimate(existing);
    replacements.set(id, suggestion(id, title, lane, spans, {
      habit: "missing", priority: 125, main: Number(core.has(lane.command)),
      expectedCasts: source.mean.count, yourCasts: 0, sourceDps: source.mean.dps, advised: Number(advised),
      ...(id === "rage" && {
        wasted: r.tally.rageWasted, queued: queues, threshold: Number(r.config.rotation.heroicStrikeThreshold),
      }),
      ...(script && { scriptGain: script.effect, scriptError: script.standardError }),
    }));
  }
  const wishes = r.expectation.perFight.utility.find((u) => u.name === "Death Wish")?.count ?? 0;
  if (wishes >= 1) {
    const lane = trace.lanes.find((l) => l.command === "death_wish");
    if (lane && !lane.casts.length) {
      const from = wishes > 1 ? 0 : Math.max(0, r.tally.seconds - 30);
      replacements.set("cast.death_wish", suggestion("cast.death_wish", "Death Wish unused", lane, windows(r, lane, from), {
        habit: "missing", priority: 130, main: 1, yourCasts: 0, expectedCasts: wishes, from,
      }));
    }
  }
  const sunders = r.expectation.perFight.utility.find((u) => u.name === "Sunder Armor")?.count ?? 0;
  const sunder = trace.lanes.find((l) => l.command === "sunder_armor");
  if (!r.config.debuffs.sunderArmor && sunders >= 1 && sunder && !sunder.casts.length) {
    const spans = windows(r, sunder);
    replacements.set("cast.sunder_armor", suggestion("cast.sunder_armor", "Sunder Armor unused", sunder, spans, {
      habit: "missing", main: 0, priority: 95, yourCasts: 0, expectedCasts: sunders,
      advised: Number(sunder.advised.some((w) => duration(w) >= 0.15)),
    }));
  }
  missedUses(r, rows, replacements);
  const repeated = repeatedDenials(r, rows).filter((f) =>
    !(r.config.debuffs.sunderArmor && f.evidence.command === "sunder_armor"));
  const gap = gapFinding(r, rows);
  const source = rows.flatMap((f) => {
    if (f.id === "rage" && repeated.some((g) => g.evidence.command === "heroic_strike")) return [];
    if (!replacements.has(f.id) && !f.id.startsWith("no_input.")) return [f];
    if (f.evidence.reviewOnly === 1 && !f.id.startsWith("no_input.")) return [];
    if (!estimate(f)) return [];
    return [{ ...f, id: "script." + f.id, spans: undefined }];
  });
  return [...source, ...replacements.values(), ...repeated, ...(gap ? [gap] : [])];
}
