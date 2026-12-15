import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { hash, library, proof, root } from "./source.mjs";

const { animation } = await import("../../../app/src/scene/animation.ts");
const { sceneWorld, sceneEvents } = await import("../../../app/src/scene/travel.ts");
const { practiceConfig, bagStatus } = await import("../../../app/src/setup/stock.ts");
const { wrap } = await import("../../../app/src/engine/wasmEngine.ts");
const { Group, AnimationClip } = await import("../../../app/node_modules/three/build/three.module.js");
const lib = await library();
const archived = await library("?trial04");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const keys = ["heroicStrikeQueued", "cleaveQueued", "inExecute", "rage", "t", "swing", "travel", "duration",
  "started", "finished", "autoAttacking", "elapsed", "inMelee", "facingTarget", "overpowerWindow"];
const duration = 120;
const seed = 5;

async function replay(build) {
  const base = root + build + "/dist/";
  const code = await import(pathToFileURL(base + "engine/forever_trainer_engine.js").href);
  const binary = readFileSync(base + "engine/forever_trainer_engine_bg.wasm");
  await code.default({ module_or_path: binary });
  const engine = wrap(code);
  const profile = read(base + "profile/profile.json");
  const config = engine.defaultConfig("Troll");
  config.talents = profile.talents.trainer.string;
  if (profile.ragePotion) config.consumables.ragePotion = profile.ragePotion;
  config.consumables = bagStatus(profile, config).corrected;
  config.gear = profile.gear.trainer.filter((v) => v.id && v.origin !== "missing")
    .map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  config.encounter.duration = duration;
  config.encounter.variation = 0;
  config.session.queueWindowMs = Number(profile.client.cvars.SpellQueueWindow ?? 400);
  const session = engine.createSession(practiceConfig(profile, config), seed, "autopilot");
  const manifest = read(base + "assets/manifest.json").assets;
  const clips = Object.entries({ ...manifest.warriorClips.clips, ...manifest.warriorLocomotion.clips })
    .map(([key, value]) => new AnimationClip(key, value.duration ?? value.length, []));
  const player = animation({ assets: { manifest },
    warrior: { clips, root: new Group(), bones: new Map(), sockets: {} } });
  const frames = [];
  let firstEnded, previousEnding, pull, snapshot, elapsed, lastStrike = 0;
  const damages = [];
  try {
    for (let i = 0; i < 60 * (duration + 12); i++) {
      const dt = i ? 1 / 60 : 0;
      const pending = snapshot?.finished ? [] : session.advance(dt);
      if (!snapshot?.finished) {
        snapshot = session.snapshot();
        elapsed = snapshot.elapsed;
      } else elapsed += dt;
      if (snapshot.finished && !firstEnded) firstEnded = { draw: i, elapsed };
      const end = snapshot.finished || pending.some((e) => e.kind === "phase" && e.phase === "end");
      const events = sceneEvents(pending, snapshot, elapsed).filter((e) => e.kind !== "phase" || e.phase !== "end");
      if (pull === undefined) pull = events.find((e) => e.kind === "phase" && e.phase === "start")?.contactTime;
      const world = sceneWorld(snapshot);
      const frame = { time: elapsed, dt, snapshot, world, frozen: true, events, hudVisible: true,
        endingStart: firstEnded?.elapsed, endingDuration: 2.1 };
      player.update(frame);
      const hits = player.contacts.filter((c) => c.kind === "damage");
      damages.push(...hits.map((e) => e.contactTime));
      const landed = hits.filter((c) => c.amount > 0 && c.outcome !== "tick");
      for (const hit of landed) lastStrike = Math.max(lastStrike, hit.contactTime);
      const predicts = landed.length && snapshot.started && duration - snapshot.t <
        Math.min(snapshot.gcd.remaining, snapshot.swing.main.remaining, snapshot.swing.off?.remaining ?? Infinity);
      if (end || predicts) previousEnding ??= predicts ? lastStrike : Math.max(elapsed, lastStrike);
      const status = Object.fromEntries(keys.map((key) => [key, snapshot[key]]));
      frames.push({ frame: { time: elapsed, snapshot: status, world, endingStart: firstEnded?.elapsed },
        previousEnding, contacts: player.contacts, feet: [...player.footfalls] });
      if (firstEnded && i - firstEnded.draw >= 64) break;
    }
  } finally {
    session.dispose();
  }
  assert(firstEnded);
  assert(Math.abs(firstEnded.elapsed - pull - duration) < 1e-6);
  const metadata = manifest.warriorClips.clips;
  function dispatch(sound, old) {
    for (const { frame, previousEnding, contacts, feet } of frames)
      sound.update(old ? { ...frame, endingStart: previousEnding } : frame, contacts, feet);
  }
  function test(old) {
    const log = [];
    const sound = (old ? archived : lib).soundtrack((n) => log.push(n), metadata);
    dispatch(sound, old);
    const kill = log.filter((v) => v.kind === "kill");
    assert.equal(kill.length, 1);
    const hits = log.filter((e) => e.event.kind === "damage");
    assert.equal(hits.length, damages.length);
    const delta = kill[0].startTime - firstEnded.elapsed;
    if (!old) {
      assert.equal(delta, 0);
      assert.equal(kill[0].contactTime, firstEnded.elapsed);
      assert.equal(log.filter((n) => n.kind === "fall").length, 1);
    }
    const maxDelayMs = Math.max(...hits.map((e) => e.startTime - e.contactTime)) * 1000;
    assert(maxDelayMs < 17);
    return { starts: log.length, hits: hits.length, lastHit: hits.at(-1).startTime,
      kill: kill[0].startTime, delta, maxDelayMs };
  }
  const before = test(true);
  const after = test(false);
  const batch = 6;
  let count = 0;
  const sound = lib.soundtrack(() => count++, metadata);
  const cpu = [];
  for (let r = 0; r < 6; r++) {
    count = 0;
    const t = process.cpuUsage();
    for (let b = 0; b < batch; b++) {
      sound.reset();
      dispatch(sound, false);
    }
    const { user, system } = process.cpuUsage(t);
    assert.equal(count, batch * after.starts);
    if (r) cpu.push((user + system) / batch / frames.length);
  }
  return {
    build, abi: code.engine_abi(), sha256: hash(binary), seed, duration, pull, firstEnded, previousEnding,
    frames: frames.length, before, after, microsecondsPerDraw: cpu, median: [...cpu].sort((a, b) => a - b)[2],
  };
}

const runs = [];
for (const name of process.argv.slice(2)) runs.push(await replay(name));
assert(runs.length);
writeFileSync(proof + "score-" + process.argv.slice(2).join("-") + ".json", JSON.stringify(runs, null, 2));
console.log(JSON.stringify(runs, null, 2));
