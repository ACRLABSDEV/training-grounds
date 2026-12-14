import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measure } from "./measure.mjs";

const prefix = process.argv[2] ?? "/tmp/sound-variants";
const file = readFileSync(prefix + ".wav");
const events = JSON.parse(readFileSync(prefix + ".json"));
const { meters, rails } = measure(file, events);
const db = (power) => 10 * Math.log10(power);
const omega = 2 * Math.PI * 220 / 48000;
const c = Math.cos(omega), a = Math.sin(omega) / Math.sqrt(2);
const rows = meters.map((m) => {
  let total = 0, mono = 0, filtered = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const first = 44 + 4 * Math.round(m.startTime * 48000);
  for (let i = first; i < first + 4 * 8640; i += 4) {
    const l = file.readInt16LE(i), r = file.readInt16LE(i + 2);
    const x = (l + r) / 2;
    const y = ((1 + c) * (x - 2 * x1 + x2) / 2 + 2 * c * y1 - (1 - a) * y2) / (1 + a);
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    total += (l * l + r * r) / 2;
    mono += x * x;
    filtered += y * y;
  }
  return { ...m, loss: db(total / mono), small: db(filtered / 8640 / (32768 ** 2)) };
});

const column = (kind, field) => rows.filter((r) => r.kind === kind).map((r) => r[field]);
const min = (kind, key) => Math.min(...column(kind, key));
const max = (kind, key) => Math.max(...column(kind, key));
const range = (kind, field) => min(kind, field).toFixed(1) + " – " + max(kind, field).toFixed(1);
assert.equal(rails, 0);
assert(rows.length >= 200 && rows.every((m) => !m.mixed && m.offsetMs !== null && Math.abs(m.offsetMs) < 17));
console.log(rows.length, "takes, latest onset in ms", Math.max(...rows.map((m) => m.offsetMs)));
console.log("| Cue | Takes | Centroid Hz | After 60 ms % | Mono loss dB | 220 Hz high-pass mono RMS dBFS |");
console.log("|---|---:|---:|---:|---:|---:|");
for (const kind of [...new Set(rows.map((r) => r.kind))].filter((k) => /^(mh_|oh_)/.test(k))) {
  const n = column(kind, "variant");
  assert.equal(new Set(n).size, n.length);
  console.log("| " + [kind, n.length, ...["centroid", "tail", "loss", "small"].map((f) => range(kind, f))].join(" | ") + " |");
}
for (const hand of ["mh", "oh"]) {
  const hit = hand + "_hit";
  const crit = hit + "_crit";
  const lift = (f) => min(crit, f) + 20 * Math.log10(0.91) - max(hit, f);
  console.log(hand, "weakest critical over strongest plain dB", { peak: lift("peak"), small: lift("small") });
  assert(lift("peak") >= 6 && lift("small") >= 6);
  assert(max(hand + "_miss", "tail") < min(hand + "_dodge", "tail"));
  assert(max(hand + "_glance", "tail") < min(hit, "tail") && max(hit, "tail") < min(crit, "tail"));
}
assert(max("mh_hit", "centroid") < min("oh_hit", "centroid"));
assert(max("mh_hit_crit", "centroid") < min("oh_hit_crit", "centroid"));
