import { catalog, isBed, kinds, rate, type Bank, type Stereo } from "./catalog";
import { level } from "./instrument";
import type { Note, Started } from "./score";

export type Buffers = Bank<AudioBuffer>;

export function toBuffers(samples: Bank<Stereo>) {
  const buffers = {} as Buffers;
  for (const kind of kinds) {
    buffers[kind] = samples[kind].map(([left, right]) => {
      const buffer = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: rate });
      buffer.getChannelData(0).set(left);
      buffer.getChannelData(1).set(right);
      return buffer;
    });
  }
  return buffers;
}

const ceiling = 0.83;
const pad = 0.25;
const knee = 0.55;
export const safetyCurve = Float32Array.from({ length: 32769 }, (_, i) => {
  const x = (i / 16384 - 1) / pad;
  const excess = Math.abs(x) - knee;
  return excess <= 0 ? x : Math.sign(x) * (knee + (ceiling - knee) * Math.tanh(excess / (ceiling - knee)));
});

function duck(bus: GainNode, at: number, floor: number, hold: number, release: number) {
  const gain = bus.gain;
  gain.cancelScheduledValues(at);
  gain.setTargetAtTime(floor, at, 0.004);
  gain.setTargetAtTime(1, at + hold, release);
}

export function graph(ctx: BaseAudioContext, buffers: Buffers, volume: number, output: AudioNode = ctx.destination) {
  const tail = ctx.createGain();
  tail.connect(output);
  const master = ctx.createGain();
  master.gain.value = volume / 100;
  master.connect(tail);
  const protect = ctx.createWaveShaper();
  protect.curve = safetyCurve;
  protect.connect(master);
  const dry = ctx.createGain();
  dry.gain.value = pad;
  dry.connect(protect);
  const detail = ctx.createGain();
  detail.connect(dry);
  const bed = ctx.createGain();
  bed.connect(dry);
  bed.gain.value = 0;
  const playing = new Set<AudioBufferSourceNode>();
  let lastHeavy = -1;
  let bedStarted = false;

  function start(note: Note, at = ctx.currentTime): Started {
    const { kind, variant, gain } = note;
    const sound = ctx.createBufferSource();
    const buffer = buffers[kind][variant];
    const duration = Math.min(buffer.duration, note.span ?? Infinity);
    sound.buffer = buffer;
    sound.loop = isBed(kind);
    const peak = catalog[kind].peak;
    const heavy = peak >= -17 && !sound.loop;
    const alert = /^(deny_|facing_lost|melee_lost|engaged|opening|queue|cleave_queue|cancel|buffered|marker|cast|interrupt|area)/.test(kind);
    const bus = sound.loop ? bed : heavy || peak > -20 || alert ? dry : detail;
    let destination: AudioNode = bus;
    if (note.pan) {
      const stereo = ctx.createStereoPanner();
      stereo.pan.value = note.pan;
      stereo.connect(bus);
      destination = stereo;
    }
    if (gain === 1 && duration === buffer.duration) sound.connect(destination);
    else {
      const trim = ctx.createGain();
      trim.gain.value = gain;
      if (duration < buffer.duration) {
        trim.gain.setValueAtTime(gain, at + duration - Math.min(0.038, duration / 3));
        trim.gain.linearRampToValueAtTime(0, at + duration);
      }
      trim.connect(destination);
      sound.connect(trim);
    }
    if (sound.loop && !bedStarted) {
      bed.gain.setTargetAtTime(1, at, 0.093);
      bedStarted = true;
    }
    if (heavy && gain > 0.5) {
      const strong = peak >= -13 || kind === "execute" || kind === "explosive";
      if (strong) lastHeavy = at;
      if (strong || at - lastHeavy > 0.15) {
        duck(bed, at, level(strong ? -13 : -7), strong ? 0.19 : 0.105, 0.128);
        duck(detail, at, level(strong ? -5 : -2.5), 0.05, 0.08);
      }
    }
    playing.add(sound);
    sound.onended = () => {
      playing.delete(sound);
      sound.disconnect();
    };
    if (duration < buffer.duration) sound.start(at, 0, duration);
    else sound.start(at);
    return { ...note, contextTime: at, duration };
  }

  function adjust(volume: number) {
    const at = ctx.currentTime;
    master.gain.cancelScheduledValues(at);
    master.gain.setTargetAtTime(volume / 100, at, 0.006);
  }

  function stop(at = ctx.currentTime, fade = 0.025) {
    tail.gain.cancelScheduledValues(at);
    tail.gain.setValueAtTime(1, at);
    tail.gain.linearRampToValueAtTime(0, at + fade);
    for (const source of playing) source.stop(at + fade);
  }

  function discard(keepBed = false) {
    for (const source of playing) {
      if (keepBed && source.loop) continue;
      source.disconnect();
      source.stop();
      playing.delete(source);
    }
    if (!keepBed) tail.disconnect();
  }

  return { start, adjust, stop, discard, get voices() { return playing.size; } };
}

export type Mixer = ReturnType<typeof graph>;
