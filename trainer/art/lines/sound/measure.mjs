import { readFileSync } from "node:fs";

const rate = 48000;
const windowFrames = rate * 0.18;
const db = (amplitude) => 20 * Math.log10(amplitude / 32768);

function packedStereoSpectrum(pcm, start) {
  const n = 16384;
  const left = new Float64Array(n), right = new Float64Array(n);
  for (let i = 0, j = 0; i < windowFrames; i++) {
    left[j] = pcm[2 * (start + i)] ?? 0;
    right[j] = pcm[2 * (start + i) + 1] ?? 0;
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j |= bit;
  }
  for (let width = 2; width <= n; width *= 2) {
    for (let k = 0; k < width / 2; k++) {
      const angle = -2 * Math.PI * k / width;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let i = k; i < n; i += width) {
        const j = i + width / 2;
        const re = c * left[j] - s * right[j], im = s * left[j] + c * right[j];
        left[j] = left[i] - re;
        right[j] = right[i] - im;
        left[i] += re;
        right[i] += im;
      }
    }
  }
  let total = 0, low = 0, weighted = 0;
  for (let i = 0; i < n; i++) {
    const hz = Math.min(i, n - i) * rate / n;
    const power = left[i] ** 2 + right[i] ** 2;
    total += power;
    weighted += hz * power;
    if (hz < 250) low += power;
  }
  return total ? { centroid: weighted / total, bass: 100 * low / total } : { centroid: null, bass: null };
}

export function measure(wav, events) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 16) !== "WAVEfmt " ||
      wav.readUInt32LE(16) !== 16 || wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 2 ||
      wav.readUInt32LE(24) !== rate || wav.readUInt16LE(34) !== 16 ||
      wav.toString("ascii", 36, 40) !== "data" || wav.readUInt32LE(40) !== wav.length - 44 || wav.length % 4)
    throw Error("Expected a canonical 48 kHz stereo 16-bit PCM WAV");
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
  let max = 0, rails = 0, energy = 0;
  for (const sample of pcm) {
    max = Math.max(max, Math.abs(sample));
    energy += sample ** 2;
    if (sample === -32768 || sample === 32767) rails++;
  }
  const rows = [...events].sort((a, b) => a.startTime - b.startTime);
  let until = 0;
  const meters = rows.map(({ kind, variant, startTime, contactTime = startTime, duration, sceneStart, sceneContact }, i) => {
    const first = Math.round(startTime * rate);
    if (!Number.isFinite(first) || first < 0 || first >= pcm.length / 2 || !Number.isFinite(contactTime))
      throw Error(`Invalid time for ${kind} at ${startTime}s`);
    const end = first + Math.max(windowFrames, Math.round((duration ?? 0) * rate));
    const next = Math.round((rows[i + 1]?.startTime ?? Infinity) * rate);
    const mixed = first < until || end > next;
    const from = mixed ? first : Math.max(until, first - rate * 0.05);
    const to = Math.min(pcm.length / 2, mixed ? first + windowFrames : end);
    until = kind === "yard" || kind === "banners" ? Infinity : Math.max(until, end);
    let peak = 0;
    for (let j = 2 * from; j < 2 * to; j++) peak = Math.max(peak, Math.abs(pcm[j]));
    const threshold = Math.max(2, peak * 0.01);
    let onset = first;
    if (!mixed) {
      onset = from;
      while (onset < to && Math.max(Math.abs(pcm[2 * onset]), Math.abs(pcm[2 * onset + 1])) < threshold)
        onset++;
    }
    const offsetMs = mixed || onset === to ? null : (onset / rate - contactTime) * 1000;
    if (offsetMs === null) onset = first;
    let sum = 0, tail = 0;
    for (let j = 0; j < windowFrames; j++) {
      const p = 2 * (onset + j);
      const power = (pcm[p] ?? 0) ** 2 + (pcm[p + 1] ?? 0) ** 2;
      sum += power;
      if (j >= rate * 0.06) tail += power;
    }
    return {
      kind, variant, contactTime, startTime, sceneStart, sceneContact, mixed, offsetMs,
      peak: db(peak), rms: db(Math.sqrt(sum / (2 * windowFrames))),
      tail: sum ? 100 * tail / sum : null, ...packedStereoSpectrum(pcm, onset),
    };
  });
  return { peak: db(max), rms: db(Math.sqrt(energy / pcm.length)), rails, meters };
}

if (import.meta.main) {
  const prefix = process.argv[2];
  if (!prefix) throw Error("Usage: node art/lines/sound/measure.mjs <prefix> (reads .wav and .json)");
  const result = measure(readFileSync(prefix + ".wav"), JSON.parse(readFileSync(prefix + ".json")));
  const fmt = (n, places = 1) => Number.isFinite(n) ? n.toFixed(places) : "—";
  console.log(`Mix peak ${fmt(result.peak)} dBFS, RMS ${fmt(result.rms)} dBFS, ${result.rails} samples at the PCM rails.\n`);
  console.log("| Voice | Contact s | Start s | Onset Δ ms | Peak dBFS | RMS dBFS | Centroid Hz | <250 Hz % | After 60 ms % |");
  console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const m of result.meters) {
    const onset = m.mixed ? "mix" : m.offsetMs === null ? "silent" : fmt(m.offsetMs, 2);
    console.log(`| ${m.kind} #${m.variant} | ${fmt(m.sceneContact ?? m.contactTime, 4)} | ${fmt(m.sceneStart ?? m.startTime, 4)} | ${onset} | ${fmt(m.peak)} | ${fmt(m.rms)} | ${fmt(m.centroid, 0)} | ${fmt(m.bass)} | ${fmt(m.tail)} |`);
  }
  if (result.meters.some((m) => m.sceneStart !== undefined))
    console.log("\nSeparated replay. Contact and start are original scene times. WAV positions use startTime in the sidecar. Voice levels exclude simultaneous sounds and their ducking.");
  console.log("\nSolo onset Δ uses the first sample reaching 1% of voice peak (minimum 2 PCM units), relative to contact. The search starts up to 50 ms early. Stereo RMS, power spectrum and energy shares cover 180 ms from onset. Rows marked mix measure the composite over 180 ms from scheduled start, including peak. Their individual onsets cannot be separated.");
}
