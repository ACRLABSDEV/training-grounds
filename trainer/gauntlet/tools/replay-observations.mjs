const spellCost = {
  Whirlwind: 25, Bloodthirst: 30, "Heroic Strike": 12, "Sunder Armor": 15,
  Overpower: 5, "Battle Shout": 10, "Death Wish": 10, Intercept: 10,
  "Berserker Rage": 0, Berserking: 0, Bloodrage: 0, "Reckless Swings": 0, Charge: 0,
};

export const round = (n, digits = 3) => Number(n.toFixed(digits));
export const countBy = (rows, key) => Object.fromEntries(
  Object.entries(Object.groupBy(rows, key)).map(([k, group]) => [k, group.length]),
);

export function distribution(values) {
  if (!values.length) return { n: 0, median: null, min: null, max: null };
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { n: sorted.length, median: round(median, 6), min: round(sorted[0], 6), max: round(sorted.at(-1), 6) };
}

const isCast = r => r.event === "SPELL_CAST_SUCCESS";
const isWhite = r => r.event === "SWING_DAMAGE" || r.event === "SWING_MISSED";
const isSwing = r => isWhite(r) || r.spell === "Heroic Strike" && ["SPELL_DAMAGE", "SPELL_MISSED"].includes(r.event);
const isStance = r => isCast(r) && r.spell.endsWith(" Stance");

function recordedOverpowers(rows) {
  return rows.flatMap((r, i) => {
    if (!isCast(r) || r.spell !== "Overpower") return [];
    const dodge = rows.findLastIndex((x, j) => j < i && x.missType === "DODGE" && r.t - x.t <= 5);
    const battle = rows.findLast((x, j) => j < i && isStance(x));
    const next = rows.find((x, j) => j > i && isStance(x));
    const hit = rows.findIndex(x => x.spell === r.spell && x.event === "SPELL_DAMAGE" && Math.abs(x.t - r.t) < 0.05);
    return [{
      row: i + 1, cast: r.t, damageRow: hit >= 0 ? hit + 1 : null, amount: rows[hit]?.amount ?? null,
      precedingDodge: dodge < 0 ? null : { row: dodge + 1, at: rows[dodge].t, spell: rows[dodge].spell ?? "Swing" },
      elapsed: dodge < 0 ? null : round(r.t - rows[dodge].t),
      battle: battle?.spell === "Battle Stance" ? battle.t : null,
      berserker: next?.spell === "Berserker Stance" ? next.t : null,
    }];
  });
}

export function describeRecording(pull) {
  const { rows, seconds } = pull;
  const swings = rows.filter(isSwing);
  const casts = rows.filter(isCast);
  const failed = rows.filter(r => r.event === "SPELL_CAST_FAILED");
  const activity = rows.filter(r => isSwing(r) || isCast(r) || r.event === "SPELL_CAST_FAILED");
  const hits = rows.filter(r => !r.onSelf && ["SWING_DAMAGE", "SPELL_DAMAGE", "SPELL_PERIODIC_DAMAGE"].includes(r.event));
  const damage = hits.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  const missingAmounts = hits.filter(r => !Number.isFinite(r.amount)).length;
  const gaps = [];
  for (let i = 1; i < swings.length; i++) {
    const a = swings[i - 1], b = swings[i];
    if (b.t - a.t <= 3.5) continue;
    gaps.push({
      from: a.t, to: b.t, seconds: round(b.t - a.t),
      casts: casts.filter(r => r.t > a.t && r.t < b.t).map(({ t, spell }) => ({ t, spell })),
    });
  }
  return {
    source: pull.file, sha256: pull.sha256, events: rows.length, encounterSeconds: seconds,
    damage, missingAmounts, dps: missingAmounts ? null : damage / seconds,
    definition: "All logged outgoing damage to other units divided by encounter seconds. Target identities and time alive are unavailable.",
    casts: countBy(casts, r => r.spell), failedCastRows: failed.length, failures: countBy(failed, r => r.spell),
    firstSwingSeconds: swings[0]?.t ?? null, lastSwingSeconds: swings.at(-1)?.t ?? null,
    lastCastSeconds: casts.at(-1)?.t ?? null, lastAttackSeconds: activity.at(-1)?.t ?? null,
    lastDamageSeconds: hits.at(-1)?.t ?? null, lastEventSeconds: rows.at(-1)?.t ?? null,
    cutoff: "Last successful or failed cast or white swing or Heroic Strike. Later effects still count as recorded damage. No death or downtime inferred.",
    overpower: recordedOverpowers(rows),
    gaps, gapDefinition: "Intervals over 3.5 seconds between white swings or Heroic Strikes. Causes unknown.",
    damageBySource: Object.fromEntries(Object.entries(Object.groupBy(hits, r => r.spell ?? "White swings"))
      .map(([spell, group]) => [spell, group.reduce((sum, r) => sum + (r.amount ?? 0), 0)])),
  };
}

function observedCost(rows, i) {
  const r = rows[i];
  if (!isCast(r) || isStance(r)) return 0;
  const cost = spellCost[r.spell];
  if (cost == null) return null;
  const refund = r.spell !== "Whirlwind" && rows.some(x =>
    x.event === "SPELL_MISSED" && x.spell === r.spell && Math.abs(x.t - r.t) < 0.05);
  return refund ? cost * 0.2 : cost;
}

function inferredHand(rows, i) {
  const r = rows[i];
  const before = rows.findLastIndex((x, j) => j < i && Number.isFinite(x.rage));
  const after = rows.findIndex((x, j) => j > i && Number.isFinite(x.rage));
  function difference(a, b) {
    const x = rows[a], y = rows[b];
    if (!x || !y || y.rage >= 99 || isStance(y)) return null;
    const cost = observedCost(rows, a);
    if (cost === null) return null;
    let delta = y.rage - x.rage + cost - 0.3 * (y.t - x.t);
    for (const row of rows.slice(a + 1, b)) {
      if (row.event === "SPELL_PERIODIC_ENERGIZE" && row.spell === "Bloodrage") delta--;
      else if ((isCast(row) && (isStance(row) || spellCost[row.spell] !== 0))
        || row.event === "SWING_DAMAGE" || row.event === "SPELL_ENERGIZE"
        || row.event === "SPELL_DAMAGE" && row.spell === "Windfury Totem") return null;
    }
    if (y.event === "SPELL_ENERGIZE") delta -= y.amount;
    return round(delta);
  }
  const base = difference(before, i);
  const overlapping = rows[before]?.event === "SWING_DAMAGE" && r.t - rows[before].t < 0.05;
  const early = rows[after] && isCast(rows[after]) && rows[after].t - r.t < 0.05;
  const extra = overlapping || early || rows[after]?.event === "SWING_DAMAGE" ? null : difference(i, after);
  const matches = (value, expected) => value !== null && value >= expected - 0.85 && value <= expected + 0.45;
  const factor = r.crit ? 2 : 1;
  const byBase = matches(base, 9.688 * factor) ? "main" : matches(base, 4.671 * factor) ? "off" : null;
  const byExtra = extra === null ? null : extra >= 1.9 && extra <= 3.15 ? "off" : extra >= -0.2 && extra <= 0.75 ? "main" : null;
  const conflict = byBase && byExtra && byBase !== byExtra;
  const via = conflict ? "conflict" : byBase ? "rage" : byExtra ? "delayed" : "unknown";
  return { hand: conflict ? null : byBase ?? byExtra, via, base, extra, corroborated: byBase != null && byBase === byExtra };
}

export function logSwings({ rows }) {
  const swings = [];
  for (const [i, r] of rows.entries()) {
    if (!isSwing(r)) continue;
    let label;
    if (r.spell === "Heroic Strike") label = { hand: "main", via: "Heroic Strike" };
    else if (typeof r.offHand === "boolean") label = { hand: r.offHand ? "off" : "main", via: "flag" };
    else if (r.event === "SWING_DAMAGE") label = inferredHand(rows, i);
    else label = { hand: null, via: "unknown" };
    swings.push({ row: i + 1, t: r.t, ...label });
  }
  return swings;
}

export function clockIntervals(rows, game) {
  const swings = game ? logSwings({ rows }) : rows.flatMap((e, i) =>
    e.kind === "damage" && ["mh_white", "oh_white", "heroic_strike"].includes(e.source)
      ? [{ row: i + 1, t: e.t, hand: e.source === "oh_white" ? "off" : "main", via: e.source }] : []);
  const changes = rows.flatMap(r => {
    if (!(game ? r.onSelf : r.kind === "aura" && r.on === "self")) return [];
    const name = game ? r.spell : r.name;
    if (name !== "Flurry" && name !== "Berserking") return [];
    const applied = game ? r.event === "SPELL_AURA_APPLIED" : r.change === "gain";
    const removed = game ? r.event === "SPELL_AURA_REMOVED" : r.change === "fade";
    return applied || removed ? [{ name, t: r.t, active: applied }] : [];
  });
  const intervals = [];
  const previous = {};
  for (const b of swings) {
    if (!b.hand) continue;
    const a = previous[b.hand];
    previous[b.hand] = b;
    if (!a) continue;
    const active = [];
    let reason = swings.some(s => !s.hand && s.row > a.row && s.row < b.row) ? "unknown hand between" : null;
    for (const name of ["Flurry", "Berserking"]) {
      const start = a.t + (game ? name === "Flurry" ? 0.06 : 0.01 : 1e-7);
      const end = b.t - (game ? 0.005 : 1e-7);
      const same = changes.filter(c => c.name === name);
      if (same.some(c => c.t > start && c.t < end)) reason ??= "haste change";
      if (same.findLast(c => c.t <= start)?.active) active.push(name);
    }
    const state = active.join("+") || "base";
    intervals.push({ hand: a.hand, state, startRow: a.row, endRow: b.row, from: a.t, to: b.t,
      seconds: round(b.t - a.t, 6), reason });
  }
  return { swings, intervals };
}
