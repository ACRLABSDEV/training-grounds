import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

export const root = "gauntlet/rounds/r5/";
export const proof = root + "sound/";
export const read = (name) => JSON.parse(readFileSync(proof + name, "utf8"));
export const hash = (data) => createHash("sha256").update(data).digest("hex");
export const archive = (path) => execFileSync("tar", ["-xOf", root + "trial04/source.tgz", path]);

registerHooks({
  resolve(path, context, next) {
    if (!path.startsWith(".") || /\.[a-z]+(\?|$)/.test(path)) return next(path, context);
    const old = context.parentURL?.endsWith("?trial04") && path.startsWith("./");
    return next(path + (old ? ".ts?trial04" : ".ts"), context);
  },
  load(url, context, next) {
    if (!url.endsWith("?trial04")) return next(url, context);
    const path = url.slice(url.indexOf("app/src/audio/"), -8);
    if (!/^app\/src\/audio\/\w+\.ts$/.test(path)) throw Error(path);
    return { shortCircuit: true, format: "module-typescript", source: archive(path) };
  },
});

export async function library(suffix = "") {
  const load = (name) => import("../../../app/src/audio/" + name + ".ts" + suffix);
  return {
    ...await load("catalog"), ...await load("score"), ...await load("examples"),
    ...await load("graph"), ...await load("synthesize"),
  };
}

export function recorder(lib) {
  const trace = [];
  const starts = [];
  const buffers = Object.fromEntries(lib.kinds.map((id) => [id, Array.from(
    { length: lib.catalog[id].variants }, (_, variant) => ({
      id, variant, duration: lib.catalog[id].seconds - (lib.isBed(id) ? 0.48 : 0),
    }))]));
  const node = (type) => {
    const i = trace.length;
    trace.push([i, type]);
    const param = {
      set value(x) { trace.push([i, "value", x]); },
      cancelScheduledValues(...args) { trace.push([i, "cancel", ...args]); },
      setValueAtTime(...args) { trace.push([i, "set", ...args]); },
      setTargetAtTime(...args) { trace.push([i, "target", ...args]); },
      linearRampToValueAtTime(...args) { trace.push([i, "ramp", ...args]); },
    };
    return {
      i, gain: param, pan: param,
      set curve(data) { trace.push([i, "curve", hash(Buffer.from(data.buffer))]); },
      connect(out) { trace.push([i, "to", out.i]); },
      start(...args) {
        trace.push([i, "start", this.buffer, this.loop, ...args]);
        starts.push({ id: this.buffer.id, call: ctx.currentTime, schedule: args[0] });
      },
      stop(...args) { trace.push([i, "stop", ...args]); },
    };
  };
  const ctx = {
    currentTime: 0,
    destination: node("out"),
    createGain: () => node("gain"),
    createStereoPanner: () => node("pan"),
    createWaveShaper: () => node("shaper"),
    createBufferSource: () => node("source"),
  };
  const mixer = lib.graph(ctx, buffers, 75);
  return { trace, starts, ctx, mixer };
}
