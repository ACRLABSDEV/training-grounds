import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const path = (name) => fileURLToPath(new URL("../../../" + name, import.meta.url));
const modulePath = (process.env.TRAINER_TEST_ENGINE ?? path("engine-wasm/pkg")) + "/forever_trainer_engine";
const engine = await import(modulePath + ".js");
await engine.default({ module_or_path: await readFile(modulePath + "_bg.wasm") });
const profileDirectory = process.env.TRAINER_TEST_PROFILE ?? path("profile");
const profile = JSON.parse(await readFile(profileDirectory + "/profile.json"));
const binary = process.argv[2] ?? path("../target/release/forever");
const builds = [
  profile.talents.trainer.string,
  "30303213002-050530055122100230",
  "30003213002-250530055122100231",
  "30303213002-053530045122100201",
  "30303213032-050500350122110231",
];

const rows = [
  ...JSON.parse(engine.catalog()).raceDetails.map(({ value, label }) => [label, { race: value }]),
  ...builds.slice(1).map((talents) => [talents, { talents }]),
  ["Flurry Axe", { swap: ["offHand", 871, 1900] }],
  ["Dal’Rend’s Sacred Charge", { swap: ["mainHand", 12940, 1900] }],
  ["No head enchant", { swap: ["head", 12640, 0] }],
  ["No Windfury", { windfury: false }],
  ["60 seconds", { duration: 60 }],
  ["300 seconds", { duration: 300 }],
  ["30% execute", { execute: 0.3 }],
  ["No execute", { execute: 0 }],
  ["±30 seconds", { variation: 30 }],
  ["Beast", { beast: true }],
  ["No potion", { potion: "none" }],
  ["Sapper", { sapper: true }],
  ["No dynamite", { dynamite: false }],
  ["No Overpower", { overpower: false }],
  ["No Rend", { rend: false }],
  ["No Hamstring", { hamstring: false }],
  ["No Sunder", { sunder: false }],
  ["300 ms reaction", { reaction: 0.3 }],
  ["0 starting rage", { rage: 0 }],
  ["100 starting rage", { rage: 100 }],
  ["No pre-pull", { prepull: false }],
  ["No racial", { racial: false }],
  ["Nine edits", { race: "Orc", talents: builds[1], swap: ["offHand", 871, 1900], windfury: false,
    potion: "none", overpower: false, reaction: 0.3, duration: 60, variation: 5 }],
  ...builds.map((talents) => ["Profile potion · " + talents, { talents, potion: profile.ragePotion }]),
  ["Bloodthirst alone", { talents: "00000000000-000000000000000001", potion: profile.ragePotion }],
  ["Batch defaults", { variation: 5 }],
];

function compare({
  race = "Troll", talents = builds[0], swap, windfury = true, duration = 180, execute = 0.2, variation = 0,
  beast = false, potion = "mighty", sapper = false, dynamite = true, overpower = true, rend = true,
  hamstring = true, sunder = true, reaction = 0.1, rage = 50, prepull = true, racial = true,
}) {
  const config = JSON.parse(engine.default_config(race));
  delete config.session.startingDistance;
  config.session.autoPrepull = true;
  config.talents = talents;
  config.useRacial = racial;
  config.gear = profile.gear.trainer.filter((piece) => piece.id > 0 && piece.origin !== "missing")
    .map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  config.buffs.windfury = windfury;
  Object.assign(config.encounter, { duration, variation, executeFraction: execute, mobType: beast ? "beast" : null });
  Object.assign(config.consumables, { ragePotion: potion, sapper, dynamite });
  Object.assign(config.rotation, { useOverpower: overpower, useRend: rend, useHamstring: hamstring,
    sunderHelp: sunder, reaction, startingRage: rage, prepull });
  const args = ["sim", "--gear", profileDirectory + "/gear.json", "--race", race, "--talents", talents,
    "--duration", duration, "--variation", variation, "--execute", execute, "--reaction", reaction,
    "--starting-rage", rage, "--rage-potion", potion];
  if (swap) {
    const [slot, id, enchant] = swap;
    Object.assign(config.gear.find((g) => g.slot === slot), { id, enchant });
    args.push("--set", slot + "=" + id + ":" + enchant);
  }
  if (beast) args.push("--mob-type", "beast");
  if (sapper) args.push("--sapper");
  for (const [name, on] of Object.entries({ windfury, dynamite, overpower, rend, hamstring, sunder, prepull, racial })) {
    if (!on) args.push("--no-" + name);
  }
  const expected = JSON.parse(engine.expectation(JSON.stringify(config), 5000, 42));
  function batch(iterations, seed) {
    const stdout = execFileSync(binary, [...args, "--iterations", iterations, "--seed", seed].map(String), { encoding: "utf8" });
    const [, mean, margin] = stdout.match(/^DPS ([\d.]+) \(\+\/- ([\d.]+)/m);
    return { mean: Number(mean), margin: Number(margin) };
  }
  const paired = batch(5000, 42);
  const independent = batch(20000, 1);
  const margin = 1.96 * expected.dps.sd / Math.sqrt(expected.iterations);
  const noise = Math.hypot(margin, independent.margin);
  assert.ok(Math.abs(expected.dps.mean - paired.mean) <= 0.0051, args.join(" ") + " produced " + paired.mean + " vs " + expected.dps.mean);
  assert.ok(Math.abs(margin - paired.margin) <= 0.0051, "DPS uncertainty differs for " + args.join(" "));
  const delta = expected.dps.mean - independent.mean;
  if (Math.abs(delta) > noise) {
    const replay = JSON.parse(engine.expectation(JSON.stringify(config), 20000, 1));
    assert.ok(Math.abs(replay.dps.mean - independent.mean) <= 0.0051, "20,000-fight replay differs for " + args.join(" "));
    console.error("20,000 seed 1 replay", replay.dps.mean, "native", independent.mean);
  }
  return [expected.dps.mean, paired.mean, independent.mean, delta, noise];
}

const startRow = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(startRow) && startRow >= 1 && startRow <= rows.length);
const independentMisses = [];
for (const [label, setup] of rows.slice(startRow - 1)) {
  const results = compare(setup);
  if (builds.slice(1).includes(setup.talents) && !setup.swap && Math.abs(results[3]) > results[4])
    independentMisses.push(label);
  console.log("| " + [label, ...results.map((x) => x.toFixed(2))].join(" | ") + " |");
}
assert.ok(!independentMisses.length, independentMisses.join(", ") + " exceeds the combined 95% margin");
