import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { library, proof, read, recorder } from "./source.mjs";

const before = await library("?trial04");
const current = await library();
const startDraw = 118;
const endDraw = startDraw + 1800;
const end = endDraw / 60;
const firstDraw = endDraw - 14;
const last = firstDraw / 60;

function inspect(lib, type) {
  const { starts, ctx, mixer } = recorder(lib);
  const calls = [];
  let draw;
  const score = lib.soundtrack((n) => {
    mixer.start(n);
    const { id, schedule, call } = starts.at(-1);
    assert.equal(schedule, call);
    assert.equal(id, n.kind);
    assert.equal(n.startTime, draw / 60);
    calls.push({ draw, id, marker: n.contactTime, scene: n.startTime, schedule, call, live: draw < endDraw });
  });
  const missed = type === "miss";
  const delayed = type === "late";
  const stale = type === "backdated";
  const marker = delayed ? (endDraw + 6) / 60 : last;
  const hit = {
    kind: "damage", source: "mh_white", hand: "main", label: "Test", amount: missed ? 0 : 128,
    t: delayed ? 29.99 : last - startDraw / 60, contactTime: marker,
    outcome: missed ? "miss" : delayed ? "hit" : "glance",
  };
  for (draw = firstDraw; draw <= endDraw + 60; draw++) {
    const time = draw / 60;
    const t = Math.min(30, (draw - startDraw) / 60);
    const finished = draw >= endDraw;
    const snapshot = {
      t, finished, elapsed: Math.min(time, end), started: true, duration: 30, rage: 40,
      heroicStrikeQueued: false, inExecute: false, swing: { main: { remaining: 1, total: 1 }, off: null },
    };
    const events = [];
    if (type !== "empty" && draw === (delayed ? endDraw : firstDraw)) events.push(hit);
    if (stale && draw === endDraw) events.push({ kind: "phase", phase: "end", t: hit.t, contactTime: last });
    const endingStart = type === "glance" || stale && finished ? last : finished ? delayed ? marker : end : undefined;
    ctx.currentTime = 84 + (draw - firstDraw) / 60;
    score.update({ time, snapshot, endingStart }, events);
    score.update({ time, snapshot, endingStart }, []);
  }
  return calls;
}

const tests = {};
const delta = (events) => events.find((n) => n.id === "kill").draw - endDraw;
for (const type of ["glance", "empty", "miss", "late", "backdated"]) {
  const old = inspect(before, type);
  const now = inspect(current, type);
  const kill = now.find((v) => v.id === "kill");
  const fall = now.find((v) => v.id === "fall");
  assert.equal(kill.scene, end);
  assert.equal(kill.marker, end);
  assert.equal(now.filter((v) => v.id === "kill").length, 1);
  assert.equal(now.filter((v) => v.id === "fall").length, 1);
  assert(Math.abs(fall.marker - end - 16 / 30) < 1e-9 && Math.abs(fall.scene - fall.marker) < 0.017);
  assert.deepEqual(old.filter((e) => e.id.startsWith("mh_")), now.filter((e) => e.id.startsWith("mh_")));
  assert.equal(now.filter((e) => e.id.startsWith("mh_")).length, type === "empty" ? 0 : 1);
  tests[type] = { old, now, oldDeltaFrames: delta(old), newDeltaFrames: delta(now) };
}
assert.equal(tests.glance.oldDeltaFrames, -14);
assert.equal(tests.late.oldDeltaFrames, 6);
assert.equal(tests.backdated.oldDeltaFrames, 0);
assert.equal(tests.backdated.old.find((e) => e.id === "kill").marker, last);

const archived = {};
for (const [name, duration] of [["manual", 30], ["auto120", 120]]) {
  const { log } = read("trial04-" + name + ".json");
  const row = (n) => ({ kind: n.kind, marker: n.contactTime, draw: n.startTime, schedule: n.contextTime,
    call: n.callTime, correlation: n.correlation });
  const pull = row(log.find((n) => n.kind === "pull"));
  const kill = row(log.find((n) => n.kind === "kill"));
  const strike = row(log.findLast((n) => n.event.kind === "damage"));
  const due = duration + pull.marker;
  archived[name] = { pull, duration, due, strike, kill, ahead: due - kill.draw };
}

const onset = [];
for (let i = 0; i < current.catalog.kill.variants; i++) {
  const [l, r] = current.synthesize("kill", i);
  const threshold = 0.01 * 10 ** (current.catalog.kill.peak / 20);
  const sample = l.findIndex((x, j) => Math.max(Math.abs(x), Math.abs(r[j])) > threshold);
  assert(sample >= 0 && sample < 16);
  onset.push({ variant: i, sample, ms: sample / 48 });
}
const result = { pull: startDraw / 60, end, endDraw, last, tests, onset, archived };
writeFileSync(proof + "terminal.json", JSON.stringify(result, null, 2));
console.table(Object.entries(tests).map(([type, { oldDeltaFrames, newDeltaFrames }]) =>
  ({ type, oldDeltaFrames, newDeltaFrames })));
console.log({ onset, early: archived.auto120.ahead });
