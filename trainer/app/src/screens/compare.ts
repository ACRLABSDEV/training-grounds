import type {
  CommandInfo,
  Finding,
  FindingSpan,
  MomentPress,
  TallySummary,
  TimeSpan,
} from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { shortKey, slotNumber } from "../input/binds";
import { equipment, resolveSlot } from "../input/macros";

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
  function page(stance: "battle" | "berserker") {
    const keys = new Map<string, string>();
    for (const bind of profile.binds) {
      const slot = slotNumber(bind.command, profile.stancePages, stance);
      if (slot === null || !profile.slots[slot]) continue;
      const { steps, label } = resolveSlot(profile, profile.slots[slot], {
        stance,
        combat: true,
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
  const keys = new Map([...battle, ...berserker]);
  for (const name of ["Overpower", "Rend"]) {
    const hit = battle.get(name);
    const enter = berserker.get("Battle Stance");
    const back = battle.get("Berserker Stance");
    if (!hit || !enter || !back) continue;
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

export function coaching(findings: Finding[], keys: Map<string, string>) {
  return findings.map((row) => {
    const ability = row.evidence.ability ?? row.evidence.firstMove;
    if (typeof ability !== "string") return row;
    const key = keys.get(ability);
    return { ...row, evidence: { ...row.evidence, key: key ?? "Unbound" } };
  });
}

export function cooldowns(actual: TallySummary, expected: TallySummary) {
  const names = new Set([
    "Reckless Swings",
    "Bloodrage",
    "Berserker Rage",
    "Death Wish",
    ...actual.uses.filter((u) => u.count > 0).map((u) => u.name),
    ...expected.uses.map((u) => u.name),
  ]);
  function count(t: TallySummary, name: string) {
    return [...t.utility, ...t.uses].find((u) => u.name === name)?.count ?? 0;
  }
  return [...names].map((name) => ({
    name,
    own: count(actual, name),
    mean: count(expected, name),
  }));
}

export const number = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { maximumFractionDigits: digits });
export const percent = (fraction: number | null) =>
  fraction === null ? "—" : number(fraction * 100, 1) + "%";
export const signed = (n: number) => (Math.abs(n) < 0.05 ? "0" : (n > 0 ? "+" : "") + number(n, 1));
export const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");

export const keyLabel = (key: string | number) =>
  key === "-" ? "Minus (−)" : key === "0" ? "Zero (0)" : String(key);

export function rangeLabel({ start, end }: TimeSpan) {
  const precision = end - start < 0.1 ? 3 : 1;
  return number(start, precision) + "–" + number(end, precision) + " s";
}

export function pressLabel(p: MomentPress) {
  const outcome = p.reason ? "denied (" + p.reason.replaceAll("_", " ") + ")" : p.outcome;
  return number(p.t, 1) + " s " + p.name + " " + outcome;
}

export function instead(span: FindingSpan, full = false) {
  const presses = span.pressedInstead;
  if (!presses.length) return "No other presses";
  if (full) return presses.map(pressLabel).join("  /  ");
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
  return (Math.abs(dps) < 0.05 ? "0" : number(dps, 1)) + " DPS";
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

export function mergeTrials(batches: Finding[][]) {
  const pairs = batches.map((list) => list.find((f) => f.id === "paired"));
  if (!pairs.length || pairs.some((p) => !p?.rolls?.length)) throw Error("Missing replay samples");
  const rolls = pairs.flatMap((p) => p!.rolls!).sort((a, b) => a - b);
  const n = rolls.length;
  const quantile = (fraction: number) => {
    const index = (n - 1) * fraction;
    return (
      rolls[Math.floor(index)] + (index % 1) * (rolls[Math.ceil(index)] - rolls[Math.floor(index)])
    );
  };
  const combine = (f: Finding) => {
    if (f.id !== "paired" && f.evidence.effect === undefined) return f;
    const parts = batches.map((rows) => rows.find((v) => v.id === f.id)!.evidence);
    const mean = (field: string) =>
      parts.reduce((sum, p) => sum + Number(p[field]) * Number(p.samples), 0) / n;
    const error = (key: string, err: string) => {
      const m = mean(key);
      const ss = parts.reduce((sum, p) => {
        const k = Number(p.samples);
        return sum + (Number(p[key]) - m) ** 2 * k + Number(p[err]) ** 2 * k * (k - 1);
      }, 0);
      return Math.sqrt(ss / (n * (n - 1)));
    };
    const evidence: Finding["evidence"] = { ...f.evidence, samples: n };
    if (f.id === "paired") {
      for (const key of [
        "mean",
        "roll",
        "referenceGap",
        "sum",
        "joint",
        "interaction",
        "remaining",
        "mainHandRoll",
        "offHandRoll",
        "windfuryRoll",
        "itemRoll",
      ])
        evidence[key] = mean(key);
      Object.assign(evidence, {
        standardError: error("mean", "standardError"),
        jointError: error("joint", "jointError"),
        p10: quantile(0.1),
        p90: quantile(0.9),
      });
      const { rolls: _rolls, ...summary } = f;
      return { ...summary, detail: n + " paired fights per repair.", evidence };
    }
    const value = mean("effect");
    evidence.effect = value;
    if ("extraCasts" in evidence) evidence.extraCasts = mean("extraCasts");
    evidence.standardError = error("effect", "standardError");
    const rated = value > 0 && (!f.id.startsWith("no_input.") || value >= 1);
    const severity: Finding["severity"] = rated ? (value >= 20 ? "high" : "medium") : "info";
    return { ...f, evidence, dpsGap: rated ? value : null, severity };
  };
  return batches[0].map(combine).sort((a, b) => (b.dpsGap ?? 0) - (a.dpsGap ?? 0));
}
