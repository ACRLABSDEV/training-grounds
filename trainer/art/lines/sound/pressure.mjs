import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

const root = "gauntlet/rounds/r5/";
const proof = root + "sound/";
const read = (path) => JSON.parse(readFileSync(root + path, "utf8"));
registerHooks({
  resolve(path, context, next) {
    return next(path.startsWith(".") && !path.includes(".ts") ? path + ".ts" : path, context);
  },
  load(url, context, next) {
    if (!url.endsWith("audio/score.ts?before")) return next(url, context);
    const source = execFileSync("tar", ["-xOf", root + "trial04/source.tgz", "app/src/audio/score.ts"]);
    return { shortCircuit: true, format: "module-typescript", source };
  },
});
const { soundtrack: before } = await import("../../../app/src/audio/score.ts?before");
const { soundtrack: after } = await import("../../../app/src/audio/score.ts");
const { repeatTracker, refusalWindow } = await import("../../../app/src/scene/feedbackRepeat.ts");
const { synthesize } = await import("../../../app/src/audio/synthesize.ts");
const { rate } = await import("../../../app/src/audio/catalog.ts");

const normalize = (name) => name.toLowerCase().replaceAll(" ", "_");
const report = read("lead/cost-c-reports.json")[2];
assert.equal(report.seed, 2550139190);
assert.equal(report.timeline.deniedAtRelease.length, 0);
const queued = new Set(report.presses.filter((p) => p.outcome === "queued").map((p) => p.command));
const releases = report.timeline.lanes.flatMap(({ name, casts }) => {
  const command = normalize(name);
  if (!queued.has(command)) return [];
  return casts.filter((t) => !report.presses.some((p) =>
    p.command === command && p.outcome === "cast" && Math.abs(p.t - t) < 1e-8))
    .map((t) => ({ t, command, outcome: "cast", release: true }));
});
const schedule = [...releases, ...report.presses].sort((a, b) => a.t - b.t);
let frames = 0;
const keys = [];
for (const event of read("lead/refusals.json")) {
  if (event.do === "frames") {
    assert.equal(event.dt, 1 / 60);
    frames += event.count;
  }
  if (event.do === "realkey" && ["Digit4", "Digit5"].includes(event.k))
    keys.push([frames, event.k === "Digit4" ? "whirlwind" : "bloodthirst"]);
}
const start = 2.6;
const pair = report.presses.filter((p) => p.t >= start && p.t < start + 6);
assert.equal(keys.length, 60);
assert.equal(pair.length, keys.length);
for (const [i, [frame, command]] of keys.entries()) {
  assert.equal(pair[i].command, command);
  assert(Math.abs(pair[i].t - start - (frame - keys[0][0]) / 60) < 1e-8);
}

function score(policy, sequence) {
  const notes = [];
  const sound = policy((n) => {
    if (n.event.kind === "denied") notes.push(n);
  });
  const tracker = repeatTracker();
  for (const press of sequence) {
    const { t, command, reason, release } = press;
    const frame = { time: t, snapshot: null };
    if (release) {
      tracker.release(press, t);
      sound.update(frame, [{ kind: "cast", command, t, elapsed: t, contactTime: t, queued: true }]);
    } else {
      const repeat = tracker.observe(press, t);
      if (press.outcome === "denied")
        sound.update(frame, [{ kind: "denied", command, reason, repeat, t, elapsed: t, contactTime: t }]);
      else {
        sound.update(frame, []);
        sound.pressed(press);
      }
    }
  }
  return notes;
}

const bank = new Map();
function dry(notes, from, seconds) {
  const out = new Float32Array(2 * Math.ceil(seconds * rate));
  for (const n of notes) {
    const key = n.kind + n.variant;
    if (!bank.has(key)) bank.set(key, synthesize(n.kind, n.variant));
    const channels = bank.get(key);
    assert(!n.pan);
    const offset = Math.round((n.startTime - from) * rate);
    for (let i = 0; i < channels[0].length && offset + i < out.length / 2; i++) {
      out[2 * (offset + i)] += channels[0][i] * n.gain * 0.75;
      out[2 * (offset + i) + 1] += channels[1][i] * n.gain * 0.75;
    }
  }
  return out;
}

const db = (a) => 20 * Math.log10(a);
function measure(pcm) {
  let peak = 0, energy = 0, active = 0, bin = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i];
    peak = Math.max(peak, Math.abs(x));
    energy += x * x;
    bin += x * x;
    if ((i + 1) % 960 === 0) {
      if (bin / 960 >= 1e-6) active++;
      bin = 0;
    }
  }
  assert(peak > 0 && peak < 0.75 * 0.55);
  return { peakDb: db(peak), rmsDb: db(Math.sqrt(energy / pcm.length)), activeMs: active * 10 };
}

function evaluate(sequence, from, seconds, clips) {
  const rows = sequence.filter((p) => p.t >= from && p.t < from + seconds && !p.release);
  const count = rows.filter((p) => p.outcome === "denied").length;
  const take = (policy) => {
    const notes = score(policy, sequence).filter((n) => n.startTime >= from && n.startTime < from + seconds);
    const signal = dry(notes, from, seconds);
    if (clips) clips.push(signal);
    return { starts: notes.length, ...measure(signal),
      ...(clips ? { cues: notes.map((n) => [n.startTime, n.event.command, n.event.reason, n.kind, n.gain]) } : {}) };
  };
  const old = take(before), current = take(after);
  return { presses: rows.length, failures: count, before: old, after: current, changeDb: current.rmsDb - old.rmsDb };
}

const clips = [];
const burst = evaluate(schedule, start, 6, clips);
const long = evaluate(schedule, 0, 30);
assert.equal(burst.before.starts, 58);
assert.equal(long.failures, 245);

const masked = [];
const gaps = [];
const repeats = [];
for (let i = 1; i <= 5; i++) {
  const rows = readFileSync("gauntlet/bar/combat/pull_" + i + ".jsonl", "utf8").trim().split("\n")
    .map(JSON.parse).filter((e) => /^SPELL_CAST_(FAILED|SUCCESS)$/.test(e.event));
  const timeline = rows.map(({ spell, t, event }) => ({ t: t - rows[0].t, command: normalize(spell),
    outcome: event === "SPELL_CAST_FAILED" ? "denied" : "cast" }));
  for (let j = 1; j < timeline.length; j++) {
    const current = timeline[j], previous = timeline[j - 1];
    const dt = current.t - previous.t;
    gaps.push(dt);
    if (current.command === previous.command && current.outcome === "denied" && previous.outcome === "denied")
      repeats.push(dt);
  }
  const cases = {};
  for (const reason of ["cooldown", "rage"]) {
    const inputs = timeline.map((r) => r.outcome === "cast" ? r : { ...r, reason });
    cases[reason] = evaluate(inputs, 0, timeline.at(-1).t + 0.2);
  }
  masked.push({ pull: i, ...cases });
}

const mix = readFileSync(proof + "mix.wav");
assert.equal(mix.readUInt32LE(24), rate);
const excerpt = new Float32Array(clips[0].length);
for (let i = 0; i < excerpt.length; i++) excerpt[i] = mix.readInt16LE(44 + 2 * (i + 2 * rate)) / 32768;
function audition(filename, takes, backing = false) {
  const gap = 2 * rate * 0.6;
  const data = Buffer.alloc(44 + 2 * (takes[0].length * takes.length + gap * (takes.length - 1)));
  mix.copy(data, 0, 0, 44);
  data.writeUInt32LE(data.length - 8, 4);
  data.writeUInt32LE(data.length - 44, 40);
  for (const [take, clip] of takes.entries()) {
    assert.equal(clip.length, takes[0].length);
    const offset = take * (clip.length + gap);
    for (let i = 0; i < clip.length; i++) {
      const edge = Math.min(1, (i + 1) / 1920, (clip.length - i) / 1920);
      const output = clip[i] + (backing ? excerpt[i] * edge : 0);
      assert(Math.abs(output) < 1);
      data.writeInt16LE(Math.round(output * 32767), 44 + 2 * (offset + i));
    }
  }
  writeFileSync(proof + filename + ".wav", data);
}
audition("denials", clips);
audition("pressure", clips, true);

const fixtures = [];
for (const interruptedBy of [null, "pummel", "movement"]) {
  const notes = [];
  const actorId = interruptedBy === "movement" ? "player" : "target";
  const cast = { actorId, id: "demo", name: "Test", start: 0.1, duration: interruptedBy ? 2 : 0.5, interruptible: true };
  const sound = after((n) => notes.push(n));
  const draw = (time, events = []) => sound.update({ time, snapshot: null }, events);
  draw(0.1, [{ kind: "castStarted", cast, t: 0.1, contactTime: 0.1 }]);
  const events = [{ kind: "castEnded", cast, interruptedBy, t: 0.6, contactTime: 0.6 }];
  if (actorId === "target")
    events.unshift({ kind: "damage", outcome: "hit", source: "pummel", amount: 43, label: "Test", t: 0.6, contactTime: 0.7 });
  draw(0.6, events);
  draw(0.7);
  fixtures.push(notes);
}
const starts = fixtures.map((rows) => rows.map((n) => [n.kind, n.startTime]));
assert.deepEqual(starts, [
  [["casting", 0.1], ["pummel", 0.7]],
  [["casting", 0.1], ["pummel", 0.7], ["interrupt", 0.7]],
  [["casting", 0.1], ["cast_stopped", 0.6]],
]);
audition("interrupt", fixtures.map((notes) => dry(notes, 0, 1.4)));
function intervals(values) {
  values.sort((a, b) => a - b);
  const count = values.length;
  const seconds = (values[Math.floor(count / 2)] + values[Math.floor((count - 1) / 2)]) / 2;
  return { count, medianMs: Math.round(seconds * 1000) };
}
const cadence = { attempts: intervals(gaps), repeatedFailures: intervals(repeats) };
const result = { seed: report.seed, refusalWindow, cadence, burst, long, masked, interruptionFixtures: starts };
writeFileSync(proof + "pressure.json", JSON.stringify(result, null, 2));
console.table([burst, long, ...masked.map((v) => v.cooldown), ...masked.map((v) => v.rage)]
  .map(({ presses, failures, before, after, changeDb }) =>
    ({ presses, failures, old: before.starts, current: after.starts, ms: after.activeMs, changeDb })));
console.log({ cadence, cues: burst.after.cues });
assert(burst.after.starts <= 12 && burst.changeDb < -4);
assert(long.after.starts < long.before.starts / 3 && long.changeDb < -3);
