import { rate } from "./catalog";
import { band, frames, type Instrument } from "./instrument";

export function wind(s: Instrument, leaves: boolean) {
  for (const side of [-1, 1]) {
    const [left, right] = s.channels;
    const body = band(), edge = band();
    for (let i = 0; i < s.length; i++) {
      const t = i / rate;
      const gust = 0.6 + 0.24 * Math.sin(0.89 * t) + 0.14 * Math.sin(2.17 * t);
      const swirl = 0.12 * Math.sin(0.53 * t + side) + 0.13 * Math.sin(0.94 * t - side);
      if ((i & 127) === 0) {
        body.tune(leaves ? 1060 + 405 * gust : 151 + 52 * swirl, 0.75);
        edge.tune(leaves ? 3640 + 977 * swirl : 537 + 146 * gust + 56 * side, leaves ? 0.9 : 1.46);
      }
      const hiss = s.rng() * 2 - 1;
      const signal = 0.65 * body.sample(hiss) + 0.26 * edge.sample(hiss);
      const y = signal * (leaves ? 0.48 * gust ** 2 : 0.47 + gust * 0.56 + swirl);
      left[i] += y * (1 - side * 0.59);
      right[i] += y * (1 + side * 0.59);
    }
  }
  if (!leaves) return;
  for (const at of [1.2, 5.41, 8.14, 8.39, 14.98, 16.43, 22.32]) {
    const pan = s.between(-0.54, 0.54);
    s.brush(at, 172, 0.93, 0.075, pan, 82, 0.028);
    s.brush(at + 0.072, 609, 0.68, 0.052, pan, 123, 0.015);
    s.brush(at + 0.154, 1293, 0.33, 0.057, pan, 516, 0.013);
  }
  for (const at of [6.57, 6.78, 19.6]) {
    s.mode(at, s.between(2340, 2880), 0.31, 0.033, -0.5, 3405, 0.033);
    s.mode(at + 0.062, 3280, 0.17, 0.041, -0.49, 1921, 0.016);
  }
}

export function throat(s: Instrument, call: "rally" | "warning" | "snarl" | "rush") {
  const long = call === "rally" || call === "warning";
  const duration = long ? 0.62 : 0.289;
  const lift = call === "rally" || call === "rush";
  const [left, right] = s.channels;
  const chest = band(), first = band(), second = band(), teeth = band();
  chest.tune(149, 1.85);
  teeth.tune(2580, 4.4);
  let phase = 0, pitch = 1, pressure = 1, last = 0;
  let pulse = 0;
  for (let i = 0; i < frames(duration); i++) {
    const t = i / rate;
    const u = t / duration;
    const open = Math.min(1, 0.21 + 3.6 * u) * Math.min(1, (1 - u) * (lift ? 3.2 : 1.79));
    if ((i & 63) === 0) {
      first.tune(341 + 399 * open, 4.82);
      second.tune(785 + (lift ? 477 : 307) * open, 6.1);
    }
    const pitchHz = (lift ? 84 + 69 * Math.sin(u * 3.54) : 122 - 52 * u) + 4.8 * Math.sin(t * 38);
    phase += pitch * pitchHz * s.pitch / rate;
    if (phase >= 1) {
      phase -= 1;
      pulse++;
      pressure = s.between(0.72, 1.04) * (pulse % 2 ? 0.59 : 1);
      pitch = s.between(0.933, 1.068);
    }
    const fold = phase < 0.42 ? 0.5 - 0.5 * Math.cos(Math.PI * phase / 0.42)
      : phase < 0.59 ? (1 - (phase - 0.42) / 0.17) ** 2 : 0;
    const breath = (s.rng() - 0.5) * (0.036 + 0.04 * fold);
    const air = pressure * (fold - last) * 8.4 + breath;
    last = fold;
    const v = 0.49 * chest.sample(air) + 1.19 * first.sample(air) + 0.84 * second.sample(air)
      + 0.41 * teeth.sample(air + breath);
    const catchBreath = long ? 1 - 0.45 * Math.exp(-(((u - 0.21) / 0.042) ** 2)) : 1;
    const drive = Math.min(t * 64, 1, (1 - u) * 5) * (0.84 + 0.16 * Math.sin(t * 94)) * catchBreath;
    const y = drive * Math.tanh(v);
    left[i] += y;
    right[i] += y;
  }
  s.brush(0, 1170, 0.33, 0.041, 0, 368, 0.0012);
  s.brush(duration * 0.71, 430, 0.18, 0.049, 0.07, 135, 0.021);
  s.space(0.23);
}
