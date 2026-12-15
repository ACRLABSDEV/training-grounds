import { expect, it } from "vitest";
import { outputMeter } from "./meter";

function meterRig() {
  const channels: Float32Array[] = [];
  const context = {
    currentTime: 0,
    sampleRate: 48000,
    createGain: () => ({ connect() {} }),
    createChannelSplitter: () => ({ connect() {} }),
    createAnalyser() {
      const samples = new Float32Array(4096);
      channels.push(samples);
      return { getFloatTimeDomainData: (destination: Float32Array) => destination.set(samples) };
    },
  };
  const meter = outputMeter(context as unknown as AudioContext);
  function read(samples = 0) {
    context.currentTime += samples / context.sampleRate;
    meter.sample();
    return meter.read();
  }
  return { channels, meter, read };
}

it("counts only new destination frames and detects an isolated right-channel transient", () => {
  const { channels: [left, right], read, meter } = meterRig();
  left[0] = 0.99;
  right[4095] = -0.5;
  expect(read().blocks).toBe(0);
  const first = read(128);
  expect(first).toMatchObject({ blocks: 1, audible: 1, peak: 0.5, rms: 0.03125, lastSignalTime: 128 / 48000 });
  expect(read()).toEqual(first);
  right.fill(0);
  expect(read(128)).toMatchObject({ peak: 0, maxPeak: 0.5, rms: 0, audible: 1, lastSignalTime: first.lastSignalTime });
  meter.reset();
  expect(read()).toEqual({ peak: 0, rms: 0, maxPeak: 0, audible: 0, blocks: 0, lastSignalTime: 0 });
});

it("does not treat a stuck sample window as healthy output", () => {
  const { channels: [left], read } = meterRig();
  left.fill(0.1);
  const first = read(4800);
  for (let j = 0; j < 6; j++) expect(read(4800).lastSignalTime).toBe(first.lastSignalTime);
  left[4095] = 0;
  const fresh = read(4800);
  expect(fresh.lastSignalTime).toBeGreaterThan(first.lastSignalTime);
  expect(fresh.audible).toBe(2);
});
