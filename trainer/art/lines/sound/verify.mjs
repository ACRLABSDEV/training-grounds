import assert from "node:assert/strict";
import { drive, open } from "./drive.mjs";

async function mixer() {
  const render = (events, volume = 100) => __trainer.renderAudio(events, volume);
  const note = (kind, t) => ({ event: { kind: "preview", id: kind, t }, kind,
    variant: 0, startTime: t, contactTime: t, gain: 1 });
  const stress = await render("stress");
  const overload = await render(Array.from({ length: 20 }, () => note("execute_crit", 0.1)));
  const zero = await render("mix", 0);
  const pcm = async (events) => new Int16Array(await (await render(events)).wav.arrayBuffer(), 44);
  const pair = await pcm([note("mh_hit", 0.25), note("mh_hit", 4.25)]);
  let different = 0;
  for (let i = 24000; i < 52000; i++) if (pair[i] !== pair[i + 384000]) different++;
  const yard = note("yard", 0), crit = note("mh_hit_crit", 0.6);
  const wind = await pcm([yard]), alone = await pcm([crit]), combined = await pcm([yard, crit]);
  function change(from, until) {
    let a = 0, b = 0;
    for (let i = Math.round(from * 96000); i < Math.round(until * 96000); i++) {
      a += (combined[i] - alone[i]) ** 2;
      b += wind[i] ** 2;
    }
    return 10 * Math.log10(a / b);
  }
  const duck = change(0.64, 0.72);
  const clean = change(0.35, 0.5);
  const { state, running } = __trainer.audio();
  return { state, running, peak: stress.peak, clipped: stress.clipped, sources: stress.events.length,
    overload: overload.peak, zero: zero.peak, different, duck, clean };
}

function contacts() {
  const hud = () => [...document.querySelectorAll("#scene .damage")].map((n) => n.getAttribute("aria-label"));
  const api = window.__trainer;
  api.freeze(true);
  const records = [];
  let id = 0;
  for (const name of ["mh_white", "oh_white", "whirlwind", "bloodthirst", "execute", "overpower",
    "heroic_strike", "hamstring", "windfury", "explosive", "rend"]) {
    const before = api.audio();
    const t = ++id;
    const hits = name === "whirlwind" ? ["whirlwind_mh", "whirlwind_oh"] : [name];
    if (["whirlwind", "bloodthirst", "execute", "overpower", "heroic_strike", "hamstring"].includes(name))
      api.fire({ kind: "cast", command: name, t, queued: false });
    for (const source of hits) api.fire({
      kind: "damage", source, label: source, t, amount: 410 + t, outcome: name === "rend" ? "tick" : "crit",
      hand: source === "oh_white" || source.endsWith("_oh") ? "off" : "main",
    });
    const visible = {};
    for (let frame = 0; frame <= 28; frame++) {
      if (frame) api.fastForward(1 / 60);
      for (const text of hud()) {
        const [source] = text.split(" ");
        if (hits.includes(source)) visible[source] ??= api.audio().sceneTime;
      }
    }
    const notes = api.audio().log.slice(before.log.length).filter((n) => !n.kind.startsWith("trail_") && n.kind !== "spin");
    records.push({ name, hits, visible, notes: notes.map((n) => ({
      kind: n.kind, source: n.event.source, start: n.startTime, target: n.contactTime,
      ms: 1000 * (n.startTime - before.sceneTime),
    })) });
  }
  return { running: api.audio().running, dropped: api.audio().dropped, records };
}

const evaluate = (fn) => ({ do: "eval", js: "(" + fn.toString() + ")()" });
const [mix, test, audition] = await drive([open, evaluate(mixer),
  { do: "realkey", k: "Shift", quiet: true }, { do: "wait", ms: 150 }, evaluate(contacts),
  { ...open, query: "?sound" }, evaluate(() => ({
    open: document.querySelector('[aria-label="Sound settings"]')?.getAttribute("aria-expanded"),
    ready: __trainer.audio().ready, idle: __trainer.audio().state,
    play: document.querySelector('.trainer-sound [aria-label="Choose a sound"]')?.textContent,
  })), { do: "shot", path: "listen.png" }], "verify");
console.log(mix);
console.log(audition);
assert(audition.open === "true" && audition.ready && audition.idle === "idle" && audition.play.includes("mace"));
assert.equal(mix.state, "idle");
assert(!mix.running && test.running && !test.dropped);
assert(mix.peak > 0.25 && mix.peak <= 0.831 && !mix.clipped && mix.sources >= 13);
assert(mix.overload > 0.78 && mix.overload <= 0.831);
assert.equal(mix.different, 0);
assert.equal(mix.zero, 0);
assert(mix.duck < -10 && Math.abs(mix.clean) < 0.02);
for (const { name, hits, visible, notes } of test.records) {
  console.log(name, notes.map((n) => [n.kind, n.ms.toFixed(2), ((n.start - visible[n.source]) * 1000).toFixed(2)]));
  assert.equal(notes.length, hits.length, name);
  for (const n of notes) {
    assert(Math.abs(visible[n.source] - n.start) <= 0.017 && Math.abs(n.target - n.start) <= 0.017);
    if (name === "bloodthirst" || name === "whirlwind") assert(n.ms >= 100);
  }
}
