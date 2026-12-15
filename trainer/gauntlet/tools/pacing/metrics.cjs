"use strict";

const round = n => Number(n.toFixed(4));

function distribution(samples) {
  const values = samples.filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return null;
  const percentile = q => round(values[Math.ceil(q * values.length) - 1]);
  return {
    n: values.length, mean: round(values.reduce((a, b) => a + b) / values.length),
    min: round(values[0]), p10: percentile(.10), p50: percentile(.5), p95: percentile(.95),
    p99: percentile(.99), p999: percentile(.999), max: round(values.at(-1)),
  };
}

function budget(values, hz) {
  if (!Number.isFinite(hz) || hz <= 0 || !values.length) return null;
  const threshold = 1000 / hz;
  let gaps = 0, missed = 0, consecutive = 0, longest = 0;
  for (const dt of values) {
    const slots = Math.max(0, Math.round(dt / threshold) - 1);
    missed += slots;
    if (slots) gaps++;
    consecutive = slots ? consecutive + 1 : 0;
    longest = Math.max(longest, consecutive);
  }
  return {
    hz, gaps, estimatedMissed: missed, estimatedMissPct: round(100 * missed / (missed + values.length)),
    longestGapRun: longest,
  };
}

function describe(values, hz) {
  if (!values.length) return null;
  const ms = distribution(values);
  return {
    ...ms, callbackHz: round(1000 * ms.mean), nominal: budget(values, hz),
    at60: budget(values, 60), at120: budget(values, 120),
    above20: values.filter(v => v > 20).length, above25: values.filter(v => v > 25).length,
    above33: values.filter(v => v > 1000 / 30).length, above50: values.filter(v => v > 50).length,
    above100: values.filter(v => v > 100).length,
  };
}

function intervals(rows, hz) {
  const deltas = [], arrivals = [], offsets = [], observation = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    offsets.push(r[1] - r[0]);
    observation.push(r[14]);
    if (!i) continue;
    deltas.push(r[0] - rows[i - 1][0]);
    arrivals.push(r[1] - rows[i - 1][1]);
  }
  return {
    rafMs: describe(deltas, hz), arrivalsMs: describe(arrivals, hz),
    callbackAgeMs: distribution(offsets), observerMs: distribution(observation),
  };
}

function attempt(raw, number, script, hz) {
  const rows = raw.rows.filter(r => r[2] === number);
  const sound = raw.audio.filter(r => r[1] === number);
  const cues = raw.cues.filter(r => r[1] === number);
  const headings = raw.views.filter(v => v.attempt === number && Number.isFinite(v.headingRad)).map(v => v.headingRad);
  const inputs = raw.inputs.filter(r => script[r[0]]?.[3] === number);
  const actions = inputs.filter(r => script[r[0]][0] === "keydown");
  const bursts = actions.filter((r, i) => i && script[actions[i - 1][0]][1] === script[r[0]][1] &&
    r[2] - actions[i - 1][2] <= 200).map(r => r[2]);
  const impacts = cues.filter(c => c[3] === "damage" && c[10] > 0);
  const damage = rows.filter((r, i) => r[7] > (rows[i - 1]?.[7] ?? 0));
  const first = {
    click: inputs[0]?.[2], frame: rows[0]?.[1],
    step: rows.find(r => r[12] > 0 && r[13] & raw.bits.moving)?.[1],
    charge: rows.find(r => r[13] & raw.bits.charging)?.[1],
    contact: rows.find(r => r[13] & raw.bits.melee && !(r[13] & raw.bits.charging))?.[1],
    damage: damage[0]?.[1], damageCue: impacts[0]?.[0],
    jump: rows.find(r => r[13] & raw.bits.jumping)?.[1],
    execute: rows.find(r => r[13] & raw.bits.execute)?.[1],
    ending: rows.find(r => r[3] === "ending")?.[1],
    results: rows.find(r => r[3] === "results")?.[1],
  };
  const groups = new Map();
  const add = (label, dt) => {
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(dt);
  };
  const slowest = [];
  let j = 0, k = 0, m = 0, turnOnImpact = 0, movedAtContact = false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], prev = rows[i - 1] ?? raw.rows[raw.rows.indexOf(row) - 1];
    if (!prev) continue;
    const t = row[1], dt = row[0] - prev[0], phase = row[3];
    const turning = row[10] !== 0 && Number.isFinite(row[9]) && row[9] !== prev[9];
    const steering = turning || row[11] !== 0;
    while (j < damage.length && damage[j][1] < prev[1] - 100) j++;
    while (k < bursts.length && bursts[k] < prev[1] - 150) k++;
    while (m < inputs.length && inputs[m][2] < prev[1] - 50) m++;
    const impact = j < damage.length && damage[j][1] <= t + 50;
    const rapid = k < bursts.length && bursts[k] <= t;
    const input = m < inputs.length && inputs[m][2] <= t;
    add(phase, dt);
    if (phase === "fight") {
      if (row[13] & raw.bits.charging) add("charge", dt);
      if (row[13] & raw.bits.execute) add("execute", dt);
      if (row[4] < 14) add("opening14s", dt);
      else if (!(row[13] & raw.bits.execute)) add("sustain", dt);
      if (impact) add("impact", dt);
      if (steering) add("steering", dt);
      if (steering && impact) add("steeringImpact", dt);
      if (turning && impact) turnOnImpact++;
      if (turning && Math.abs(t - first.contact) <= 150) movedAtContact = true;
      if (row[13] & raw.bits.jumping) add("airborne", dt);
    }
    if (rapid) add("rapid", dt);
    if (input) add("input", dt);
    if (prev[3] !== phase || prev[2] !== number) add("to_" + phase, dt);
    for (const [label, time] of Object.entries(first)) {
      if (time !== undefined && prev[1] <= time + 400 && t >= time - 100) add("first_" + label, dt);
    }
    if (slowest.length < 12 || dt > slowest.at(-1).intervalMs) {
      slowest.push({ atMs: t, intervalMs: round(dt), phase, from: prev[3], t: row[4], steering, impact, rapid, input });
      slowest.sort((a, b) => b.intervalMs - a.intervalMs);
      slowest.length = Math.min(slowest.length, 12);
    }
  }
  const renderAdvance = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], prev = rows[i - 1];
    if (r[3] !== "fight" || prev[3] !== "fight") continue;
    renderAdvance.push((r[5] - prev[5]) * 1000 - (r[0] - prev[0]));
  }
  const firstEffects = {};
  for (const cue of cues) {
    if (!cue[4] || Object.hasOwn(firstEffects, cue[4])) continue;
    firstEffects[cue[4]] = { atMs: cue[0], afterClickMs: round(cue[0] - first.click), contextS: cue[7] };
  }
  const age = impacts.map(c => 1000 * (c[5] - c[6]));
  const end = rows.at(-1)?.[1];
  function events(name) {
    const list = raw.entries[name];
    if (!list) return null;
    const subset = list.filter(([t, length]) => t <= end && t + length >= first.click);
    return { count: subset.length, durationMs: distribution(subset.map(e => e[1])) };
  }
  return {
    number, firstObservedMs: first, rows: rows.length, lastFightS: rows.at(-1)?.[4],
    first14sFightS: rows.find(r => r[4] >= 14)?.[4] ?? null,
    frames: intervals(rows, hz), groups: Object.fromEntries(Array.from(groups, ([key, times]) => [key, describe(times, hz)])),
    longTasks: events("longtask"), longAnimationFrames: events("long-animation-frame"),
    engineAdvanceMinusRafMs: distribution(renderAdvance),
    keys: actions.length, repeatedKeys: bursts.length, inputs: inputs.length,
    trusted: inputs.filter(i => i[3]).length, turnsAtPositiveDamage: turnOnImpact,
    turnedAtContact: movedAtContact, cameraRangeRad: headings.length > 1 ? Math.max(...headings) - Math.min(...headings) : null, slowest,
    damageFrames: damage.length, finalDamage: rows.at(-1)?.[7],
    audio: {
      firstEffects, firstDamageCue: impacts[0] ?? null, damageCues: impacts.length,
      firstSignalMeterMs: sound.find(s => s[9] > 0)?.[0] ?? null,
      firstRunningMs: sound.find(s => s[6])?.[0] ?? null,
      graphStartMinusContactMs: distribution(age), last: sound.at(-1) ?? null,
    },
  };
}

function summarize({ raw, native, script, mode, sends }) {
  const hz = native.displayHz;
  const attempts = Array.from({ length: mode === "full" ? 2 : 1 }, (_, index) => attempt(raw, index + 1, script, hz));
  const startup = raw.rows.filter(r => !r[2]);
  const problems = new Set(raw.problems);
  if (!raw.rows.length || !raw.graphics || !raw.ready) problems.add("absent measurements");
  if (sends.length !== script.length) problems.add("unfinished sends");
  if (raw.inputs.length !== script.length || raw.inputs.some((r, i) => r[0] !== i || !r[3])) problems.add("input integrity");
  if (raw.rows.some((r, i) => i && r[0] <= raw.rows[i - 1][0])) problems.add("non-monotonic rAF");
  for (const result of attempts) {
    const prefix = "attempt " + result.number + " ";
    const start = result.firstObservedMs;
    const missing = ["step", "charge", "contact", "damage", "jump"].filter(k => !Number.isFinite(start[k]));
    for (const key of missing) problems.add(prefix + key + " missing");
    if (!result.repeatedKeys || !result.groups.steering || !result.turnedAtContact) problems.add(prefix + "input coverage");
    if (!(result.cameraRangeRad > .001)) problems.add(prefix + "camera heading unchanged");
    if (!result.audio.damageCues || !result.audio.firstSignalMeterMs) problems.add(prefix + "impact signal unconfirmed");
    if (mode === "full") {
      const report = raw.reports.find(r => r.attempt === result.number);
      if (!start.execute || !start.ending || !start.results || !report?.manual || report.seconds !== 180 ||
          !(report.expectation > 0) || report.iterations !== 5000 || report.standIns !== 0 ||
          !(report.dps > 0) || !report.movements || !report.presses) problems.add(prefix + "manual results incomplete");
      if (result.number === 2 && (report?.seed !== raw.reports[0]?.seed || report?.previousSeed !== report?.seed)) {
        problems.add("repeat seed");
      }
    } else if (!(result.lastFightS >= 13.5)) problems.add("short smoke");
  }
  return {
    problems: [...problems], startup: intervals(startup, hz), attempts,
    throughAllPhases: intervals(raw.rows, hz), sendLatenessMs: distribution(sends.map(row => row[2])),
  };
}

module.exports = { budget, describe, distribution, intervals, summarize };
