import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { archive, hash, library, proof, read, recorder } from "./source.mjs";

const destination = proof + "hearing/";
mkdirSync(destination, { recursive: true });
const trial = await library("?trial04");
const latest = await library();
const manual = read("trial04-manual.json").log.map(({ kind, startTime, gain, variant, pan, span }) => ({
  kind, startTime, gain, variant, pan, span, contactTime: startTime, event: { kind: "preview", id: kind, t: startTime },
}));
const mix = latest.example("mix");
assert.deepEqual(mix, trial.example("mix"));
const waves = Object.fromEntries(["manual", "mix"].map((id) => [id, readFileSync(proof + id + ".wav")]));
const rate = 48000;
const traces = {};
const voiceHashes = {};
for (const [name, notes] of Object.entries({ manual, mix })) {
  const audio = waves[name];
  assert.equal(audio.readUInt32LE(24), rate);
  assert.equal(audio.readUInt16LE(22), 2);
  assert.equal(audio.readUInt16LE(34), 16);
  assert.equal(audio.length, 44 + audio.readUInt32LE(40));
  const duration = (audio.length - 44) / 4 / rate;
  const routed = (lib) => {
    const { trace, mixer } = recorder(lib);
    for (const n of notes) mixer.start(n, n.startTime);
    mixer.stop(duration - 0.04, 0.04);
    return hash(JSON.stringify(trace));
  };
  const played = routed(latest);
  assert.equal(played, routed(trial));
  traces[name] = { duration, starts: notes.length, route: played, sha256: hash(audio) };
  for (const { kind, variant } of notes) {
    const key = kind + "-" + variant;
    if (voiceHashes[key]) continue;
    const digest = (lib) => lib.synthesize(kind, variant).map((data) =>
      hash(Buffer.from(data.buffer, data.byteOffset, data.byteLength)));
    voiceHashes[key] = digest(latest);
    assert.deepEqual(voiceHashes[key], digest(trial), key);
  }
}
const offlineFile = "app/src/audio/offline.ts";
assert.equal(hash(archive(offlineFile)), hash(readFileSync(offlineFile)));

const prompts = {
  attack: ["Which ability landed?", ["Bloodthirst", "Whirlwind", "Execute"]],
  movement: ["Which movement did you hear?", ["Jump and land", "Strafe left then right", "Strafe right then left"]],
  range: ["What did the cue tell you?", ["Out of melee", "Back in melee", "Turn left", "Turn right"]],
  phase: ["Which moment did you hear?", ["Execute range opened", "The fight ended"]],
  swing: ["Identify the first swing", ["Main hit", "Off hit", "Main crit", "Off crit", "Main miss", "Off miss"]],
};
const fights = [
  ["attack", "bloodthirst", 7.75, 0, 0.94],
  ["attack", "whirlwind_mh_crit", 6.25, 1, 0.94],
  ["attack", "execute_crit", 29.433, 2, 0.94],
  ["movement", "jump", 1.433, 0, 1.2, 0.10],
  ["movement", "scuff", 0.383, 1, 1.2, 0.18],
  ["range", "melee_lost", 9.6, 0, 0.56],
  ["range", "engaged", 10.283, 1, 0.56],
  ["range", "facing_lost", 10.833, 2, 0.56],
  ["phase", "execute_phase", 27.25, 0, 1.85],
  ["phase", "kill", 33.25, 1, 1.85],
];
const swings = [
  ["mh_hit", 1.22, 0, "mix"], ["oh_hit", 23.883, 1],
  ["mh_hit_crit", 3.65, 2], ["oh_hit_crit", 6.733, 3],
  ["mh_miss", 5.783, 4], ["oh_miss", 11.2, 5],
  ["mh_hit_crit", 13.05, 2], ["oh_hit", 4.683, 1],
  ["oh_hit_crit", 26.55, 3], ["mh_miss", 33.217, 4],
].map(([kind, t, index, source]) => ["swing", kind, t, index, 0.62, 0.16, source]);
const sheet = [...fights, ...swings, ["ref", "oh_hit", 5.12, 1, 0.62, 0.16, "mix"]];
const entries = sheet.map(([group, kind, at, answer, seconds, lead = 0.2, source = "manual"], i) => {
  const row = (source === "mix" ? mix : manual).find((n) => n.kind === kind && Math.abs(n.startTime - at) < 0.001);
  assert(row, kind + " " + at);
  const first = Math.round(rate * (row.startTime - lead));
  const count = Math.round(rate * seconds);
  assert(first >= 0 && first + count <= (waves[source].length - 44) / 4);
  const code = i < 10 ? "F" + i : i < 20 ? "S" + (i - 10) : "level";
  return { code, group, kind, answer, first, count, source, marker: row.startTime };
});

function cut(bytes, { first, count, multiplier = 1 }) {
  const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint8Array(44 + count * 4);
  out.set(bytes.subarray(0, 44));
  const destination = new DataView(out.buffer);
  destination.setUint32(4, out.length - 8, true);
  destination.setUint32(40, out.length - 44, true);
  for (let i = 0; i < count; i++) {
    const gain = multiplier * Math.min(1, i / 384, (count - i - 1) / 384);
    for (const offset of [44, 46]) {
      const sample = Math.round(gain * source.getInt16(offset + 4 * (first + i), true));
      if (Math.abs(sample) >= 32767) throw Error("Unexpected overload");
      destination.setInt16(offset + 4 * i, sample, true);
    }
  }
  return out;
}

function section(b0, b1, b2, a1, a2) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}
function loudness(wav) {
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
  const power = new Float64Array(pcm.length / 2);
  const log = (x) => -0.691 + 10 * Math.log10(x);
  let peak = 0;
  for (let side = 0; side < 2; side++) {
    const shelf = section(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585);
    const rolloff = section(1, -2, 1, -1.99004745483398, 0.99007225036621);
    for (let j = 0; j < power.length; j++) {
      const x = pcm[2 * j + side] / 32768;
      peak = Math.max(peak, Math.abs(x));
      power[j] += rolloff(shelf(x)) ** 2;
    }
  }
  const blocks = [];
  for (let i = 0; i + 19200 <= power.length; i += 4800) {
    let sum = 0;
    for (let j = i; j < i + 19200; j++) sum += power[j];
    const p = sum / 19200;
    if (log(p) > -70) blocks.push(p);
  }
  const mean = (data) => data.reduce((sum, x) => sum + x, 0) / data.length;
  const gate = mean(blocks) * 0.1;
  return { lufs: log(mean(blocks.filter((x) => x > gate))), peakDb: 20 * Math.log10(peak) };
}
for (const entry of entries) entry.before = loudness(cut(waves[entry.source], entry));
const target = Math.min(-31, Math.floor(Math.min(...entries.map((e) => e.before.lufs - e.before.peakDb - 6))));
const samples = {};
for (const entry of entries) {
  entry.multiplier = 10 ** ((target - entry.before.lufs) / 20);
  const bytes = Buffer.from(cut(waves[entry.source], entry));
  entry.after = loudness(bytes);
  assert(Math.abs(entry.after.lufs - target) < 0.025, entry.code);
  assert(entry.after.peakDb < -5.9);
  entry.sha256 = hash(bytes);
  samples[entry.code] = bytes;
  writeFileSync(destination + entry.code + ".wav", bytes);
}

async function audit(manual, clips, expected, cut) {
  const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0")).join("");
  const checks = {};
  for (const name of ["manual", "mix"]) {
    const { wav, clipped, peak } = await window.__trainer.renderAudio(name === "manual" ? manual : name, 75);
    const bytes = new Uint8Array(await wav.arrayBuffer());
    const digest = await sha(bytes);
    const sections = [];
    for (const row of clips.filter((clip) => clip.source === name)) {
      const actual = await sha(cut(bytes, row));
      sections.push({ code: row.code, same: actual === row.sha256, actual });
    }
    checks[name] = { digest, original: expected[name].sha256, same: digest === expected[name].sha256,
      clipped, peak, sections };
  }
  return checks;
}
const clips = entries.map(({ code, source, first, count, multiplier, sha256 }) =>
  ({ code, source, first, count, multiplier, sha256 }));
const code = "(" + audit.toString() + ")(" + [manual, clips, traces].map((v) => JSON.stringify(v)).join(",")
  + "," + cut.toString() + ")";
const standalone = new Function("window", "return " + code);
const rendered = {
  __trainer: { renderAudio: async (input, master) => {
    assert.equal(master, 75);
    if (input !== "mix") assert.deepEqual(input, JSON.parse(JSON.stringify(manual)));
    return { wav: new Blob([waves[input === "mix" ? "mix" : "manual"]]) };
  } },
};
const validation = await standalone(rendered);
for (const report of Object.values(validation)) assert(report.same && report.sections.every((e) => e.same));
writeFileSync(destination + "audit.js", code);
writeFileSync(destination + "audit.steps.json", JSON.stringify([
  { do: "open", exact: true, query: "?duration=30", quiet: true }, { do: "eval", js: code },
]));
writeFileSync(destination + "source.json", JSON.stringify({ manual, traces, voiceHashes, target, entries }, null, 2));
console.table(entries.map(({ code, before, after }) => ({ code, original: before.lufs.toFixed(2),
  matched: after.lufs.toFixed(3), peak: after.peakDb.toFixed(2) })));
console.log({ target, uniqueInstruments: Object.keys(voiceHashes).length, traces });
const shell = new URL("./hearing.template.html", import.meta.url);
const presentation = entries.map(({ code, group, answer }) =>
  ({ group, answer, wav: "data:audio/wav;base64," + samples[code].toString("base64") }));
const html = readFileSync(shell, "utf8").replace("__SOUNDS__", () => JSON.stringify(presentation))
  .replace("__QUESTIONS__", () => JSON.stringify(prompts))
  .replace("__AUDIT__", () => readFileSync(destination + "audit.steps.json").toString("base64"));
writeFileSync(proof + "Listen.html", html);
const reels = [
  { id: "fight", stride: 2.2, sequence: ["F3","F0","F6","F2","F4","F9","F7","F1","F5","F8"] },
  { id: "swings", stride: 1.1, sequence: ["S5","S8","S6","S1","S0","S3","S4","S7","S2","S9"] },
];
const key = {};
for (const { id, stride, sequence } of reels) {
  const data = Buffer.alloc(44 + 4 * Math.round(rate * (sequence.length * stride + 0.2)));
  samples.level.copy(data, 0, 0, 44);
  data.writeUInt32LE(data.length - 8, 4);
  data.writeUInt32LE(data.length - 44, 40);
  key[id] = sequence.map((code, i) => {
    const entry = entries.find((e) => e.code === code);
    const time = Math.round((0.2 + i * stride) * 1000) / 1000;
    samples[code].copy(data, 44 + 4 * Math.round(rate * time), 44);
    return { time, code, answer: prompts[entry.group][1][entry.answer] };
  });
  writeFileSync(destination + id + ".wav", data);
}
writeFileSync(destination + "answers.json", JSON.stringify(key, null, 2));
