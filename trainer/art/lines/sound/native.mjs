import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");
export const proof = resolve(root, "gauntlet/rounds/r5/sound");
export const run = async (name, steps, keepPartial = false) => {
  if (!process.env.GAUNTLET_DIST || !existsSync(resolve(process.env.GAUNTLET_DIST, "index.html")))
    throw Error("Set GAUNTLET_DIST to a frozen app build");
  await mkdir(proof, { recursive: true });
  const input = resolve(proof, name + ".steps.json");
  await writeFile(input, JSON.stringify(steps, null, 2));
  const browser = spawn(process.execPath, ["gauntlet/tools/drive.mjs", "app", input], {
    stdio: ["ignore", "pipe", "inherit"], cwd: root,
  });
  const lines = [];
  browser.stdout.on("data", (chunk) => lines.push(chunk));
  const status = await new Promise((done) => browser.on("close", done));
  if (status !== 0) {
    if (!keepPartial || !lines.length) throw Error("Browser failed: " + status);
    process.exitCode = 1;
    console.error("Reading completed sections of failed browser run", name);
  }
  return Buffer.concat(lines).toString().trim().split("\n").map((line) => JSON.parse(line)).map((r) => r.value);
};
export const evaluate = (fn, ...args) => ({ do: "eval", js: "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")" });
export const key = (k) => ({ do: "realkey", k, quiet: true });
export const open = (seconds = 30) => ({ do: "open", query: "?duration=" + seconds, quiet: true });

export function install() {
  const connect = AudioNode.prototype.connect;
  const start = AudioBufferSourceNode.prototype.start;
  const tap = window.tap = { contexts: [], starts: 0, at: 0, rows: [], scene: [] };
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.context instanceof AudioContext) {
      tap.starts++;
      tap.sources?.push({ when: args[0], now: this.context.currentTime, buffer: this.buffer });
    }
    return start.apply(this, args);
  };
  AudioNode.prototype.connect = function (other, ...args) {
    const result = connect.call(this, other, ...args);
    const ctx = this.context;
    if (ctx instanceof AudioContext && other === ctx.destination) {
      tap.master = this;
      if (ctx !== tap.ctx) {
        tap.ctx = ctx;
        tap.contexts.push(ctx);
        tap.split = ctx.createChannelSplitter(2);
        tap.ears = [0, 1].map((n) => {
          const node = ctx.createAnalyser();
          node.fftSize = 8192;
          connect.call(tap.split, node, n, 0);
          return node;
        });
        tap.audio = new Float32Array(8192);
        tap.at = 0;
      }
      connect.call(this, tap.split);
    }
    return result;
  };
  tap.read = () => {
    const ctx = tap.ctx;
    if (!ctx) return;
    const sample = Math.round(ctx.currentTime * ctx.sampleRate);
    if (sample <= tap.at) return;
    const frameCount = Math.min(tap.audio.length, sample - tap.at);
    const row = { context: tap.contexts.length, sample, frames: frameCount };
    for (let side = 0; side < 2; side++) {
      const data = tap.audio;
      tap.ears[side].getFloatTimeDomainData(data);
      if (tap.pcm && sample < tap.pcm[side].length)
        tap.pcm[side].set(data.subarray(data.length - frameCount), sample - frameCount);
      let power = 0, peak = 0, at = 0;
      for (let i = data.length - frameCount; i < data.length; i++) {
        power += data[i] * data[i];
        if (Math.abs(data[i]) > peak) {
          peak = Math.abs(data[i]);
          at = sample - data.length + i;
        }
      }
      row[side ? "r" : "l"] = { peak, at, rms: Math.sqrt(power / frameCount) };
    }
    tap.rows.push(row);
    tap.at = sample;
  };
  tap.poll = setInterval(tap.read, 25);
  tap.progress = async (seconds) => {
    const ctx = tap.ctx;
    if (!ctx) throw Error("No graph connected to AudioDestinationNode");
    const target = ctx.currentTime + seconds;
    for (let i = 0; i < 150 && ctx.currentTime < target; i++)
      await new Promise((ready) => setTimeout(ready, 16));
    tap.read();
    return ctx.currentTime >= target;
  };
  tap.report = () => {
    tap.read();
    const { ctx } = tap;
    const stats = ctx.playbackStats;
    return {
      ...__trainer.audio(), rows: tap.rows, nativeStarts: tap.starts, contexts: tap.contexts.length,
      playbackStats: stats ? {
        totalDuration: stats.totalDuration, underrunDuration: stats.underrunDuration,
        underrunEvents: stats.underrunEvents, averageLatency: stats.averageLatency,
      } : null,
      output: ctx.getOutputTimestamp(), label: document.querySelector(".trainer-sound button")?.textContent,
    };
  };
  __trainer.freeze(true);
  return true;
}

export const stats = (record) => {
  const { log, rows, ...base } = record;
  const peaks = rows.map((row) => Math.max(row.l.peak, row.r.peak));
  return {
    ...base, events: log.length, blocks: rows.length, frames: rows.reduce((n, row) => n + row.frames, 0),
    peak: Math.max(...peaks), silent: peaks.filter((p) => p < 0.00001).length,
  };
};
