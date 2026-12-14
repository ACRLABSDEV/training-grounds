import { readFile, writeFile } from "node:fs/promises";
import { render } from "./render.mjs";

const score = process.argv[2] ?? "art/out/sound-fight.json";
const outputs = [
  ["mix", "mix", 75, "Ten-second audition"],
  ["fight", score, 75, "Recorded practice, including preparation and collapse"],
  ["isolated", "isolated", 75, "One take of every non-looping cue"],
  ["quiz", "recognition", 75, "Twenty listening trials"],
  ["stress", "stress", 100, "Simultaneous contacts and buff gains"],
];
await render([
  ...outputs.map(([file, score, volume]) => ({ score, prefix: "art/out/sound-" + file, volume })),
  { score, separate: true, prefix: "/tmp/sound-separated" },
  { score: "variants", prefix: "/tmp/sound-variants" },
]);

const assets = {};
for (const [file, , volume, purpose] of outputs) {
  const base = "sound-" + file;
  const key = "sound" + file[0].toUpperCase() + file.slice(1);
  const sidecar = base + ".json";
  const events = JSON.parse(await readFile("art/out/" + sidecar, "utf8"));
  assets[key] = { path: base + ".wav", purpose, volume, sampleRate: 48000, channels: 2, bits: 16, sidecar };
  assets[key + "Events"] = { path: sidecar, clock: "scene seconds", starts: events.length };
}
assets.soundComparison = { path: "sound-proof.jpg", purpose: "Contact timing evidence for the round 4 report" };
await writeFile("art/out/manifest.d/sound.json", JSON.stringify({ assets }, null, 2) + "\n");
