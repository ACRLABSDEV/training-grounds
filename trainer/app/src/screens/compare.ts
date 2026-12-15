import type {
  CommandInfo,
  Finding,
  FindingSpan,
  MomentPress,
  PressResult,
  SessionReport,
  SessionTimeline,
  Stance,
  TallySummary,
  TimeSpan,
  TrainerConfig,
} from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { shortKey, slotNumber } from "../input/binds";
import { equipment, resolveSlot } from "../input/macros";
import { movementBinds } from "../input/movement";
import { passiveSpell } from "../input/uses";
import { referenceKey } from "../setup/reference";

function sources(tally: TallySummary) {
  const result = new Map<string, { label: string; damage: number; count: number }>();
  for (const source of tally.sources) {
    const wind = source.source === "whirlwind_mh" || source.source === "whirlwind_oh";
    const key = wind ? "whirlwind" : source.source;
    const label = wind ? "Whirlwind" : source.label;
    const casts =
      key === "rend" || key === "explosive"
        ? tally.utility.find((u) => u.name === label)?.count
        : undefined;
    const prev = result.get(key);
    result.set(key, {
      label,
      damage: (prev?.damage ?? 0) + source.damage,
      count: casts ?? Math.max(prev?.count ?? 0, source.count),
    });
  }
  return result;
}

export function compare(actual: TallySummary, expected: TallySummary) {
  const ownRows = sources(actual);
  const meanRows = sources(expected);
  const values = (rows: ReturnType<typeof sources>, key: string, seconds: number) => {
    const source = rows.get(key);
    const damage = source?.damage ?? 0;
    return { damage, count: source?.count ?? 0, dps: seconds > 0 ? damage / seconds : 0 };
  };
  return [...new Map([...meanRows, ...ownRows])]
    .map(([key, { label }]) => {
      const own = values(ownRows, key, actual.seconds);
      const mean = values(meanRows, key, expected.seconds);
      return { key, label, own, mean, delta: own.dps - mean.dps };
    })
    .filter((x) => x.own.count || x.mean.count || x.own.damage || x.mean.damage)
    .sort((a, b) => b.mean.damage - a.mean.damage);
}

export function actionKeys(
  profile: Profile,
  lookup: (name: string) => CommandInfo | undefined,
  equipped = equipment(profile),
) {
  function page(stance: Stance, combat = true) {
    const keys = new Map<string, string>();
    for (const bind of profile.binds) {
      const slot = slotNumber(bind.command, profile.stancePages, stance);
      if (slot === null || !profile.slots[slot]) continue;
      const { steps, label } = resolveSlot(profile, profile.slots[slot], {
        stance,
        combat,
        equipped,
      });
      for (const { action, skip } of steps) {
        if (skip) continue;
        const cmd = lookup(action);
        if (!cmd || (cmd.stances && !cmd.stances.includes(stance))) continue;
        if (cmd.kind === "stance" && label !== cmd.name) continue;
        if (!keys.has(cmd.name)) {
          keys.set(
            cmd.name,
            shortKey(
              bind.key.replace("MOUSEWHEELUP", "Wheel up").replace("MOUSEWHEELDOWN", "Wheel down"),
            ),
          );
        }
      }
    }
    return keys;
  }
  const battle = page("battle");
  const berserker = page("berserker");
  const keys = new Map([...page("defensive"), ...battle, ...berserker]);
  const charge = page("battle", false).get("Charge");
  const toBattle = berserker.get("Battle Stance");
  if (charge && toBattle) keys.set("Charge", toBattle + " → " + charge);
  const movement = movementBinds(profile);
  const keyFor = (command: string) => movement.find((bind) => bind.command === command)?.key;
  const forward = keyFor("MOVEFORWARD");
  keys.set("move", forward ? shortKey(forward) : "Both mouse buttons");
  for (const command of ["TURN", "STRAFE"]) {
    const left = keyFor(command + "LEFT"),
      right = keyFor(command + "RIGHT");
    if (left && right) keys.set(command.toLowerCase(), shortKey(left) + "/" + shortKey(right));
  }
  keys.set("face", "Right drag");
  for (const name of ["Overpower", "Rend"]) {
    const hit = battle.get(name);
    const enter = berserker.get("Battle Stance");
    const back = battle.get("Berserker Stance");
    if (!hit || !enter || !back) {
      keys.delete(name);
      continue;
    }
    const weave = profile.binds.some((bind) => {
      if (shortKey(bind.key) !== hit) return false;
      const slot = slotNumber(bind.command, profile.stancePages, "berserker");
      if (slot === null || !profile.slots[slot]) return false;
      return resolveSlot(profile, profile.slots[slot], {
        stance: "berserker",
        combat: true,
        equipped,
      }).steps.some((s) => !s.skip && lookup(s.action)?.id === "battle_stance");
    });
    if (name === "Overpower" && weave) keys.set("Battle Stance", hit);
    keys.set(name, [weave ? hit : enter, hit, back].join(" → "));
  }
  return keys;
}

export function openerSteps(row: Finding) {
  if (row.id !== "opener") return [];
  const order = row.evidence.order ?? row.evidence.missing;
  return typeof order === "string"
    ? order
        .split(/,|→/)
        .map((name) => name.trim())
        .filter(Boolean)
    : [];
}

export function historicalPassive(p: PressResult) {
  if (p.clientOnly && p.outcome === "denied" && p.reason === "not_modeled")
    return passiveSpell(p.command);
}

export function denialSummary(r: Pick<SessionReport, "presses" | "deniedByReason">) {
  const byReason = { ...r.deniedByReason };
  const passive = r.presses.flatMap((p) => {
    const action = historicalPassive(p);
    return action ? [action.name + " at " + number(p.t, 2) + " s"] : [];
  });
  if (passive.length && byReason.not_modeled) {
    byReason.not_modeled = Math.max(0, byReason.not_modeled - passive.length);
    if (!byReason.not_modeled) delete byReason.not_modeled;
  }
  return { byReason, passive };
}

export function coaching(findings: Finding[], keys: Map<string, string>): Finding[] {
  return findings
    .filter(
      ({ id, evidence }) =>
        ![evidence.command, evidence.ability, evidence.firstMove, id.split(".").at(-1)].some(
          (name) => typeof name === "string" && passiveSpell(name),
        ),
    )
    .map((row) => {
      if (row.id.startsWith("denied.")) return row;
      const { keyAbility, firstMove } = row.evidence;
      const command =
        row.id === "movement.range"
          ? "move"
          : row.id === "movement.facing"
            ? "face"
            : row.evidence.command;
      if (command === "move" || command === "face") {
        const key = keys.get(command);
        return key ? { ...row, evidence: { ...row.evidence, command, key } } : row;
      }
      const unavailable = openerSteps(row).filter((step) => !keys.has(step));
      if (unavailable.length)
        return {
          ...row,
          evidence: { ...row.evidence, key: "Unbound", missingBinds: unavailable.join(", ") },
        };
      const ability = keyAbility ?? row.evidence.ability ?? firstMove;
      if (typeof ability !== "string") return row;
      const key = keys.get(ability);
      return { ...row, evidence: { ...row.evidence, key: key ?? "Unbound" } };
    });
}

export function contact(trace: SessionTimeline | undefined, seconds: number) {
  if (!trace?.outOfRange || !trace.wrongFacing || seconds <= 0) return;
  function duration(spans: TimeSpan[]) {
    let until = 0;
    let lost = 0;
    for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
      lost += Math.max(0, Math.min(seconds, end) - Math.max(start, until));
      until = Math.max(until, end);
    }
    return lost;
  }
  const lost = duration([...trace.outOfRange, ...trace.wrongFacing]);
  const approach = trace.outOfRange.find((w) => w.start === 0 && w.end > 0);
  const initial =
    approach &&
    trace.lanes?.find(
      (lane) =>
        (lane.command === "charge" || lane.command === "intercept") && lane.casts.includes(0),
    );
  return {
    ...(approach &&
      initial && { approach: { name: initial.name, seconds: Math.min(seconds, approach.end) } }),
    seconds: Math.max(0, seconds - lost),
    lost,
    range: duration(trace.outOfRange),
    facing: duration(trace.wrongFacing),
    blocked: trace.blockedSwings && duration(trace.blockedSwings),
    inFront: trace.inFront && duration(trace.inFront),
  };
}

export function sameSetup(actual: TrainerConfig, expected: TrainerConfig | undefined) {
  return !expected || referenceKey(actual) === referenceKey(expected);
}

export type Attempt = Pick<SessionReport, "seed" | "mode" | "config" | "tally" | "replay">;

export function sameSeedChange(
  current: Attempt,
  previous?: Attempt,
  keys?: ReadonlyMap<string, string>,
) {
  if (
    !previous ||
    current === previous ||
    previous.mode !== "manual" ||
    current.mode !== "manual" ||
    current.replay ||
    previous.replay ||
    current.seed !== previous.seed ||
    !previous.config ||
    !sameSetup(current.config, previous.config) ||
    !Number.isFinite(current.tally.dps) ||
    !Number.isFinite(previous.tally.dps)
  )
    return;
  const before = previous.tally.dps;
  const after = current.tally.dps;
  const counts = cooldowns(current.tally, previous.tally);
  if (keys) {
    for (const { label, own, mean } of compare(current.tally, previous.tally)) {
      if (keys.has(label) && !counts.some((entry) => entry.name === label))
        counts.push({ name: label, own: own.count, mean: mean.count });
    }
  }
  const uses = counts
    .filter(({ own, mean }) => own !== mean)
    .map(({ name, own, mean }) => name + " " + mean + " → " + own);
  return { before, after, delta: after - before, uses };
}

type Usage = Pick<TallySummary, "utility" | "uses">;

export function cooldowns(actual: Usage, expected: Usage) {
  const names = new Set([
    "Reckless Swings",
    "Bloodrage",
    "Berserker Rage",
    ...[...actual.utility, ...expected.utility]
      .filter((u) => u.name === "Battle Shout" && u.count > 0)
      .map((u) => u.name),
    "Death Wish",
    ...actual.uses.filter((u) => u.count > 0).map((u) => u.name),
    ...expected.uses.map((u) => u.name),
  ]);
  function count(t: Usage, name: string) {
    return [...t.utility, ...t.uses].find((u) => u.name === name)?.count ?? 0;
  }
  return [...names].map((name) => ({
    name,
    own: count(actual, name),
    mean: count(expected, name),
  }));
}

const formats = new Map<number, Intl.NumberFormat>();
export function number(n: number, digits = 0) {
  let format = formats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });
    formats.set(digits, format);
  }
  return format.format(n);
}
export const percent = (fraction: number | null) =>
  fraction === null ? "—" : number(fraction * 100, 1) + "%";
export const signed = (n: number) => (Math.abs(n) < 0.05 ? "0" : (n > 0 ? "+" : "") + number(n, 1));
export const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");

export const keyLabel = (key: string | number) =>
  key === "-" ? "Minus (−)" : key === "0" ? "Zero (0)" : String(key);

export function rangeLabel({ start, end }: TimeSpan) {
  if (start === end) return number(start, 3) + " s";
  const precision = end - start < 0.1 ? 3 : 1;
  return number(start, precision) + "–" + number(end, precision) + " s";
}

export function flaskLock(trace: SessionTimeline | undefined, command: string | undefined, at: number) {
  if (!trace || !command || !trace.lanes.some((l) => l.command === command && l.name.endsWith("Rage Potion"))) return;
  const flask = trace.lanes.find((l) => l.name === "Diamond Flask");
  if (!flask) return;
  const prep = (trace.prepCasts ?? []).filter((c) => c.command === flask.command)
    .map((c) => c.t - (trace.pullAt ?? 0));
  return [...prep, ...flask.casts].findLast((t) => t <= at && at < t + 60);
}

export function denialReason(reason: string, trace?: SessionTimeline, command?: string, at = 0) {
  if (reason === "gcd") return "still waiting for the global cooldown after the last cast";
  if (reason === "rage") return "not enough rage";
  if (reason !== "cooldown") return reason.replaceAll("_", " ");
  const lock = flaskLock(trace, command, at);
  return lock == null ? "ability still on cooldown" :
    "Diamond Flask locked out the potion until " + number(lock + 60, 2) + " s";
}

export function pressLabel(p: MomentPress, precision = 1) {
  const outcome = p.reason ? "denied (" + denialReason(p.reason) + ")" : p.outcome;
  return number(p.t, precision) + " s " + p.name + " " + outcome;
}

export function preparation(trace: SessionTimeline, route?: (p: PressResult) => string | undefined) {
  const presses = trace.prepPresses ?? [];
  const names = new Map(trace.lanes.map((l) => [l.command, l.name]));
  const name = (id: string) => names.get(id) ?? id.replace(/^Empty slot \d+$/, "Empty binding").replaceAll("_", " ");
  const entries = presses.map((p) => {
    const input = p.outcome === "denied" && route?.(p);
    const action = pressLabel({ ...p, name: name(p.command), reason: p.reason ?? null }, 2);
    return { t: p.t, text: input ? action + " · " + input : action };
  });
  for (const cast of trace.prepCasts ?? []) {
    if (
      !cast.queued &&
      presses.some((p) => p.command === cast.command && p.outcome === "cast" && p.t === cast.t)
    )
      continue;
    entries.push({
      t: cast.t,
      text:
        number(cast.t, 2) +
        " s " +
        name(cast.command) +
        (cast.queued ? " cast from queue" : " cast"),
    });
  }
  return entries.sort((a, b) => a.t - b.t).map((e) => e.text);
}

export function instead(span: FindingSpan, full = false) {
  const presses = span.pressedInstead;
  if (!presses.length) return "No other presses";
  if (full) return presses.map((p) => pressLabel(p)).join("  /  ");
  const choice =
    presses.find((p) => p.outcome === "cast" && !p.name.endsWith(" Stance")) ??
    presses.find((p) => p.outcome !== "denied" && !p.name.endsWith(" Stance")) ??
    presses.find((p) => p.outcome === "denied") ??
    presses[0];
  const suffix = choice.outcome === "cast" ? "" : " " + choice.outcome;
  return choice.name + suffix + (presses.length > 1 ? " +" + (presses.length - 1) : "");
}

export function clockTicks(seconds: number) {
  if (!(seconds > 0)) return [0];
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 300].find((n) => seconds / n <= 12) ?? Math.ceil(seconds / 12);
  const ticks = [0];
  for (let t = step; t < seconds - step * 0.55; t += step) ticks.push(t);
  return [...ticks, seconds];
}

export function priceLabel(dps: number) {
  return number(dps, Math.abs(dps) < 0.05 ? 3 : 1) + " DPS";
}

export function swapWindows(lane: { ready: TimeSpan[]; advised: TimeSpan[] }) {
  return lane.advised.flatMap(({ start, end }) => {
    const gaps: TimeSpan[] = [];
    for (const w of lane.ready) {
      if (w.end <= start) continue;
      if (w.start >= end) break;
      if (w.start > start) gaps.push({ start, end: w.start });
      start = Math.max(start, w.end);
    }
    if (start < end) gaps.push({ start, end });
    return gaps;
  });
}

export function trialCount(seconds: number, actions: number, longestPause = 0) {
  const work = Math.max(30 * longestPause, Math.max(90, seconds) * Math.max(5, actions + 2));
  return Math.max(512, Math.min(8192, 64 * Math.floor(57600 / work)));
}

export function recorded(f: Finding) {
  const { method, effect, testedAt, trial, reproducedDps, testedDps } = f.evidence;
  if (
    f.evidence.reviewOnly === 1 ||
    method !== "recorded" ||
    typeof effect !== "number" ||
    !Number.isFinite(effect) ||
    typeof testedAt !== "number" ||
    !Number.isFinite(testedAt) ||
    testedAt < 0 ||
    typeof trial !== "string" ||
    !trial.trim() ||
    (effect > 0 ? f.dpsGap !== effect : f.dpsGap != null)
  )
    return;
  const comparison =
    typeof reproducedDps === "number" && typeof testedDps === "number"
      ? { before: reproducedDps, after: testedDps }
      : undefined;
  if (
    (reproducedDps !== undefined || testedDps !== undefined) &&
    (!comparison ||
      !Number.isFinite(comparison.before) ||
      !Number.isFinite(comparison.after) ||
      Math.abs(comparison.after - comparison.before - effect) > 1e-6)
  )
    return;
  return { effect, testedAt, trial, positive: effect > 0, comparison };
}

export function estimate(f: Finding) {
  const { effect, standardError, changed, trial, samples } = f.evidence;
  if (
    f.evidence.reviewOnly === 1 ||
    f.evidence.method === "recorded" ||
    !trial ||
    typeof changed !== "number" ||
    !Number.isSafeInteger(changed) ||
    changed < 1 ||
    typeof effect !== "number" ||
    !Number.isFinite(effect) ||
    typeof standardError !== "number" ||
    !Number.isFinite(standardError) ||
    standardError <= 0 ||
    typeof samples !== "number" ||
    !Number.isSafeInteger(samples) ||
    samples < 2 ||
    changed > samples
  )
    return;
  return { effect, standardError, trial, samples, clear: effect > 2 * standardError };
}

export function missedCooldown(f: Finding) {
  return (
    (f.id === "cast.death_wish" || f.id.startsWith("cast.use_")) &&
    f.evidence.yourCasts === 0 &&
    Number(f.evidence.expectedCasts) > 0 &&
    f.spans?.some((s) => s.firstReady != null && s.readySeconds >= 0.3)
  );
}

export function skippedPrep(f: Finding) {
  return (
    f.id === "opener" &&
    (f.evidence.emptyPrep === 1 || f.evidence.canPrepareIntercept === 1)
  );
}

function sustained(f: Finding) {
  return (
    !!f.spans?.length &&
    (skippedPrep(f) ||
      missedCooldown(f) ||
      Number(f.evidence.lateCasts) >= 2 ||
      (f.id === "rage" && f.evidence.queued === 0 && Number(f.evidence.wasted) > 0) ||
      (f.id.startsWith("movement.") && Number(f.evidence.priority) >= 100 &&
        (Number(f.evidence.blockedSeconds) > 0 || Number(f.evidence.denied) > 0)))
  );
}

export function reviewOnly(f: Finding) {
  if (f.evidence.reviewOnly === 1 || f.evidence.prerequisite) return true;
  if (f.evidence.habit === "gap" && !f.evidence.ability) return true;
  const check = personalCheck(f);
  if (check) return check.mean <= 2 * check.error;
  if (f.evidence.repeatMean != null || f.evidence.verifiedChange) return true;
  if (f.evidence.habit) {
    if (f.evidence.habit === "repeat") return false;
    if (f.evidence.habit === "gap") return Number(f.evidence.seconds) < 5 || !!f.evidence.related;
    return missingMain(f) < 1 || !f.spans?.some((s) => s.firstReady != null);
  }
  if (f.id === "stance.rage" || f.id === "starved") return true;
  if (f.evidence.method === "recorded")
    return !recorded(f)?.positive || (!!f.evidence.repeatTrial && !sustained(f));
  if (estimate(f)?.clear === false) return true;
  if (sustained(f)) return false;
  if (f.evidence.method === "adaptive" || f.evidence.trial || f.evidence.pending) {
    const first = f.spans?.[0];
    if (!first) return true;
    if (f.id.startsWith("no_input."))
      return !f.evidence.firstMove || !(Number(f.evidence.idleSeconds) > 0);
    if (f.id.startsWith("cast."))
      return f.evidence.yourCasts !== 0 || first.firstReady == null ||
        first.idleSeconds < 1.5 || first.readySeconds < 1.5;
    return f.id !== "opener" && f.id !== "stance.return";
  }
  return f.id.startsWith("movement.") && Number(f.evidence.priority) < 100;
}

export function personalCheck(f: Finding) {
  return f.evidence.correction === "prep" ? undefined : repeatCheck(f);
}

export function recordedDrill(f: Finding) {
  if (f.evidence.correction === "prep" || reviewOnly(f)) return false;
  const check = personalCheck(f);
  return !!recorded(f)?.positive || !!(check && check.mean > 2 * check.error);
}

export function repeatCheck(f: Finding) {
  const e = f.evidence;
  if (
    e.reviewOnly === 1 || e.repeatUnavailable ||
    (!recorded(f) && e.verifiedChange !== 1) ||
    typeof e.repeatTrial !== "string" ||
    !e.repeatTrial.trim()
  ) return;
  const {
    repeatSamples: n,
    repeatMean: mean,
    repeatSE: error,
    repeatWins: wins,
    repeatLosses: losses,
    repeatApplied: applied,
  } = e;
  if (
    typeof n !== "number" ||
    !Number.isSafeInteger(n) ||
    n < 2 ||
    typeof mean !== "number" ||
    !Number.isFinite(mean) ||
    typeof error !== "number" ||
    !Number.isFinite(error) ||
    error < 0 ||
    typeof wins !== "number" ||
    !Number.isSafeInteger(wins) ||
    wins < 0 ||
    typeof losses !== "number" ||
    !Number.isSafeInteger(losses) ||
    losses < 0 ||
    typeof applied !== "number" ||
    !Number.isSafeInteger(applied) ||
    wins + losses > applied ||
    applied > n
  )
    return;
  return { n, mean, error, wins, losses, applied, trial: e.repeatTrial };
}

function mergeChecks(f: Finding, batches: Finding[][]) {
  const parts = batches.map((batch) => batch.find((row) => row.id === f.id)!);
  if (!parts.some((row) => row.evidence.repeatTrial)) return f;
  const incomplete = parts.find((row) => row.evidence.repeatUnavailable);
  if (incomplete) return incomplete;
  const tests = parts.map((row) => {
    const test = repeatCheck(row);
    if (!test || test.trial !== f.evidence.repeatTrial)
      throw Error("Inconsistent same-schedule tests");
    return test;
  });
  const n = tests.reduce((total, p) => total + p.n, 0);
  const mean = tests.reduce((total, p) => total + p.mean * p.n, 0) / n;
  const squares = tests.reduce(
    (total, p) => total + p.error ** 2 * p.n * (p.n - 1) + (p.mean - mean) ** 2 * p.n,
    0,
  );
  return {
    ...f,
    evidence: {
      ...f.evidence,
      repeatSamples: n,
      repeatMean: mean,
      repeatSE: Math.sqrt(squares / (n * (n - 1))),
      repeatWins: tests.reduce((total, p) => total + p.wins, 0),
      repeatLosses: tests.reduce((total, p) => total + p.losses, 0),
      repeatApplied: tests.reduce((total, p) => total + p.applied, 0),
    },
  };
}

export function mergeTrials(batches: Finding[][]): Finding[] {
  const sizes = batches.map((list) =>
    Number(list.find((f) => f.id === "paired")?.evidence.samples),
  );
  if (!sizes.length || sizes.some((n) => !Number.isSafeInteger(n) || n < 2))
    throw Error("Missing script samples");
  const n = sizes.reduce((total, size) => total + size);
  const method = batches[0].find((f) => f.id === "paired")?.evidence.method;
  const trials = batches[0]
    .filter((f) => f.evidence.effect !== undefined)
    .map((f) => f.id)
    .sort()
    .join(",");
  if (
    batches.some(
      (list) =>
        list.find((f) => f.id === "paired")?.evidence.method !== method ||
        list
          .filter((f) => f.evidence.effect !== undefined)
          .map((f) => f.id)
          .sort()
          .join(",") !== trials,
    )
  )
    throw Error("Inconsistent script changes");
  const combine = (f: Finding) => {
    if (f.id === "paired") {
      const evidence: Finding["evidence"] = { samples: n };
      if (f.evidence.method !== undefined) evidence.method = f.evidence.method;
      if (f.evidence.reproduced !== undefined) evidence.reproduced = f.evidence.reproduced;
      if (f.evidence.reproducedDps !== undefined) evidence.reproducedDps = f.evidence.reproducedDps;
      return {
        id: f.id,
        title: f.title,
        severity: f.severity,
        dpsGap: null,
        evidence,
        detail:
          method === "recordedChecks"
            ? "Retested the recorded schedule on new seeds."
            : number(n) + " paired fights per script change.",
      };
    }
    if (f.evidence.method === "recorded") {
      const test = recorded(f);
      if (
        !test ||
        batches.some((batch) => {
          const other = batch.find((v) => v.id === f.id);
          const result = other && recorded(other);
          return (
            !result ||
            result.effect !== test.effect ||
            result.testedAt !== test.testedAt ||
            result.trial !== test.trial ||
            result.comparison?.before !== test.comparison?.before ||
            result.comparison?.after !== test.comparison?.after
          );
        })
      )
        throw Error("Inconsistent recorded changes");
      return mergeChecks(f, batches);
    }
    if (f.evidence.effect === undefined) return f;
    const parts = batches.map((list, index) => {
      const part = list.find((v) => v.id === f.id)?.evidence;
      if (
        !part ||
        part.samples !== sizes[index] ||
        !Number.isFinite(part.effect) ||
        !Number.isFinite(part.standardError) ||
        Number(part.standardError) < 0 ||
        part.trial !== f.evidence.trial ||
        (("changed" in f.evidence || method === "adaptive") &&
          (!Number.isSafeInteger(part.changed) ||
            Number(part.changed) < 0 ||
            Number(part.changed) > sizes[index])) ||
        ("extraCasts" in f.evidence && !Number.isFinite(part.extraCasts))
      )
        throw Error("Inconsistent script trials");
      return part;
    });
    const mean = (field: string) =>
      parts.reduce((sum, p, i) => sum + Number(p[field]) * sizes[i], 0) / n;
    const value = mean("effect");
    const ss = parts.reduce((sum, p, i) => {
      const k = sizes[i];
      return sum + (Number(p.effect) - value) ** 2 * k + Number(p.standardError) ** 2 * k * (k - 1);
    }, 0);
    const standardError = Math.sqrt(ss / (n * (n - 1)));
    const evidence: Finding["evidence"] = {
      ...f.evidence,
      samples: n,
      effect: value,
      standardError,
    };
    if ("changed" in evidence)
      evidence.changed = parts.reduce((sum, p) => sum + Number(p.changed), 0);
    if ("extraCasts" in evidence) evidence.extraCasts = mean("extraCasts");
    const rated = Number(evidence.changed) > 0 && standardError > 0 && value > 2 * standardError;
    const severity: Finding["severity"] = rated ? (value >= 20 ? "high" : "medium") : "info";
    return { ...f, evidence, dpsGap: rated ? value : null, severity };
  };
  return batches[0].map(combine).sort(practiceOrder);
}

function missingMain(f: Finding) {
  const { main, command, yourCasts, expectedCasts } = f.evidence;
  if (!(main || command === "bloodthirst" || command === "whirlwind" || command === "execute")) return 0;
  return Math.max(0, Number(expectedCasts ?? 0) - Number(yourCasts ?? 0));
}

function measuredGain(f: Finding) {
  const check = personalCheck(f);
  if (check) return check.mean > 2 * check.error ? check.mean : 0;
  return 0;
}

export function practiceOrder(a: Finding, b: Finding) {
  return (
    measuredGain(b) - measuredGain(a) ||
    missingMain(b) - missingMain(a) ||
    Number(!!recorded(b)?.positive) - Number(!!recorded(a)?.positive) ||
    Number(!!sustained(b)) - Number(!!sustained(a)) ||
    Number(b.evidence.priority ?? 0) - Number(a.evidence.priority ?? 0) ||
    Number(b.evidence.blockedSeconds ?? 0) - Number(a.evidence.blockedSeconds ?? 0) ||
    Number(b.evidence.denied ?? 0) - Number(a.evidence.denied ?? 0) ||
    Number(b.evidence.idleSeconds ?? 0) - Number(a.evidence.idleSeconds ?? 0) ||
    Number(b.evidence.seconds ?? 0) - Number(a.evidence.seconds ?? 0)
  );
}
