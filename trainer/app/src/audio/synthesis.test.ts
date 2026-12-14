import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { catalog, kinds, rate, type Kind, type Stereo } from "./catalog";
import { safetyCurve } from "./graph";
import { variations } from "./score";
import { synthesize } from "./synthesize";

function peak(take: Stereo) {
  let max = 0;
  for (const channel of take)
    for (const sample of channel) max = Math.max(max, Math.abs(sample));
  return max;
}

function energy(take: Stereo, first: number, end: number) {
  let e = 0;
  for (const channel of take)
    for (let i = first; i < end; i++) e += channel[i] ** 2;
  return e;
}

it("keeps the mix transfer monotone and below the ceiling even outside the normal input range", () => {
  expect(Math.max(...safetyCurve)).toBeCloseTo(0.83, 3);
  expect(Math.min(...safetyCurve)).toBeCloseTo(-0.83, 3);
  expect(safetyCurve[16384]).toBe(0);
  expect(safetyCurve[18432]).toBeCloseTo(0.5, 5);
  expect(safetyCurve.every((value, i) => i === 0 || value >= safetyCurve[i - 1])).toBe(true);
});

it("changes the actual waveform at every shuffle boundary even for two minutes of identical white outcomes", () => {
  const pick = variations();
  for (const kind of kinds.filter((k) => /^(mh|oh)_/.test(k))) {
    const takes = Array.from({ length: catalog[kind].variants }, (_, i) => synthesize(kind, i));
    const prints = takes.map(([l, r]) => createHash("sha256").update(l).update(r).digest("hex"));
    expect(new Set(prints).size, kind).toBe(takes.length);
    let last = "";
    for (let t = 0; t < 120; t += 0.5) {
      const sample = prints[pick(kind)];
      expect(sample, kind).not.toBe(last);
      last = sample;
    }
  }
});

it("gives even a weak crit 6 dB over the loudest plain take, with a longer body than a glance", () => {
  for (const hand of ["mh", "oh"] as const) {
    const takes = (kind: Kind) => Array.from({ length: catalog[kind].variants }, (_, i) => synthesize(kind, i));
    const plain = takes(`${hand}_hit`);
    const strongest = Math.max(...plain.map(peak));
    for (const crit of takes(`${hand}_hit_crit`)) {
      expect(20 * Math.log10(0.91 * peak(crit) / strongest)).toBeGreaterThan(6);
      expect(energy(crit, 2880, 8640) / energy(crit, 0, 8640)).toBeGreaterThan(0.18);
    }
    for (const glance of takes(`${hand}_glance`)) {
      expect(peak(glance)).toBeLessThan(strongest * 0.7);
      expect(energy(glance, 2880, 8640) / energy(glance, 0, 8640)).toBeLessThan(0.025);
    }
  }
});

it("renders every non-looping sound with an audible first frame, finite samples and a clean ending", () => {
  for (const kind of kinds.filter((id) => id !== "yard" && id !== "banners")) {
    const take = synthesize(kind, 0);
    const amplitude = peak(take);
    expect(amplitude, kind).toBeGreaterThan(0.01);
    expect(amplitude, kind).toBeLessThan(0.65);
    expect(energy(take, 0, 816), kind).toBeGreaterThan(amplitude ** 2 * 0.02);
    for (const channel of take) {
      expect(Math.abs(channel[0]), kind).toBeLessThan(0.00001);
      expect(Math.abs(channel[channel.length - 1]), kind).toBeLessThan(0.00001);
    }
  }
});

it("joins the two wind loops within the range of their own sample-to-sample motion", () => {
  for (const id of ["yard", "banners"] as const) {
    for (const channel of synthesize(id, 0)) {
      let sum = 0;
      for (let i = 1; i < channel.length; i++) sum += (channel[i] - channel[i - 1]) ** 2;
      const typical = Math.sqrt(sum / (channel.length - 1));
      expect(typical).toBeGreaterThan(0);
      expect(Math.abs(channel[0] - channel[channel.length - 1])).toBeLessThan(4 * typical);
    }
  }
});

it("leaves a full 60 Hz frame of timing margin on the voice gestures", () => {
  const calls = ["battle_shout", "demoralizing_shout", "berserker_rage", "berserking", "enrage"] as const;
  for (const id of calls) {
    for (let i = 0; i < catalog[id].variants; i++) {
      const take = synthesize(id, i);
      const threshold = peak(take) * 0.01;
      const onset = take[0].findIndex((x, j) => Math.max(Math.abs(x), Math.abs(take[1][j])) >= threshold);
      expect(onset).toBeGreaterThanOrEqual(0);
      expect(1 / 60 + onset / rate, id).toBeLessThan(0.017);
    }
  }
});
