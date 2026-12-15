import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { evaluate, install, key, open, proof, run, stats } from "./native.mjs";

function prepare() {
  const n = __trainer;
  tap.sources = [];
  tap.pcm = [0, 1].map(() => new Float32Array(tap.ctx.sampleRate * 130));
  const numbers = new WeakSet();
  tap.first = [];
  tap.lines = new Set();
  tap.contacts = [];
  tap.footfalls = [];
  tap.draws = 0;
  tap.terminal = { early: 0 };
  tap.check = () => {
    const a = n.audio();
    const phase = n.state().phase;
    const now = a.sceneTime;
    const ending = tap.terminal;
    if (phase === "fight") {
      if (a.log.some((n) => n.kind === "kill" || n.kind === "fall")) ending.early++;
      ending.lastLive = { draw: tap.draws, scene: now, sources: tap.sources.length };
    }
    if (phase === "ending" && !ending.firstEnded)
      ending.firstEnded = { draw: tap.draws, scene: now, sources: tap.sources.length };
    for (const svg of document.querySelectorAll("svg.damage")) {
      if (numbers.has(svg)) continue;
      numbers.add(svg);
      tap.first.push({ t: now, text: svg.getAttribute("aria-label") });
    }
    for (const line of document.querySelectorAll(".log > *")) tap.lines.add(line.textContent);
    if (phase === "results") return;
    const latest = n.scene();
    if (!latest.frozen) throw Error("Expected frozen input");
    const label = String(now) + ":" + JSON.stringify([latest.footfalls, latest.contacts]);
    if (label !== tap.last) {
      tap.contacts.push(...latest.contacts);
      tap.footfalls.push(...latest.footfalls);
    }
    tap.last = label;
  };
  tap.advance = async (frames, hz = 60) => {
    tap.check();
    for (let i = 0; i < frames; i++) {
      if (n.state().phase === "results") break;
      n.step(1 / hz);
      tap.draws++;
      tap.check();
      if (i % 6 === 0) {
        tap.read();
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const { phase, snapshot: s } = n.state();
    const { sceneTime, log } = n.audio();
    return { phase, time: sceneTime.toFixed(3), t: s.t.toFixed(2), stance: s.stance, rage: Math.floor(s.rage),
      focus: document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName,
      sound: document.querySelector('.trainer-sound [aria-label="Sound settings"]')?.getAttribute("aria-expanded"),
      dist: s.distance?.toFixed(2), facing: s.facingTarget,
      last: log.slice(tap.printed ?? 0).map((e) => e.kind).join(",") };
  };
  return true;
}

function similarity(source, at) {
  const data = [source.getChannelData(0), source.getChannelData(1)];
  const rate = tap.ctx.sampleRate;
  const size = Math.round(rate * 0.019);
  const start = Math.round(at * rate);
  let best = 0, lag = 0, energy = 0;
  const template = [0, 1].map((side) => Float32Array.from({ length: size }, (_, i) => {
    const sample = data[side][Math.round(i * source.sampleRate / rate)];
    energy += sample * sample;
    return sample;
  }));
  for (let delta = -128; delta <= 768; delta += 128) {
    let dot = 0, sum = 0;
    for (let side = 0; side < 2; side++) {
      const pcm = tap.pcm[side], reference = template[side];
      for (let i = 0; i < size; i++) {
        const x = pcm[start + delta + i] ?? 0;
        dot += x * reference[i];
        sum += x * x;
      }
    }
    const corr = dot / Math.sqrt(sum * energy || 1);
    if (corr > best) {
      best = corr;
      lag = delta;
    }
  }
  return { correlation: Math.round(best * 10000) / 10000, lagFrames: lag };
}

async function finish() {
  await tap.progress(0.27);
  const { log, ...output } = tap.report();
  const buffers = new Map();
  const matched = log.map((row, i) => {
    const source = tap.sources[i];
    if (!source || row.contextTime !== source.when) return row;
    if (!buffers.has(source.buffer)) buffers.set(source.buffer, buffers.size + 1);
    return { ...row, bufferId: buffers.get(source.buffer), callTime: source.now,
      ...tap.similarity(source.buffer, row.contextTime) };
  });
  const timeline = __trainer.report();
  return { ...output, firstClick: tap.firstClick, sessionStarts: tap.sources.length, log: matched,
    draws: tap.draws, lines: [...tap.lines], first: tap.first, terminal: tap.terminal,
    footfalls: tap.footfalls, contacts: tap.contacts, phase: __trainer.state().phase,
    tally: timeline?.tally, inputLog: timeline?.inputLog, standIns: timeline?.standIns };
}
const advance = (count, hz) => evaluate(async (frames, hz) => {
  const state = await tap.advance(frames, hz);
  tap.printed = __trainer.audio().log.length;
  return state;
}, count, hz ?? 60);
const hold = (k, count) => [{ do: "keydown", k }, advance(count), { do: "keyup", k }];
const wheel = (dy = -100) => ({ do: "mouse", action: "wheel", dy });
const manual = [
  { do: "click", selector: '.trainer-sound [aria-label="Sound settings"]', quiet: true },
  ...hold("KeyW", 20),
  { do: "shot", clip: { x: 1210, y: 0, width: 390, height: 360 }, path: proof + "/sound-open.png", quiet: true },
  ...hold("KeyA", 33), ...hold("KeyD", 33), key("Space"), advance(67),
  ...hold("KeyQ", 14), ...hold("KeyE", 14),
  key("Meta+1"), advance(14), key("Escape"), key("Digit2"), advance(69), key("KeyX"), advance(5),
  key("Meta+3"), advance(28), key("Digit1"), advance(70),
  key("Digit4"), advance(8), key("Digit4"), advance(71), key("Digit5"), advance(28),
  wheel(), advance(25), key("Shift+Equal"), advance(12), wheel(), advance(58),
  ...hold("KeyS", 31), ...hold("KeyW", 19),
  ...hold("KeyE", 39), key("Digit5"), advance(5), ...hold("KeyQ", 39),
  key("KeyF"), advance(68), key("Digit8"), advance(71), key("Digit5"), advance(38),
  wheel(), advance(42), key("Digit4"), advance(70), key("Digit8"), advance(98),
  key("Meta+2"), advance(73), key("Digit6"), advance(110), key("Meta+3"), advance(96),
  key("Digit5"), advance(97), key("Digit4"), advance(100), key("Digit7"), advance(98),
  key("Digit7"), advance(95), key("Digit7"), advance(589),
];
export function sessionSteps(mode, duration) {
  const script = mode === "manual" ? manual : [advance(60 * (duration + 8))];
  return [open(duration), evaluate(install), { do: "click", x: 8, y: 8, quiet: true },
    evaluate(async () => {
      await tap.progress(0.17);
      const { running, voices, contextTime } = __trainer.audio();
      const peak = tap.rows.reduce((p, r) => Math.max(p, r.l.peak, r.r.peak), 0);
      tap.firstClick = { running, voices, contextTime, peak };
      return true;
    }), evaluate(prepare),
    { do: "eval", js: "tap.similarity = " + similarity.toString() + "; true" },
    { do: "start", mode, seed: mode === "manual" ? 7 : 5, quiet: true },
    ...script, evaluate(finish)];
}

export async function verifySession(name, values, mode, duration) {
  const { draws, lines, first, footfalls, contacts, phase, tally, inputLog, standIns, ...report } = values.at(-1);
  const { log } = report;
  const hits = log.filter((r) => r.event.kind === "damage");
  const resident = first.slice();
  const missing = hits.filter(({ event, startTime }) => {
    const text = event.label + " " + event.outcome + " " + Math.round(event.amount);
    const index = resident.findIndex((r) => r.text === text && r.t === startTime);
    if (index === -1) return true;
    resident.splice(index, 1);
    return false;
  });
  const white = hits.filter((n) => /^(mh_white|oh_white)$/.test(n.event.source));
  const hand = {};
  const ids = new Map();
  for (const row of white) {
    const side = row.event.source;
    assert.notEqual(hand[side], row.kind + row.variant);
    hand[side] = row.kind + row.variant;
    assert.notEqual(ids.get(side), row.bufferId);
    ids.set(side, row.bufferId);
  }
  const evidence = hits.filter((n) => n.correlation > 0.35);
  const unused = log.slice();
  const casts = [...new Set([...lines, ...(inputLog ?? [])])].filter((v) => v.endsWith(" · cast"));
  const silentCasts = casts.filter((line) => {
    const [, t, name] = /^(?:Prep )?([\d.]+)\s+(.+) · cast$/.exec(line) ?? [];
    const id = name?.toLowerCase().replaceAll(" ", "_");
    const index = unused.findIndex(({ event: e, kind }) => id && Math.abs(e.t - Number(t)) <= 0.05001
      && (e.command === id || e.source === id || kind === id || kind.startsWith(id + "_")
        || e.source?.startsWith(id + "_") || e.name === name));
    if (index < 0) return true;
    unused.splice(index, 1);
    return false;
  });
  const sampleCount = report.rows.reduce((s, row) => s + row.frames, 0);
  const power = report.rows.reduce((s, row) => s + (row.l.rms ** 2 + row.r.rms ** 2) * row.frames, 0);
  const thirty = (log.find((n) => n.kind === "pull")?.startTime ?? 0) + 30;
  const opening = log.filter((n) => n.startTime <= thirty + 1e-8);
  const summary = {
    ...stats(report), phase, draws, visibleLines: lines.length, numbers: first.length,
    stereoRms: Math.sqrt(power / (2 * sampleCount)), coverage: sampleCount / report.sampleRate / report.contextTime,
    casts: casts.length, silentCasts,
    firstThirty: { starts: opening.length, hits: opening.filter((n) => n.event.kind === "damage").length,
      casts: casts.filter((v) => Number(/^(?:Prep )?([\d.]+)/.exec(v)?.[1]) <= 30).length },
    hits: hits.length, matchingNumbers: hits.length - missing.length, motion: footfalls.length,
    correlationOver035: evidence.length, white: white.length, standIns,
    maxContactDelay: Math.max(...hits.map((n) => Math.abs(n.startTime - n.contactTime))),
    maxScheduleAge: Math.max(...log.map((n) => Math.abs(n.callTime - n.contextTime))),
    maxMeasuredLagFrames: Math.max(...evidence.map((n) => n.lagFrames)),
    unmatched: missing.map((n) => [n.startTime, n.kind]), extraNumbers: resident,
    cues: [...new Set(log.map((n) => n.kind))],
  };
  const records = values.filter((v) => v?.time);
  console.log(summary);
  if (mode === "manual") console.table(records);
  await writeFile(proof + "/" + name + ".json", JSON.stringify({ summary, records, log, first, footfalls, contacts,
    tally, lines, inputLog, blocks: report.rows }));
  assert.equal(phase, "results");
  assert(report.firstClick.running && report.firstClick.peak > 0 && report.firstClick.voices >= 2);
  assert.equal(report.sessionStarts, log.length);
  assert(log.length > lines.length && casts.length > 0);
  assert.equal(silentCasts.length, 0);
  assert(white.length >= duration / 2);
  assert.equal(summary.silent, 0);
  assert(report.running && !report.stalled && !report.stalls && !report.dropped);
  assert(report.meter.audible > 0 && report.meter.maxPeak > 0.08);
  assert(summary.peak < 0.84 && summary.peak > 0.08);
  assert(summary.maxContactDelay < 0.017);
  assert(summary.maxScheduleAge < 0.017);
  assert.equal(report.playbackStats?.underrunEvents ?? 0, 0);
  assert.equal(missing.length, 0);
  assert.equal(resident.length, 0);
  assert(hits.length > 15 && evidence.length >= hits.length * 0.55);
  assert(log.every((n) => "correlation" in n));
  for (const kind of ["pull", "execute_phase", "kill", "fall"])
    assert.equal(log.filter((n) => n.kind === kind).length, 1);
  const kill = log.find((n) => n.kind === "kill");
  const fall = log.find((n) => n.kind === "fall");
  const { lastLive, firstEnded, early } = report.terminal;
  assert.equal(early, 0);
  assert.equal(firstEnded.draw, lastLive.draw + 1);
  assert(log.indexOf(kill) >= lastLive.sources && log.indexOf(kill) < firstEnded.sources);
  assert(kill.startTime > lastLive.scene && Math.abs(firstEnded.scene - kill.startTime) <= 1 / 60 + 1e-8);
  assert(Math.abs(log.find((n) => n.kind === "pull").contactTime + duration - kill.startTime) <= 1 / 60 + 1e-8);
  assert(Math.abs(kill.callTime - kill.contextTime) < 0.017);
  assert(Math.abs(fall.contactTime - kill.contactTime - 16 / 30) < 1e-6);
  if (mode === "manual") {
    assert(+records[0].dist < 13 && records[0].sound === "true" && records[0].focus === "dialog");
    assert(records[6].stance === "battle" && records[6].sound === "true" && records[7].sound === "false");
    for (const name of ["scuff", "step", "jump", "land", "charge", "arrive", "melee_lost", "engaged", "facing_lost",
      "queue", "buffered", "execute_phase"]) assert(summary.cues.includes(name), name);
  }
}

if (import.meta.main) {
  const mode = process.argv[2] ?? "manual";
  const name = process.argv[3] ?? mode;
  const duration = Number(process.argv[4] ?? 30);
  await verifySession(name, await run(name, sessionSteps(mode, duration)), mode, duration);
}
