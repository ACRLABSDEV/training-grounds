import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { evaluate, install, key, open, proof, run, stats } from "./native.mjs";

const name = process.argv[2] ?? "monitor";
const strike = async (source, outcome) => {
  const n = __trainer;
  const t = n.audio().sceneTime;
  n.fire({ t, kind: "damage", source, label: "Swing", amount: outcome === "crit" ? 851 : 333,
    hand: source === "oh_white" ? "off" : "main", outcome });
  for (let i = 0; i < 16; i++) (n.stepPreview ?? n.fastForward)(1 / 60);
  return tap.progress(0.39);
};
const results = await run(name, [open(), evaluate(install), key("Shift"), evaluate(() => tap.progress(0.3)),
  evaluate(strike, "mh_white", "hit"), evaluate(strike, "mh_white", "crit"),
  evaluate(strike, "oh_white", "hit"), evaluate(strike, "oh_white", "crit"),
  evaluate(() => tap.report())]);
const report = results.at(-1);
const combat = report.log.filter((v) => v.event.kind === "damage").map(({ kind, contextTime }) => {
  const rows = report.rows.filter(({ sample, frames }) => sample / report.sampleRate >= contextTime
    && (sample - frames) / report.sampleRate < contextTime + 0.09);
  const peak = Math.max(...rows.flatMap(({ l, r }) => [l.peak, r.peak]));
  return { kind, contextTime, peak };
});
console.log(stats(report), combat);
await writeFile(proof + "/" + name + ".json", JSON.stringify({ ...stats(report), combat, data: report }, null, 2));
assert(results.slice(0, -1).every(Boolean));
assert.equal(report.stalls, 0);
assert.equal(report.dropped, 0);
assert.equal(combat.length, 4);
assert(combat.every((row) => row.peak > 0.055 && row.peak < 0.84));
assert(combat[1].peak >= 2 * combat[0].peak && combat[3].peak >= 2 * combat[2].peak);
