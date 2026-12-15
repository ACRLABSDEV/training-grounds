import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { countBy, describeRecording, round } from "./replay-observations.mjs";

const sha256 = data => createHash("sha256").update(data).digest("hex");
const december13 = new Set([
  "cbc268842ea5f4972e09620605aaaa3de78743614c8749470799b3a7eec2eec4",
  "d4369b265f30bbff92066826ad661abcbc2b875b38703e084e0a37b9e537ec63",
  "128f7280ca6c0e3a1f87b8f4075fe8383984aa302efa719828a559cb4d940b39",
  "faa0ffc72e56a2bf9fc5198da5a96e1ad8b84ce259d9bb847770a79b358a2c26",
  "4b1c49f2b684671de4dfdf3aadeaa2aab9654752786d1144462d71bbf93da2ab",
]);

export function ownerEvidence(sha) {
  return december13.has(sha)
    ? { date: "2026-12-13", head: 2543, legs: 2543, source: "Owner confirmation for these five pulls", statement: "Both equipped" }
    : null;
}

export function weaponEvidence(sha) {
  return december13.has(sha)
    ? { date: "2026-12-13", weapons: ["Persuader", "Frostbite"], source: "Owner confirmation for these five pulls", statement: "Yes, on all five" }
    : null;
}

export async function loadReplay(trainer, dist = process.env.GAUNTLET_DIST) {
  const pkg = process.env.GAUNTLET_WASM || (dist ? resolve(dist, "engine") : resolve(trainer, "engine-wasm/pkg"));
  const engine = await import(pathToFileURL(resolve(pkg, "forever_trainer_engine.js")));
  const wasm = await readFile(resolve(pkg, "forever_trainer_engine_bg.wasm"));
  await engine.default({ module_or_path: wasm });
  const profileFile = process.env.GAUNTLET_PROFILE || resolve(dist || trainer, "profile/profile.json");
  const profileBytes = await readFile(profileFile);
  const profile = JSON.parse(profileBytes);
  const config = JSON.parse(engine.default_config(profile.character.race.toLowerCase()));
  config.talents = profile.talents.trainer.string;
  if (profile.ragePotion && "ragePotion" in config.consumables) config.consumables.ragePotion = profile.ragePotion;
  const stock = profile.itemCounts ?? {};
  const potion = { great: "Great Rage Potion", mighty: "Mighty Rage Potion" }[config.consumables.ragePotion];
  if (potion && stock[potion] === 0) config.consumables.ragePotion = "none";
  if (stock[config.consumables.dynamiteName] === 0) config.consumables.dynamite = false;
  if (stock["Goblin Sapper Charge"] === 0) config.consumables.sapper = false;
  const gear = items => items.filter(g => g.id).map(({ slot, id, enchant }) => ({ slot, id, enchant }));
  config.gear = gear(profile.gear.trainer);
  const plan = gear(profile.gear.planned ?? profile.gear.trainer);
  const combat = resolve(trainer, "gauntlet/bar/combat");
  const index = JSON.parse(await readFile(resolve(combat, "index.json")));
  const pulls = [];
  for (const [i, pull] of index.entries()) {
    if (pull.file !== `pull_${i + 1}.jsonl`) throw Error("Unexpected pull filename");
    const data = await readFile(resolve(combat, pull.file), "utf8");
    const rows = data.trimEnd().split("\n").map(JSON.parse);
    if (rows.length !== pull.events || rows.some((r, j) => !Number.isFinite(r.t)
      || r.t < (rows[j - 1]?.t ?? 0) || r.t > pull.seconds)) throw Error(`Check event count and clock in ${pull.file}`);
    const source = { ...pull, number: i + 1, rows, data, sha256: sha256(data) };
    pulls.push({ ...source, owner: ownerEvidence(source.sha256), weapons: weaponEvidence(source.sha256), recorded: describeRecording(source) });
  }
  const provenance = {
    engine: engine.engine_version(), abi: engine.engine_abi?.() ?? null, wasmSha256: sha256(wasm),
    profileSha256: sha256(profileBytes), capturedAt: profile.capturedAt,
  };
  return { engine, config, plan, pulls, provenance };
}

export const variants = {
  profile: [], "paired": [], "no-rapidity": ["head", "legs"],
  plan: [], "plan-head-only": ["legs"], "plan-legs-only": ["head"], "plan-no-rapidity": ["head", "legs"],
};

export function gearScenario(config, variant, plan) {
  if (!Object.hasOwn(variants, variant)) throw Error(`Choose ${Object.keys(variants).join(", ")}`);
  const planned = variant.startsWith("plan");
  const copy = structuredClone({ ...config, gear: planned ? plan : config.gear });
  for (const slot of ["head", "legs"]) {
    const item = copy.gear.find(g => g.slot === slot);
    if (planned && item?.enchant !== 2543) throw Error(`Expected enchant 2543 on the planned ${slot}`);
    if (variant === "paired") {
      if (!item || ![0, 2543].includes(item.enchant)) throw Error(`Unexpected ${slot} for the two-enchant comparison`);
      item.enchant = 2543;
    }
    if (item?.enchant === 2543 && variants[variant].includes(slot)) item.enchant = 0;
  }
  return copy;
}

export function prepareReplay(engine, base, source) {
  const config = structuredClone(base);
  config.encounter.duration = source.seconds;
  config.encounter.variation = 0;
  config.rotation.prepull = false;
  config.rotation.startingRage = 0;
  config.session.autoPrepull = false;
  const input = JSON.stringify(config);
  const commands = JSON.parse(engine.commands(input));
  const byName = new Map(commands.flatMap(c => c.spellNames.map(name => [name.toLowerCase(), c])));
  const names = new Map(commands.map(c => [c.id, c.name]));
  const presses = [], unsupported = [];
  for (const [index, r] of source.rows.entries()) {
    if (r.event !== "SPELL_CAST_SUCCESS") continue;
    const cast = { row: index + 1, recordedAt: r.t, spell: r.spell };
    if (december13.has(source.sha256) && r.spell === "Rapid Regeneration") {
      unsupported.push({ ...cast, passive: true, source: "Owner confirmed passive. Effect unknown." });
      continue;
    }
    const command = byName.get(r.spell.toLowerCase());
    if (!command) {
      unsupported.push(cast);
      continue;
    }
    const queue = command.id === "heroic_strike";
    const t = queue ? Math.max(0, r.t - 0.6) : r.t;
    presses.push({ ...cast, t, id: command.id, timing: queue ? "assumed queue" : "cast time proxy" });
  }
  presses.sort((a, b) => a.t - b.t);
  return { config, input, presses, unsupported, names };
}

export function simulate(engine, setup, seed, end, reportNeeded = true) {
  const session = new engine.Session(setup.input, seed, "manual");
  try {
    session.start();
    const initial = reportNeeded ? JSON.parse(session.snapshot()) : null;
    const events = [], attempts = [];
    let now = 0;
    function advance(until) {
      events.push(...JSON.parse(session.advance(until - now)));
      now = until;
    }
    for (const p of setup.presses) {
      if (p.t > end) break;
      advance(p.t);
      const result = JSON.parse(session.press(p.id));
      attempts.push({ ...p, attemptedAt: result.t, outcome: result.outcome, reason: result.reason ?? null });
    }
    advance(end);
    if (!reportNeeded) return { events, attempts };
    const report = JSON.parse(session.finish());
    advance(end);
    if (Math.abs(report.tally.seconds - end) > 1e-7) throw Error("Replay did not finish at its requested cutoff");
    return { events, attempts, report, initial };
  } finally {
    session.free();
  }
}

export function compareCasts({ attempts, events }, unsupported) {
  const statuses = attempts.map(a => ({ ...a, castAt: null }));
  for (const e of events) {
    if (e.kind !== "cast") continue;
    const candidate = statuses.findLast(a => a.id === e.command && a.outcome !== "denied"
      && a.attemptedAt <= e.t + 1e-8 && a.castAt === null);
    if (candidate) candidate.castAt = round(e.t, 6);
  }
  const missing = unsupported.map(r => ({ ...r, outcome: "unsupported", castAt: null }));
  return [...statuses, ...missing].sort((a, b) => a.row - b.row);
}

export function replayNotes(run, setup) {
  const casts = compareCasts(run, setup.unsupported);
  const { attempts } = run;
  return {
    replay: true,
    definition: "Mapped active casts are timing proxies. Heroic Strike gets a guessed input 600 ms before its recorded success. Exact keys and input times are unknown.",
    attribution: "Denials belong to the simulation. A queued command can remain uncast. Recorded failed casts have no failure reason and are never retried.",
    presses: attempts.length, outcomes: countBy(attempts, a => a.reason ? `${a.outcome}:${a.reason}` : a.outcome),
    unsupported: setup.unsupported, unmappedSpells: countBy(setup.unsupported, r => r.spell),
    denied: attempts.filter(a => a.outcome === "denied"), casts,
    actualSimulatedCasts: run.events.filter(e => e.kind === "cast").map(({ t, command, queued }) => ({ t, command, queued })),
  };
}
