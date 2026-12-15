"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const { route, script } = require("./route.cjs");
const { describe, distribution, summarize } = require("./metrics.cjs");
const { visible } = require("./benchmark.cjs");

const root = path.resolve(__dirname, "../../rounds/r5");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const round = value => Number(value.toFixed(4));

function load(file) {
  const absolute = path.resolve(file);
  const relative = path.relative(root, absolute);
  if (!/^(?:desktop|lead|pacing)\/[a-z0-9_-]+\.json$/i.test(relative) || fs.realpathSync(absolute) !== absolute) {
    throw Error("invalid evidence path");
  }
  return JSON.parse(fs.readFileSync(absolute, "utf8"));
}

function cpu(samples) {
  const byType = {};
  for (const type of ["Trainer", "GPU", "Browser", "Utility"]) {
    const rows = samples.slice(1).map(s => s.processes.filter(p => p[0] === type)).filter(a => a.length);
    const percentages = rows.map(a => a.reduce((sum, p) => sum + p[1], 0));
    const memory = rows.map(a => a.reduce((sum, p) => sum + p[4], 0));
    byType[type] = {
      percentCPUUsage: distribution(percentages),
      peakWorkingSetMiB: memory.length ? round(Math.max(...memory) / 1024) : null,
    };
  }
  return {
    measurements: samples.length, byType, load1m: distribution(samples.map(s => s.load[0])),
    displayHz: [...new Set(samples.map(s => s.hz))],
    occluded: samples.every(s => s.occluded === null) ? null : samples.some(s => s.occluded),
  };
}

function tail(raw) {
  const product = raw.graphics?.productTailMs ?? [];
  if (!product.length || raw.rows.length <= product.length) return null;
  const last = raw.rows.slice(-product.length - 1);
  const observation = product.map((dt, i) => Math.abs(last[i + 1][0] - last[i][0] - dt));
  return { samples: product.length, maxAbsDifferenceMs: round(Math.max(...observation)) };
}

function work(bench, index) {
  const rows = bench.raw.rows.filter(r => r[2] === index && r[3] === "fight");
  const events = bench.raw.inputs.filter(r => bench.script[r[0]]?.[3] === index);
  const residual = { all: [], input: [], other: [] };
  const costs = [], timestamp = [], arrival = [], steering = [];
  let z = 0, bursts = 0, previousSign = 0;
  const worst = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const dt = b[0] - a[0], arrived = b[1] - a[1];
    const advance = (b[5] - a[5]) * 1000;
    const difference = advance - dt;
    while (z < events.length && events[z][2] <= a[1]) z++;
    const input = z < events.length && events[z][2] <= b[1];
    residual.all.push(Math.abs(difference));
    residual[input ? "input" : "other"].push(Math.abs(difference));
    const sign = Math.abs(difference) > 1 ? Math.sign(difference) : 0;
    if (previousSign * sign === -1) bursts++;
    previousSign = sign;
    costs.push(b[14]);
    timestamp.push(dt);
    arrival.push(arrived);
    if (b[10] || b[11]) steering.push(dt);
    if (worst.length < 8 || dt > worst.at(-1).dt) {
      worst.push({
        atMs: b[1], dt: round(dt), arrivalMs: round(arrived), engineMs: round(advance),
        fightS: b[4], steering: !!(b[10] || b[11]), damage: b[7] > a[7], input,
        observerMs: b[14],
      });
      worst.sort((x, y) => y.dt - x.dt);
      worst.length = Math.min(worst.length, 8);
    }
  }
  const hz = bench.native.displayHz;
  const absoluteError = Object.fromEntries(Object.entries(residual).map(([kind, data]) => [kind, distribution(data)]));
  return {
    rafMs: describe(timestamp, hz), arrivalsMs: describe(arrival, hz), observerMs: distribution(costs),
    steeringMs: describe(steering, hz), absEngineAdvanceMinusRafMs: absoluteError,
    oppositeConsecutiveErrorsAbove1ms: bursts, worst,
  };
}

function review(data, reservation) {
  const bench = data.benchmark;
  const { preflight, native } = data;
  if (!bench?.raw || !native || !preflight || !/^trial[0-9]+$/.test(preflight.freeze)) throw Error("missing evidence");
  const errors = [];
  const expect = (ok, label) => { if (!ok) errors.push(label); };
  expect(data.passed && data.launched && native.passed && bench.passed && data.exitCode === 0, "incomplete run");
  expect(sha(fs.readFileSync(path.join(root, preflight.freeze, "freeze.json"))) === preflight.sha256, "receipt");
  expect(preflight.mode === "foreground-offline" && preflight.observer && native.muted && native.sandboxed &&
    native.navigations === 1 && native.nativeWindows === 1 && native.views === 1 && native.blocked?.length === 0, "isolation");
  expect(!preflight.diagnostic && !data.diagnostic, "instrumented run");
  expect(reservation?.status === "ok" && reservation.slots_held && reservation.group_cleared &&
    reservation.start?.queue?.reserved_slots === 2 && reservation.end?.queue?.reserved_slots === 2, "reservation");
  const { raw } = bench;
  expect(bench.native.samples.length >= 2 && bench.native.samples.every(visible), "native foreground");
  expect(raw.visibility.length >= 2 && raw.visibility.every(v => v[2] && v[3] && !v[4]), "renderer foreground");
  expect(native.verifiedDimensions && raw.sizes.length && raw.sizes.every(r => r.slice(1).join() === "1728,1117,2,1728,1117,3456,2234"),
    "native content");
  expect(raw.graphics?.physical?.join() === "3456,2234" && raw.graphics?.antialias && raw.graphics?.samples >= 2, "backing and MSAA");
  expect(isDeepStrictEqual(bench.script, script(route(bench.mode))), "route");
  const hashes = Object.fromEntries(["benchmark.cjs", "observer.cjs", "route.cjs", "metrics.cjs"].map(name =>
    [name, preflight.probe[name] === sha(fs.readFileSync(path.join(__dirname, name)))]));
  const computed = summarize(bench);
  expect(isDeepStrictEqual(JSON.parse(JSON.stringify(computed)), bench.summary), "recomputed statistics");
  errors.push(...computed.problems);
  const summary = computed.attempts.map(a => ({
    attempt: a.number, keys: a.keys, repeatedKeys: a.repeatedKeys, trusted: a.trusted, damageFrames: a.damageFrames,
    contactTurn: a.turnedAtContact, cameraRangeRad: a.cameraRangeRad,
    longTasks: a.longTasks, longAnimationFrames: a.longAnimationFrames,
    phases: Object.fromEntries(["prepull", "to_fight", "charge", "first_contact", "first_damage", "opening14s", "sustain",
      "steeringImpact", "rapid", "execute", "ending", "to_results", "results"].map(name => [name, a.groups[name] ?? null])),
    fight: work(bench, a.number),
    audio: {
      damageCues: a.audio.damageCues, firstDamage: a.audio.firstDamageCue,
      graphStartMinusContactMs: a.audio.graphStartMinusContactMs,
      firstMeterSignalMs: a.audio.firstSignalMeterMs, stalls: a.audio.last?.[7], dropped: a.audio.last?.[8],
    },
  }));
  const { productTailMs, ...graphics } = raw.graphics ?? {};
  return {
    validCleanRun: !errors.length, exceptions: errors, freeze: preflight.freeze, sha256: preflight.sha256,
    mode: bench.mode, matchesCurrentFiles: hashes, startup: { observedReadyMs: bench.native.readyMs,
      rendererReadyMs: raw.ready, navigation: raw.page, interval: computed.startup.rafMs },
    schedulerLatenessMs: computed.sendLatenessMs, resources: cpu(bench.native.samples),
    graphics, productTail: tail(raw), attempts: summary, results: raw.reports,
  };
}

function main([file, receipt]) {
  if (!file) throw Error("missing evidence");
  const document = load(file);
  const report = receipt ?? path.join(path.dirname(file), document.reservation ?? "");
  if (path.basename(report) !== document.reservation) throw Error("unmatched reservation");
  const result = review(document, load(report));
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  if (!result.validCleanRun) process.exitCode = 1;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch {
    process.stderr.write("Supply a local R5 native run JSON and its matching reservation JSON.\n");
    process.exitCode = 2;
  }
}

module.exports = { review, work, tail };
