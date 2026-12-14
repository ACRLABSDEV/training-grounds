import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import init, * as engine from "../../../engine-wasm/pkg/forever_trainer_engine.js";

const read = (path) => readFile(new URL(path, import.meta.url));
await init({ module_or_path: await read("../../../engine-wasm/pkg/forever_trainer_engine_bg.wasm") });
const { commit } = JSON.parse(await read("../../../../data/reference.json"));
const url = `https://raw.githubusercontent.com/wowsims/forever/${commit}/ui/sim/talents/`;
async function pinned(file, sha) {
  const response = await fetch(url + file);
  assert.ok(response.ok, `Cannot read ${file} at ${commit}`);
  const text = await response.text();
  assert.equal(createHash("sha256").update(text).digest("hex"), sha, "Review reference change in " + file);
  return text;
}

const source = await pinned("broken_talents.ts", "8fd04c8e6228b5b4862472235e5cc59965a3f256919e58963817fd09310a15e4");
const schema = await pinned("config.ts", "0f47e3dfefee68867af2f603ca4a46a6cf3327c10b875542c62c5cbb3f346b04");
const config = JSON.parse(await pinned("trees/warrior.json", "0e8dd79d3bdce660bc5ec9b6cc07dd730752faa6fd331a84f518e87efd0c5480"));
const key = schema.match(/^export const locationKey = .+$/m)[0];
const script = stripTypeScriptTypes(key + "\n" + source.replace(/^import .+$/gm, ""));
const reference = await import("data:text/javascript;base64," + Buffer.from(script).toString("base64"));
const empty = () => config.map((tree) => tree.talents.map(() => 0));
const string = (points) => points.map((tree) => tree.join("")).join("-");
const roll = (n) => {
  seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
  return seed % n;
};
let seed = 42;
const totals = { builds: 0, broken: 0, additions: 0, removals: 0, stranded: 0 };
const locations = config.flatMap((tree, i) => tree.talents.map((t, j) => [i, j, t]));

function check(points) {
  const code = string(points);
  const plan = JSON.parse(engine.talent_plan(code));
  const broken = reference.findBrokenTalents(config, points);
  const names = reference.brokenTalentNames(config, points);
  assert.equal(!!plan.warning, !!names.length, code);
  assert.equal(plan.reasons.length, names.length, code);
  for (const name of names) assert.ok(plan.warning.includes(name), name + " " + code);
  totals.builds++;
  if (plan.warning) totals.broken++;
  for (const [i, j, t] of locations) {
    const { locked, stranded } = plan.trees[i][j];
    if (points[i][j]) {
      assert.equal(!!locked, broken[i][j], t.fancyName + " " + code);
      points[i][j]--;
      const after = reference.findBrokenTalents(config, points);
      const expected = after.some((tree, a) => tree.some((invalid, b) => invalid && !broken[a][b]));
      points[i][j]++;
      assert.equal(!!stranded, expected, "remove " + t.fancyName + " " + code);
      totals.removals++;
      if (expected) totals.stranded++;
    }
    if (!points[i][j]) {
      points[i][j]++;
      const wouldBreak = reference.findBrokenTalents(config, points)[i][j];
      points[i][j]--;
      assert.equal(!!locked, wouldBreak, "add " + t.fancyName + " " + code);
      totals.additions++;
    }
  }
}

check(empty());
for (const [i, j, t] of locations) {
  const single = empty();
  single[i][j] = t.maxPoints;
  check(single);
}
for (let sample = 0; sample < 180; sample++) {
  const points = empty();
  const tree = sample % config.length;
  const choices = sample < 120 ? locations.filter(([i]) => i === tree) : locations;
  const count = Math.min(roll(52), choices.reduce((sum, [, , talent]) => sum + talent.maxPoints, 0));
  for (let k = 0; k < count; k++) {
    const available = choices.filter(([i, j, talent]) => points[i][j] < talent.maxPoints);
    const [i, j] = available[roll(available.length)];
    points[i][j]++;
  }
  check(points);
}
for (const tree of [0, 1, 2]) {
  const points = empty();
  for (let k = 0; k < 51; k++) {
    const choices = locations.filter(([i, j, talent]) => {
      if (i !== tree || points[i][j] === talent.maxPoints) return false;
      points[i][j]++;
      const broken = reference.findBrokenTalents(config, points)[i][j];
      points[i][j]--;
      return !broken;
    });
    if (!choices.length) break;
    const [i, j] = choices[roll(choices.length)];
    points[i][j]++;
    check(points);
  }
}
console.log("Picker agreement at", commit, totals);
