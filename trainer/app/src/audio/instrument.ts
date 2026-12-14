import { rate, type Stereo } from "./catalog";

const tau = 2 * Math.PI;
export const frames = (seconds: number) => Math.round(rate * seconds);
export const level = (db: number) => 10 ** (db / 20);

export function random(seed: number) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function band() {
  let a = 0, b = 0, c = 0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return {
    tune(hz: number, q: number) {
      const w = tau * hz / rate;
      const alpha = Math.sin(w) / (2 * q);
      a = 2 * Math.cos(w) / (1 + alpha);
      b = (1 - alpha) / (1 + alpha);
      c = Math.sqrt(alpha) / (1 + alpha);
    },
    sample(x: number) {
      const y = c * (x - x2) + a * y1 - b * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      return y;
    },
  };
}

export class Instrument {
  readonly channels: Stereo;
  readonly rng: () => number;
  readonly length: number;
  readonly pitch: number;

  constructor(seconds: number, seed: number) {
    this.length = frames(seconds);
    this.channels = [new Float32Array(this.length), new Float32Array(this.length)];
    this.rng = random(seed);
    this.pitch = this.between(0.953, 1.047);
  }

  between(low: number, high: number) {
    return low + this.rng() * (high - low);
  }

  mode(at: number, hz: number, amp: number, decay: number, pan = 0, to = hz, attack = 0.00045) {
    const [left, right] = this.channels;
    const first = frames(at);
    const end = Math.min(this.length, first + frames(6.5 * decay + attack));
    const up = frames(attack);
    const fall = Math.exp(-1 / (rate * decay));
    const glide = Math.exp(-1.8 / (rate * decay));
    const delta = tau * to / rate;
    let bend = tau * (hz - to) / rate;
    let phase = 0;
    for (let i = first; i < end; i++) {
      const rise = i - first < up ? (i - first) / up : 1;
      const y = amp * rise * Math.sin(phase);
      left[i] += y * (1 - pan);
      right[i] += y * (1 + pan);
      phase += delta + bend;
      bend *= glide;
      if (rise === 1) amp *= fall;
    }
  }

  brush(at: number, hz: number, amp: number, decay: number, pan = 0, to = hz,
    attack = 0.0003, q = 0.86, across = pan) {
    const [left, right] = this.channels;
    const first = frames(at);
    const end = Math.min(this.length, first + frames(6 * decay + attack));
    const up = frames(attack);
    const fall = Math.exp(-1 / (rate * decay));
    const period = Math.max(1, frames(attack + decay * 1.6));
    const color = band();
    for (let i = first; i < end; i++) {
      const age = i - first;
      const mix = Math.min(1, age / period);
      if ((age & 31) === 0) color.tune(hz + (to - hz) * mix, q);
      const y = color.sample(this.rng() * 2 - 1) * amp * (age < up ? age / up : 1);
      const position = pan + (across - pan) * mix;
      left[i] += y * (1 - position);
      right[i] += y * (1 + position);
      if (age >= up) amp *= fall;
    }
  }

  chime(at: number, hz: number, amp: number, decay: number, pan: number) {
    const f = hz * this.pitch;
    this.mode(at, f, amp, decay, pan);
    this.mode(at, f * 1.461, amp * 0.48, decay * 0.77, pan);
    this.mode(at, f * 2.816, amp * 0.24, decay * 0.39, pan);
    this.brush(at, f * 1.74, amp * 0.88, 0.005, pan);
  }

  space(amount: number) {
    const [l, r] = this.channels;
    const near = frames(0.0112), eave = frames(0.0249), rock = frames(0.057);
    let lowL = 0, lowR = 0;
    for (let i = near; i < this.length; i++) {
      const a = r[i - near] + (i >= eave ? l[i - eave] * 0.63 : 0) + (i >= rock ? r[i - rock] * 0.46 : 0);
      const b = i < near + 97 ? 0 : l[i - near - 97] + (i >= eave ? r[i - eave + 158] * 0.62 : 0)
        + (i >= rock ? l[i - rock + 302] * 0.43 : 0);
      lowL += 0.31 * (a - lowL);
      lowR += 0.31 * (b - lowR);
      l[i] += lowL * amount;
      r[i] += lowR * amount;
    }
  }

  finish(db: number, loop = false) {
    let peak = 0;
    for (const channel of this.channels) {
      let low = 0;
      for (let i = 0; i < channel.length; i++) {
        low += 0.0041 * (channel[i] - low);
        const fade = Math.min(1, (channel.length - 1 - i) / 576);
        channel[i] = (channel[i] - low) * (loop ? 1 : fade);
      }
      if (loop) {
        const overlap = frames(0.48);
        for (let i = 0; i < overlap; i++) {
          const angle = (Math.PI * i) / (2 * overlap);
          channel[i] = channel[i] * Math.sin(angle) + channel[channel.length - overlap + i] * Math.cos(angle);
        }
      }
    }
    const end = this.length - (loop ? frames(0.48) : 0);
    for (const channel of this.channels)
      for (let i = 0; i < end; i++) peak = Math.max(peak, Math.abs(channel[i]));
    if (!(peak > 0 && Number.isFinite(peak))) throw new Error("Invalid voice");
    const gain = level(db) / peak;
    for (const channel of this.channels) for (let i = 0; i < end; i++) channel[i] *= gain;
    return this.channels.map((channel) => channel.subarray(0, end)) as Stereo;
  }
}
