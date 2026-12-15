import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { evaluate, open, proof, run } from "./native.mjs";
import { measure } from "./measure.mjs";

const note = (kind, startTime, variant = 0, pan = 0, span) => ({
  kind, startTime, contactTime: startTime, gain: 1, variant, pan, span,
  event: { kind: "preview", id: kind, t: startTime },
});
const trials = [
  ["mh_hit", "oh_hit_crit", "oh_miss", "mh_hit_crit", "oh_hit", "mh_miss", "mh_hit_crit", "oh_miss", "oh_hit", "mh_hit"],
  ["bloodthirst_crit", "whirlwind", "execute", "execute_crit", "whirlwind_crit", "bloodthirst", "execute", "bloodthirst", "whirlwind", "execute_crit"],
  ["right", "cancel", "jump", "cleave_queue", "left", "buffered", "opening", "queue", "melee_lost", "facing_lost"],
];
function quiz(index) {
  return trials[index].flatMap((id, i) => {
    const t = 0.5 + i;
    if (id.startsWith("whirlwind")) return [
      note("spin", t - 1 / 15, i % 3), note("whirlwind_mh", t, i % 3),
      note(id.endsWith("_crit") ? "whirlwind_oh_crit" : "whirlwind_oh", t, (i + 1) % 3),
    ];
    if (id === "jump") return [note("jump", t), note("land", t + 0.55)];
    if (id === "left" || id === "right") {
      const pan = id === "left" ? -1 : 1;
      return [note("scuff", t, i % 3, pan * 0.51), note("scuff", t + 0.31, (i + 1) % 3, pan * 0.26)];
    }
    return [note(id, t, (i + 1) % 3, id === "facing_lost" ? -0.56 : 0)];
  });
}
const raw = await readFile("gauntlet/bar/combat/pull_3.jsonl", "utf8");
const cluster = raw.trim().split("\n").map(JSON.parse).filter((e) =>
  !e.onSelf && /^(SWING|SPELL)_(DAMAGE|MISSED)$/.test(e.event) && e.t >= 53.964 && e.t < 54.014)
  .map(({ t, spell }) => ({ t, spell }));
assert.equal(cluster.length, 5);
const keyed = cluster.map(({ t, spell }, i) => {
  const id = spell === "Whirlwind" ? (i ? "whirlwind_oh" : "whirlwind_mh") : "item_proc";
  return note(id, t - 53.464, i % 3);
});
const media = {
  A: quiz(0), B: quiz(1), C: quiz(2),
  dense: [...keyed, note("opening", 0.54), note("queue", 0.81), note("heroic_strike_crit", 1.135),
    note("kill", 1.135), note("fall", 1.135 + 16 / 30)],
  stress: "stress",
  mix: "mix",
};
async function render(input, volume) {
  const { wav, ...metadata } = await __trainer.renderAudio(input, volume);
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(wav);
  });
  return { data, ...metadata };
}
const extra = async (cut, dense) => {
  const mute = await __trainer.renderAudio("stress", 0);
  const maximum = await __trainer.renderAudio(dense, 100);
  const rush = await __trainer.renderAudio([cut], 100);
  const pcm = new Int16Array(await rush.wav.arrayBuffer(), 44);
  const before = pcm.slice(2 * 4800, 2 * 5800).some((x) => Math.abs(x) > 50);
  const after = pcm.slice(2 * 7300).every((x) => !x);
  return { mutedPeak: mute.peak, twentyCritPeak: maximum.peak, clipped: maximum.clipped, before, after };
};
export function listeningSteps(includeRun = false) {
  const tracks = includeRun ? { ...media, manual: null } : media;
  return [
    ...Object.entries(tracks).map(([key, input]) => evaluate(render, input, key === "stress" ? 100 : 75)),
    evaluate(extra, note("charge", 0, 0, 0, 0.15), Array.from({ length: 20 }, () => note("execute_crit", 0.15))),
  ];
}

function balance(wave, t, duration) {
  const power = [0, 0];
  for (let i = Math.round(t * 48000); i < Math.round((t + duration) * 48000); i++) {
    power[0] += wave.readInt16LE(44 + 4 * i) ** 2;
    power[1] += wave.readInt16LE(46 + 4 * i) ** 2;
  }
  return 10 * Math.log10(power[1] / power[0]);
}

export async function verifyListening(name, values, includeRun = false) {
  const keys = Object.keys(media);
  if (includeRun) keys.push("manual");
  const stereo = {};
  const ceiling = values.pop();
  const summary = {};
  const metrics = {};
  for (const [i, key] of keys.entries()) {
    const { data, events, seconds, peak, rms, clipped, sampleRate, volume } = values[i];
    const wave = Buffer.from(data, "base64");
    await writeFile(proof + "/" + key + ".wav", wave);
    if (key === "C") {
      stereo.right = balance(wave, 0.5, 0.55);
      stereo.left = balance(wave, 4.5, 0.55);
      stereo.turn = balance(wave, 9.5, 0.25);
    }
    const checks = measure(wave, events.filter((n) => n.kind !== "yard" && n.kind !== "banners"));
    summary[key] = { seconds, peak, rms, clipped, sampleRate, volume, starts: events.length, rails: checks.rails };
    if (key.length === 1) metrics[key] = checks.meters;
    assert(peak > 0.05 && peak <= 0.831 && !clipped && !checks.rails && sampleRate === 48000);
  }
  await writeFile(proof + "/answers.json", JSON.stringify(Object.fromEntries(["A", "B", "C"].map((key, i) =>
    [key, trials[i].map((id, j) => ({ t: 0.5 + j, id }))])), null, 2));
  await writeFile(proof + "/" + name + ".json", JSON.stringify({ summary, ceiling, metrics, cluster, stereo }, null, 2));
  console.table(summary);
  console.log(ceiling);
  assert(ceiling.before && ceiling.after);
  assert.equal(ceiling.mutedPeak, 0);
  assert(ceiling.twentyCritPeak > 0.80 && ceiling.twentyCritPeak < 0.831 && !ceiling.clipped);
  for (const hand of ["mh", "oh"]) {
    const peaks = (id) => metrics.A.filter((m) => m.kind === id).map((m) => m.peak);
    assert(Math.min(...peaks(hand + "_hit_crit")) - Math.max(...peaks(hand + "_hit")) > 6);
  }
  assert(stereo.right > 3 && stereo.left < -3 && stereo.turn < -3);
}

if (import.meta.main) {
  const name = process.argv[2] ?? "listening";
  await verifyListening(name, await run(name, [open(), ...listeningSteps()]));
}
