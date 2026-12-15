import { catalog, defaultVolume, rate, type Kind } from "./catalog";
import { duration, example, type Example } from "./examples";
import { graph, type Buffers } from "./graph";
import type { Note } from "./score";

function encode(buffer: AudioBuffer) {
  const wav = new ArrayBuffer(44 + buffer.length * 4);
  const header = new DataView(wav);
  const write = (start: number, text: string) => {
    for (let i = 0; i < text.length; i++) header.setUint8(start + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  header.setUint32(4, wav.byteLength - 8, true);
  write(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 2, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 4, true);
  header.setUint16(32, 4, true);
  header.setUint16(34, 16, true);
  write(36, "data");
  header.setUint32(40, wav.byteLength - 44, true);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  let peak = 0, clipped = 0, sum = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i], r = right[i];
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    sum += l * l + r * r;
    if (Math.abs(l) >= 1 || Math.abs(r) >= 1) clipped++;
    header.setInt16(44 + 4 * i, Math.round(32767 * Math.max(-1, Math.min(1, l))), true);
    header.setInt16(46 + 4 * i, Math.round(32767 * Math.max(-1, Math.min(1, r))), true);
  }
  return {
    wav: new Blob([wav], { type: "audio/wav" }),
    peak, clipped, rms: Math.sqrt(sum / (2 * buffer.length)), seconds: buffer.duration,
  };
}

export type RenderInput = Example | Kind | readonly Note[];

export async function offline(buffers: Buffers, input: RenderInput, volume = defaultVolume) {
  const notes = typeof input === "string" ? example(input) : [...input];
  if (!Number.isFinite(volume) || volume < 0 || volume > 100 || !notes.length) throw Error("Invalid volume or empty score");
  for (const n of notes) {
    if (!Object.hasOwn(catalog, n.kind) || !buffers[n.kind][n.variant] || !Number.isFinite(n.startTime)
      || n.startTime < 0 || !Number.isFinite(n.gain)
      || n.pan !== undefined && (!Number.isFinite(n.pan) || Math.abs(n.pan) > 1)
      || n.span !== undefined && (!Number.isFinite(n.span) || n.span <= 0)) throw Error("Invalid sound event");
  }
  const seconds = input === "mix" ? 10 : input === "yard" || input === "banners"
    ? buffers[input][0].duration : Math.max(1, duration(notes));
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
  const mixer = graph(ctx, buffers, volume);
  const events = notes.sort((a, b) => a.startTime - b.startTime).map((n) => mixer.start(n, n.startTime));
  mixer.stop(seconds - 0.04, 0.04);
  return { ...encode(await ctx.startRendering()), events, volume, sampleRate: rate };
}
