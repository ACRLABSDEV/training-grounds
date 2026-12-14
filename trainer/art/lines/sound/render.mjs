import { readFile, writeFile } from "node:fs/promises";
import { drive, open } from "./drive.mjs";

function space(input) {
  if (!Array.isArray(input)) throw Error("--separate needs an audio log .json file");
  let cursor = 0.1;
  return input.filter((n) => n.kind !== "yard" && n.kind !== "banners").map((n) => {
    if (!Number.isFinite(n.duration)) throw Error("Missing logged duration for " + n.kind);
    const startTime = cursor;
    cursor += Math.max(0.18, n.duration) + 0.1;
    return { ...n, sceneStart: n.startTime, sceneContact: n.contactTime,
      startTime, contactTime: startTime + n.contactTime - n.startTime };
  });
}

async function step({ score, volume = 75, separate }) {
  const raw = score.endsWith(".json") ? JSON.parse(await readFile(score, "utf8")) : score;
  const input = separate ? space(raw) : raw;
  const js = `(async () => {
  const {wav, ...mix} = await __trainer.renderAudio(${JSON.stringify(input)}, ${Number(volume)});
  const reader = new FileReader();
  const data = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(wav);
  });
  return {...mix, data, live:__trainer.audio().running};
})()`;
  return { do: "eval", js };
}

export async function render(jobs) {
  const results = await drive([open, ...await Promise.all(jobs.map(step))], "offline");
  if (results.length !== jobs.length) throw Error("Missing render");
  for (let i = 0; i < jobs.length; i++) {
    const { prefix } = jobs[i];
    const { data, events, ...result } = results[i];
    const pcm = Buffer.from(data, "base64");
    if (pcm.length !== 44 + 4 * Math.round(result.sampleRate * result.seconds)) throw Error("Incomplete WAV");
    if (result.live || result.clipped) throw Error("Unexpected playback or clipping");
    await writeFile(prefix + ".wav", pcm);
    await writeFile(prefix + ".json", JSON.stringify(events, null, 2) + "\n");
    console.log(prefix + ".wav", { ...result, sources: events.length });
  }
}

if (import.meta.main) {
  const [score = "mix", prefix = "/tmp/trainer-sound", volume] = process.argv.slice(2).filter((x) => !x.startsWith("--"));
  await render([{ score, prefix, volume, separate: process.argv.includes("--separate") }]);
}
