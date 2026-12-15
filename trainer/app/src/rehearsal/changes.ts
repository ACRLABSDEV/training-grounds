import type {
  Expectation, Finding, FindingSpan, MotionSample, PressResult, SessionReport, TrainerEngine,
} from "../../../contracts/engine";
import { scriptedOpening } from "../setup/opening";
import { habits } from "./habits";
import { fillWindows } from "./fill";

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function latePresses(report: SessionReport, f: Finding) {
  const lane = report.timeline?.lanes.find((l) => l.command === f.evidence.command);
  if (!lane || !f.spans || f.evidence.prerequisite) return [];
  const minimum = Math.max(0.5, Number(report.config.rotation.reaction));
  return f.spans.filter((s) =>
    s.firstReady != null && s.end - s.firstReady >= minimum - 1e-7 &&
    lane.ready.some((w) => w.start <= s.firstReady! + 1e-7 && w.end >= s.end - 1e-7) &&
    lane.advised.some((w) => w.start <= s.firstReady! + 1e-7 && w.end >= s.end - 1e-7) &&
    lane.casts.some((t) => close(t, s.end)) &&
    report.presses.some((p) => p.command === lane.command && p.outcome === "cast" && close(p.t, s.end)),
  ).sort((a, b) => a.start - b.start);
}

export function practiceWindows(report: SessionReport & { expectation?: Expectation }, rows: Finding[]): Finding[] {
  if (report.mode !== "manual" || report.replay || !report.timeline) return rows;
  return habits(report, rows).map((row): Finding => {
    const f = row.evidence.command === "execute" ? {
      ...row, evidence: { ...row.evidence, executePercent: report.config.encounter.executeFraction * 100 },
    } : row;
    if (f.evidence.habit || f.evidence.lateCasts || f.evidence.prerequisite) return f;
    const spans = f.id === "cast.bloodthirst" || f.id === "cast.whirlwind" ? latePresses(report, f) : [];
    if (spans.length < 2) {
      const e = f.evidence;
      const shortfall = (f.id === "cast.bloodthirst" || f.id === "cast.whirlwind" || f.id === "cast.execute") &&
        Number(e.expectedCasts) - Number(e.yourCasts) >= 1;
      if (e.reviewOnly && !shortfall) return f;
      if (!["bloodthirst", "whirlwind", "execute", "heroic_strike", "rend", "overpower", "hamstring", "sunder_armor"]
        .includes(String(e.command)) || (!f.id.startsWith("cast.") && f.id !== "rage" && f.id !== "overpower") ||
        !e.ability) return f;
      const openings = f.spans?.filter((w) => w.firstReady != null && w.end - w.firstReady >=
        (shortfall ? 0.15 : 0.35)).sort((a, b) => a.start - b.start);
      if (!openings?.length || (!shortfall && openings.length < 2 && f.id !== "rage" &&
          openings[0].end - openings[0].firstReady! < 1.6)) return f;
      return {
        ...f, dpsGap: null, spans: openings, title: e.ability + (shortfall ? " missed" : " delayed"),
        evidence: {
          habit: "rotation", command: e.command, ability: e.ability, priority: 90,
          yourCasts: e.yourCasts, expectedCasts: e.expectedCasts,
          ...(f.id === "rage" && { wasted: e.wasted, threshold: Number(report.config.rotation.heroicStrikeThreshold) }),
        },
      };
    }
    const first = spans[0];
    const name = String(f.evidence.ability);
    const evidence: Finding["evidence"] = {
      ability: name, command: f.evidence.command, lateCasts: spans.length,
      priority: 130, habit: "late", yourCasts: f.evidence.yourCasts, cost: first.cost ?? "",
      correctionAt: first.firstReady!, originalAt: first.end,
    };
    return {
      ...f, spans, evidence, dpsGap: null,
      title: name + " late " + spans.length + " times",
      detail: "Press as soon as it’s ready and advised.",
    };
  });
}

type Input = { at: number; press?: PressResult; motion?: MotionSample; change?: boolean; prep?: boolean; checkContact?: boolean };
type Edit = { inputs: Input[]; trial: string; fill?: Finding; stoppedAt?: number };

function inputsOf(report: SessionReport) {
  const trace = report.timeline!;
  const pull = trace.pullAt ?? 0;
  const presses: Input[] = [
    ...(trace.prepPresses ?? []).map((press) => ({ at: press.t - pull, press, prep: true })),
    ...report.presses.map((press) => ({ at: press.t, press })),
  ].filter(({ press }) => !press.clientOnly);
  const movement = trace.movement ?? [];
  const inputs: Input[] = [];
  if (movement.every((m) => m.beforePress != null)) {
    let index = 0;
    for (const motion of movement) {
      const until = motion.beforePress!;
      if (!Number.isSafeInteger(until) || until < index || until > presses.length) return;
      while (index < until) inputs.push(presses[index++]);
      inputs.push({ at: motion.t, motion });
    }
    while (index < presses.length) inputs.push(presses[index++]);
  } else {
    inputs.push(...presses);
    for (const motion of movement) inputs.push({ at: motion.t, motion });
    const order = (v: Input) => v.prep ? 0 : v.motion ? 1 : 2;
    inputs.sort((a, b) => a.at - b.at || order(a) - order(b));
  }
  if (inputs.some((v, i) => !Number.isFinite(v.at) || v.at < -pull - 1e-6 ||
    (i > 0 && v.at < inputs[i - 1].at - 1e-6))) return;
  return inputs;
}

function retreat(inputs: Input[], span: FindingSpan): Edit | undefined {
  const path = inputs.filter((v) => v.motion);
  const from = path.findLastIndex((v) => v.at <= span.start && v.motion!.input.forward < 0);
  if (from < 0 || path[from].at < 0 || path[from - 1]?.motion?.input.forward) return;
  const turn = path.findIndex((v, i) => i > from && v.motion!.input.forward > 0);
  const stop = path.findIndex((v, i) => i > turn && v.motion!.input.forward === 0);
  if (turn < 0 || stop < 0 || path[turn].at >= span.end ||
    path[stop].at > span.end + 0.5) return;
  const trip = path.slice(from, stop);
  if (trip.some(({ motion }, i) => {
    const m = motion!.input;
    return m.turn || m.strafe || m.jump || m.facing != null ||
      (i > 0 && i + from < turn && m.forward !== 0) || (i + from >= turn && m.forward <= 0);
  })) return;
  const stoppedAt = path[stop].at;
  if (stoppedAt < span.end - 1e-7) {
    if (stop !== path.length - 1 || stoppedAt + 0.15 >= span.end) return;
    return {
      stoppedAt,
      inputs: inputs.map((v) => v === path[stop] ? { ...v, at: stoppedAt + 0.15, checkContact: true } : v)
        .sort((a, b) => a.at - b.at),
      trial: "Walked forward for 0.15 s longer to get back in reach.",
    };
  }
  const corrected = new Set(trip);
  return {
    inputs: inputs.map((v) => v.motion && corrected.has(v)
      ? { ...v, motion: { ...v.motion, input: { ...v.motion.input, forward: 0 } } } : v),
    trial: "Stayed in melee for this retreat.",
  };
}

function correction(engine: TrainerEngine, report: SessionReport, inputs: Input[], f: Finding): Edit | undefined {
  if (!f.spans?.length) return;
  const { habit } = f.evidence;
  if (habit === "repeat" && f.evidence.command === "heroic_strike" && f.evidence.threshold != null) {
    return {
      inputs: inputs.filter((v) => v.press?.command !== "heroic_strike"),
      trial: "Replaced repeated Heroic Strike presses with one queue per swing at the configured rage threshold.",
      fill: f,
    };
  }
  if (habit === "missing" || habit === "gap" || habit === "rotation") {
    const trial = habit === "gap" ? "Followed the trainer through each pause." :
      f.id === "rage" ? "Queued each available swing at the configured rage threshold." :
        "Used " + f.evidence.ability + " at each missed opportunity.";
    return { inputs, trial, fill: f };
  }
  if (f.id === "movement.range") return retreat(inputs, f.spans[0]);
  if (f.id === "opener" && f.evidence.emptyPrep === 1) {
    const approach = inputs.filter((v) => v.at < 0);
    if (report.timeline?.prepPresses?.some((p) => !p.clientOnly) || !approach.length ||
      approach.some(({ motion }) => !motion || motion.input.turn || motion.input.strafe ||
        motion.input.jump || motion.input.facing != null || motion.input.forward < 0)) return;
    const { steps } = scriptedOpening(engine, report.config);
    const pull = steps.at(-1);
    if (!pull || pull.command !== "intercept") return;
    const prep = steps.map(({ time, command }) => ({
      at: time - pull.time, press: { command, outcome: "cast" as const, t: time }, change: true,
    }));
    return {
      inputs: [...prep, ...inputs.filter((v) => v.at >= 0)],
      trial: "Prepared and used Intercept instead of walking in.",
    };
  }
  if (!f.evidence.lateCasts) return;
  for (const { firstReady, end } of f.spans) {
    if (firstReady == null || !(firstReady >= 0 && firstReady < end)) return;
    const original = inputs.find((v) => v.press?.outcome === "cast" &&
      v.press.command === f.evidence.command && close(v.at, end));
    if (!original) return;
    const sequence = original.press?.route?.sequence;
    if (sequence != null && inputs.some((v) => v !== original && v.press?.route?.sequence === sequence)) return;
  }
  return { inputs, fill: f, trial: "Moved late presses to the first usable moment after reaction time. Kept the original press if the move failed." };
}

export function needsReplay(f: Finding) {
  return f.evidence.verifiedChange !== 1 && !f.evidence.repeatUnavailable && (
    ["gap", "rotation", "missing"].includes(String(f.evidence.habit)) ||
    (f.evidence.habit === "repeat" && f.evidence.command === "heroic_strike" && f.evidence.threshold != null) ||
    f.evidence.lateCasts || (f.id === "opener" && f.evidence.emptyPrep === 1) ||
    (f.id === "movement.range" && Number(f.evidence.priority) >= 100)
  );
}

function run(engine: TrainerEngine, r: SessionReport, seed: number, inputs: Input[], verify = false, fill?: Finding) {
  const session = engine.createSession(r.config, seed, "manual");
  let time = Math.min(inputs[0]?.at ?? 0, 0);
  const prep = r.timeline?.pullAt;
  if (!inputs[0]?.change && prep != null) time = -prep;
  let applied = true;
  let count = 0;
  try {
    if (prep == null) session.start();
    else session.advance(0);
    const retimed = new Set<number>();
    const advance = fill && fillWindows(session, r, fill, retimed);
    const until = (end: number) => {
      if (end <= time) return;
      if (advance) count += advance(time, end);
      else session.advance(end - time);
      time = end;
    };
    for (const v of inputs) {
      until(v.at);
      if (v.motion) {
        if (!session.motion) return;
        session.motion(v.motion.input);
        if (v.checkContact && !session.snapshot().inMelee) applied = false;
      }
      const p = v.press;
      if (!p) continue;
      if (p.command === fill?.evidence.command && p.outcome === "cast" && retimed.has(Math.round(p.t * 1e6))) continue;
      const sent = p.ground ? session.pressAt?.(p.command, p.ground) : session.press(p.command);
      if (!sent) return;
      if (verify) {
        const sameTick = !v.prep && p.outcome === "queued" && sent.outcome === "cast" &&
          r.timeline?.lanes.find((lane) => lane.command === p.command)?.casts.some((t) => close(t, p.t));
        if ((!sameTick && sent.outcome !== p.outcome) || sent.reason !== p.reason ||
          sent.clearedSwing !== p.clearedSwing || !close(sent.t, v.prep ? 0 : p.t)) return;
      }
      if (v.change && sent.outcome !== "cast") applied = false;
      if (v.change && sent.outcome === "cast") count++;
    }
    until(r.tally.seconds + 1e-7);
    const end = session.motionFrame?.() ?? session.snapshot();
    if (!end.finished || !close(end.t, r.tally.seconds) || !Number.isFinite(end.damage)) return;
    if (verify) {
      const { tally, timeline, presses } = session.finish();
      const previous = r.timeline?.prepPresses?.filter((p) => !p.clientOnly) ?? [];
      const actual = timeline?.prepPresses ?? [];
      if (r.timeline?.lanes.some((lane) => {
        const casts = timeline?.lanes.find((l) => l.command === lane.command)?.casts;
        return !casts || casts.length !== lane.casts.length || lane.casts.some((t, i) => !close(t, casts[i]));
      })) return;
      if (presses.length !== r.presses.filter((p) => !p.clientOnly).length) return;
      if (previous.length !== actual.length || previous.some((p, i) =>
        !close(p.t, actual[i].t) || p.command !== actual[i].command)) return;
      if (!close(tally.damage, r.tally.damage) || !close(tally.dps, r.tally.dps) ||
          !close(tally.rageGained, r.tally.rageGained) || !close(tally.rageWasted, r.tally.rageWasted) ||
          !close(timeline?.pullAt ?? 0, prep ?? 0)) return;
    }
    return { damage: end.damage, distance: end.distance, applied: fill ? count > 0 : applied, count };
  } finally {
    session.dispose();
  }
}

export function scriptComparison(engine: TrainerEngine, report: SessionReport, finding: Finding, n: number) {
  const { command, habit } = finding.evidence;
  if (habit !== "missing" || !Number.isSafeInteger(n) || n < 2) return;
  const toggle = new Map([
    ["overpower", "useOverpower"], ["rend", "useRend"], ["hamstring", "useHamstring"], ["sunder_armor", "sunderHelp"],
  ]).get(String(command));
  const config = report.config;
  if (!toggle || !config.rotation[toggle]) return;
  const without = { ...config, rotation: { ...config.rotation, [toggle]: false } };
  let mean = 0, squares = 0;
  for (let i = 0; i < n; i++) {
    const seed = 0x53435200 + i;
    const delta = engine.expectation(config, 1, seed).dps.mean - engine.expectation(without, 1, seed).dps.mean;
    if (!Number.isFinite(delta)) return;
    const shift = delta - mean;
    mean += shift / (i + 1);
    squares += shift * (delta - mean);
  }
  return {
    scriptSamples: n, scriptGain: mean, scriptError: Math.sqrt(Math.max(0, squares) / (n * (n - 1))),
  };
}

export function replayChange(
  engine: TrainerEngine,
  r: SessionReport,
  f: Finding,
  n: number,
  progress?: (evidence: Finding["evidence"]) => void,
) {
  if (!r.timeline || r.mode !== "manual" || r.replay || r.config.encounter.variation ||
    !Number.isSafeInteger(n) || n < 2 || !(r.tally.seconds > 0)) return;
  const original = inputsOf(r);
  if (!original) return;
  const edit = correction(engine, r, original, f);
  if (!edit) return;
  const baseline = run(engine, r, r.seed, original, true);
  if (!baseline) return;
  const example = run(engine, r, r.seed, edit.inputs, false, edit.fill);
  if (!example?.applied) return;
  let mean = 0, squares = 0, wins = 0, losses = 0, applied = 0, changes = 0;
  const estimate = (count: number) => ({
    ...(edit.stoppedAt != null && { stoppedAt: edit.stoppedAt, distance: baseline.distance ?? 0 }),
    verifiedChange: 1, verifiedDps: r.tally.dps, repeatTrial: edit.trial,
    repeatSamples: count, repeatMean: mean,
    repeatSE: Math.sqrt(Math.max(0, squares) / (count * (count - 1))),
    repeatWins: wins, repeatLosses: losses, repeatApplied: applied,
    changedInputs: example.count, meanChanges: changes / count,
  });
  for (let i = 0; i < n; i++) {
    const seed = 0x52455000 + i;
    const before = run(engine, r, seed, original);
    const after = run(engine, r, seed, edit.inputs, false, edit.fill);
    if (!before || !after) return;
    const delta = after.applied ? (after.damage - before.damage) / r.tally.seconds : 0;
    applied += Number(after.applied);
    if (after.applied) changes += after.count;
    wins += Number(delta > 0);
    losses += Number(delta < 0);
    const shift = delta - mean;
    mean += shift / (i + 1);
    squares += shift * (delta - mean);
    if (i === 31 && n > 32 && applied) progress?.(estimate(i + 1));
  }
  if (!applied) return;
  return estimate(n);
}
