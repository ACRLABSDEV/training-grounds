export function outputMeter(ctx: AudioContext) {
  const input = ctx.createGain();
  input.connect(ctx.destination);
  const split = ctx.createChannelSplitter(2);
  input.connect(split);
  const data = new Float32Array(4096);
  const channels = [0, 1].map((side) => {
    const meter = ctx.createAnalyser();
    meter.fftSize = data.length;
    split.connect(meter, side);
    return meter;
  });
  let peak = 0, rms = 0, maxPeak = 0, blocks = 0, audible = 0, lastSignalTime = 0;
  let sampled = ctx.currentTime;
  function reset() {
    peak = rms = maxPeak = blocks = audible = lastSignalTime = 0;
    sampled = ctx.currentTime;
  }
  function sample() {
    const now = ctx.currentTime;
    if (now <= sampled) return;
    const length = Math.min(data.length, Math.round((now - sampled) * ctx.sampleRate));
    if (length <= 0) return;
    let maximum = 0, power = 0;
    for (const meter of channels) {
      meter.getFloatTimeDomainData(data);
      for (let i = data.length - length; i < data.length; i++) {
        maximum = Math.max(maximum, Math.abs(data[i]));
        power += data[i] * data[i];
      }
    }
    const energy = Math.sqrt(power / (2 * length));
    if (maximum > 1e-7 && (maximum !== peak || rms !== energy)) {
      audible++;
      lastSignalTime = now;
    }
    peak = maximum;
    rms = energy;
    maxPeak = Math.max(maxPeak, peak);
    blocks++;
    sampled = now;
  }
  function read() {
    return { peak, rms, maxPeak, blocks, audible, lastSignalTime };
  }
  return { input, sample, read, reset };
}
