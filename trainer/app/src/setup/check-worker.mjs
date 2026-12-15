import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { bagStatus } from "./stock.ts";

const dist = process.env.GAUNTLET_DIST ? pathToFileURL(process.env.GAUNTLET_DIST + "/") : new URL("../../dist/", import.meta.url);
const pkg = process.env.TRAINER_TEST_ENGINE ? pathToFileURL(process.env.TRAINER_TEST_ENGINE + "/") :
  process.env.GAUNTLET_DIST ? new URL("engine/", dist) : new URL("../../../engine-wasm/pkg/", import.meta.url);
const wasm = await import(new URL("forever_trainer_engine.js", pkg));
await wasm.default({ module_or_path: await readFile(new URL("forever_trainer_engine_bg.wasm", pkg)) });

if (isMainThread) {
  const assets = new URL("assets/", dist);
  const bundle = (await readdir(assets)).find((file) => /^simulation\.worker-.+\.js$/.test(file));
  assert.ok(bundle, "Run pnpm build before checking the worker");
  async function run(job) {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { bundle: new URL(bundle, assets).href, job },
    });
    try {
      const [reply] = await once(worker, "message", { signal: AbortSignal.timeout(15000) });
      return reply;
    } finally {
      await worker.terminate();
    }
  }
  const profile = JSON.parse(await readFile(process.env.GAUNTLET_DIST ? new URL("profile/profile.json", dist) :
    new URL("../../../profile/profile.json", import.meta.url)));
  const { race } = profile.character;
  const { result: catalog } = await run({ race });
  assert.ok(catalog.hands.offHand.has(19103));
  assert.ok(!catalog.hands.offHand.has(647));
  assert.deepEqual(catalog.items.find((item) => item.id === 13173).enchantTypes, []);
  assert.deepEqual(catalog.items.find((item) => item.id === 647).enchantTypes, ["normal", "twoHand"]);
  assert.ok(catalog.enchants.every((e) => e.effect && e.type));
  assert.equal(catalog.talentTrees.flatMap((tree) => tree.talents).filter((t) => t.model && t.summary).length, 53);
  const config = JSON.parse(wasm.default_config(race));
  config.gear = profile.gear.trainer.filter((piece) => piece.id > 0).map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  config.talents = profile.talents.trainer.string;
  config.consumables.ragePotion = profile.ragePotion;
  config.consumables = bagStatus(profile, config).corrected;
  config.encounter.variation = 0;
  const { result: baseline } = await run({ config });
  assert.deepEqual(baseline, JSON.parse(wasm.expectation(JSON.stringify(config), 5000, 42)));
  if (config.encounter.events) {
    config.encounter.events = [
      { id: "On pull", kind: "marker", trigger: { kind: "time", at: 0 } },
      { id: "Finish", kind: "marker", trigger: { kind: "health", remaining: 0.25 } },
    ];
    const { result: marked } = await run({ config });
    assert.deepEqual(marked.dps, baseline.dps);
    assert.deepEqual(marked.config.encounter.events, config.encounter.events);
    config.encounter.events = [];
  }
  config.encounter.targetArmor = 15000;
  const { result: changed } = await run({ config });
  assert.ok(changed.dps.mean < baseline.dps.mean);
  config.encounter.duration = 100000;
  assert.match((await run({ config })).error, /Fight length.*1 to 600/);
  config.encounter.duration = 180;
  config.rotation.battleShoutAp = 999999999;
  assert.match((await run({ config })).error, /Battle Shout.*169/);
  config.rotation.battleShoutAp = 115;
  config.encounter.variation = config.encounter.duration;
  assert.match((await run({ config })).error, /variation/);
  console.log(catalog.items.length, "items,", catalog.enchants.length, "enchants");
  console.log("DPS before and after armor change", baseline.dps.mean, changed.dps.mean);
} else {
  globalThis.self = { postMessage: (reply) => parentPort.postMessage(reply) };
  await import(workerData.bundle);
  await self.onmessage({
    data: { url: new URL("forever_trainer_engine.js", pkg).href, ...workerData.job },
  });
}
