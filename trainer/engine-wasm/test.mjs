import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.argv[2] ?? process.env.TRAINER_TEST_ENGINE ?? process.env.TRAINER_WASM_DIR;
const moduleUrl = dir
  ? pathToFileURL(resolve(dir, "forever_trainer_engine.js"))
  : new URL("./pkg/forever_trainer_engine.js", import.meta.url);
const engine = await import(moduleUrl);
const binary = await readFile(new URL("forever_trainer_engine_bg.wasm", moduleUrl));
await engine.default({ module_or_path: binary });
const digest = createHash("sha256").update(binary).digest("hex");
assert.equal(engine.engine_abi(), 5);

const defaults = JSON.parse(engine.default_config("Troll"));
assert.equal(defaults.talents, "30303213002-050530045122100231");
assert.equal(defaults.encounter.duration, 180);
assert.deepEqual(defaults.encounter.events, []);
assert.equal(defaults.rotation.startingRage, 0);
assert.equal(defaults.session.prepullRage, true);
assert.equal(defaults.session.queueWindowMs, 400);
assert.equal(defaults.session.repeatHeroicStrikeCancels, false);
assert.equal(defaults.session.stopCastingClearsQueue, true);
assert.equal(defaults.session.replaceQueuedAttack, false);
assert.equal(defaults.consumables.ragePotion, "mighty");
const fields = JSON.parse(engine.describe_config());
assert.deepEqual(fields.find(f => f.path === "consumables.ragePotion").choices.map(c => c.value),
  ["none", "great", "mighty"]);
const paths = ["buffs", "debuffs", "consumables", "rotation", "encounter", "session"]
  .flatMap(group => Object.keys(defaults[group]).map(k => group + "." + k));
assert.deepEqual([...fields.map(f => f.path), "encounter.events", "session.prepullRage"].sort(), paths.sort());
for (const field of fields.filter(f => f.type === "choice")) {
  const [group, key] = field.path.split(".");
  assert.ok(field.choices.some(c => c.value === (defaults[group][key] ?? "")), field.path);
}
const catalog = JSON.parse(engine.catalog());
assert.ok(catalog.races.includes("Troll"));
for (const { id, enchant } of defaults.gear) {
  assert.ok(catalog.items.some(item => item.id === id));
  if (enchant) assert.ok(catalog.enchants.some(e => e.id === enchant));
}
defaults.encounter.duration = 30;
defaults.encounter.variation = 0;
const config = JSON.stringify(defaults);
for (const enabled of [true, false]) {
  const legacy = JSON.parse(config);
  delete legacy.encounter.events;
  delete legacy.session.prepullRage;
  delete legacy.consumables.ragePotion;
  legacy.consumables.mightyRagePotion = enabled;
  const uses = JSON.parse(engine.expectation(JSON.stringify(legacy), 5, 42)).perFight.uses;
  assert.deepEqual(uses.filter(u => u.name.endsWith("Rage Potion")).map(u => u.name),
    enabled ? ["Mighty Rage Potion"] : []);
}
const unknownPotion = JSON.parse(config);
unknownPotion.consumables.ragePotion = "unknown";
assert.throws(() => engine.commands(JSON.stringify(unknownPotion)), /Invalid config/);
const commands = JSON.parse(engine.commands(config));
assert.ok(commands.some(c => c.spellNames.includes("Berserking")));
assert.equal(new Set(commands.map(c => c.id)).size, commands.length);
const pummel = commands.find(c => c.id === "pummel");
assert.equal(pummel.rageCost, 10);
assert.equal(pummel.cooldown, 10);
assert.deepEqual(pummel.stances, ["berserker"]);
assert.equal(pummel.onGcd, true);
assert.equal(pummel.maxRange, 5);
assert.equal(commands.find(c => c.id === "whirlwind").maxRange, 8);
assert.equal(commands.find(c => c.id === "thorium_grenade").maxRange, 45);
for (const dash of ["charge", "intercept"]) {
  const c = commands.find(c => c.id === dash);
  assert.equal(c.minRange, 8);
  assert.equal(c.maxRange, 25);
}
assert.throws(() => new engine.Session(config, 1, "wrong"), /mode/);
assert.throws(() => engine.commands("{"), /config/);
assert.throws(() => engine.expectation(config, 0, 1), /iterations/);
const session = new engine.Session(config, 42, "autopilot");
const phases = [];
let total = 0;
let report;
try {
  assert.throws(() => session.advance(-1), /nonnegative/);
  session.start();
  for (let frame = 1; frame <= 1800; frame++) {
    for (const event of JSON.parse(session.advance(1 / 60))) {
      if (event.kind === "damage") total += event.amount;
      if (event.kind === "phase") phases.push([event.phase, event.t]);
    }
    if (frame % 60 === 0) {
      const snap = JSON.parse(session.snapshot());
      assert.equal(snap.t, frame / 60);
      assert.equal(snap.finished, frame === 1800);
      assert.equal(snap.inExecute, frame >= 1440);
      assert.equal(snap.damage, total);
    }
  }
  report = JSON.parse(session.finish());
} finally {
  session.free();
}
assert.deepEqual(phases, [["start", 0], ["execute", 24], ["end", 30]]);
assert.ok(total > 0);
assert.equal(report.tally.damage, total);
assert.deepEqual(report.config, defaults);
const expectation = JSON.parse(engine.expectation(config, 500, 42));
assert.deepEqual(expectation.config, report.config);
const prepared = fight(defaults, "autopilot", ({ advance }) => {
  assert.equal(advance(50).finished, true);
});
assert.deepEqual(prepared.report.config, expectation.config);
assert.equal(prepared.report.tally.dps, JSON.parse(engine.expectation(config, 1, 42)).dps.mean);
const { mean, sd, p10, p50, p90 } = expectation.dps;
assert.ok(mean > 0 && sd > 0 && p10 < p50 && p50 < p90);
assert.equal(expectation.iterations, 500);
assert.equal(expectation.perFight.seconds, 30);
const findings = JSON.parse(engine.analyze(JSON.stringify(prepared.report), JSON.stringify(expectation)));
assert.ok(findings.some(f => f.id === "idle"));
const ready = structuredClone(defaults);
ready.rotation.startingRage = 50;
const manual = new engine.Session(JSON.stringify(ready), 42, "manual");
try {
  assert.equal(JSON.parse(manual.snapshot()).rage, 50);
  manual.start();
  assert.ok(commands.some(c => c.id === manual.advise()));
  assert.equal(JSON.parse(manual.press("bloodthirst")).outcome, "cast");
  const locked = JSON.parse(manual.snapshot()).commands;
  assert.ok(!locked.whirlwind.queueable);
  assert.equal(locked.bloodthirst.reason, "gcd");
  assert.equal(locked.bloodthirst.underlyingReason, "cooldown");
  manual.advance(1.3);
  assert.equal(JSON.parse(manual.snapshot()).commands.whirlwind.queueable, true);
  assert.equal(JSON.parse(manual.press("whirlwind")).outcome, "queued");
  assert.ok(JSON.parse(manual.advance(0.25)).some(e => e.kind === "cast" && e.queued && e.t === 1.5));
  assert.equal(JSON.parse(manual.press("unknown")).reason, "not_modeled");
  assert.equal(JSON.parse(manual.finish()).deniedByReason.not_modeled, 1);
} finally {
  manual.free();
}
function fight(cfg, mode, exercise) {
  const session = new engine.Session(JSON.stringify(cfg), 42, mode);
  const events = [];
  try {
    const frame = () => JSON.parse(session.snapshot());
    const advance = seconds => {
      events.push(...JSON.parse(session.advance(seconds)));
      return frame();
    };
    exercise({
      events, frame, advance, start: () => session.start(),
      motionFrame: session.motion_frame && (() => JSON.parse(session.motion_frame())),
      press: command => JSON.parse(session.press(command)),
      pressAt: (command, x, z) => JSON.parse(session.press_at(command, x, z)),
      motion: input => session.motion(JSON.stringify({ forward: 0, strafe: 0, turn: 0, ...input })),
    });
    return { events, report: JSON.parse(session.finish()) };
  } finally {
    session.free();
  }
}

function actor(frame, id = "player") {
  const a = frame.actors.find(a => a.id === id);
  assert.ok(a, id);
  assert.deepEqual(a.auras, id === "player" ? frame.auras : frame.targetAuras);
  for (const field of [a.facing, a.turn, ...Object.values(a.position), ...Object.values(a.velocity)])
    assert.ok(Number.isFinite(field));
  return a;
}

function near(value, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(value - expected) <= tolerance, `${value} differs from ${expected}`);
}

const practice = structuredClone(defaults);
practice.useRacial = false;
practice.encounter.duration = 8;
practice.rotation.reaction = 0.25;
practice.encounter.events = [
  { kind: "marker", id: "quarter", trigger: { kind: "health", remaining: 0.25 } },
  { kind: "marker", id: "pull", trigger: { kind: "time", at: 0 } },
  { kind: "marker", id: "midair", trigger: { kind: "time", at: 0.125 } },
];
const raw = JSON.stringify(practice);
assert.ok(!JSON.parse(engine.commands(raw)).some(c => c.spellNames.includes("Berserking")));
const invalid = structuredClone(practice);
invalid.encounter.events[0].trigger.remaining = 1.01;
assert.throws(() => new engine.Session(JSON.stringify(invalid), 42, "manual"), /health/);
assert.throws(() => engine.expectation(JSON.stringify(invalid), 1, 42), /health/);

const live = fight(practice, "manual", ({ frame, motionFrame, motion, advance, press, events }) => {
  const initial = frame();
  assert.equal(initial.phase, "prepull");
  assert.equal(initial.rage, 0);
  assert.deepEqual(initial.areas, []);
  assert.deepEqual(initial.casts, []);
  assert.deepEqual(actor(initial, "target").position, { x: 0, y: 0, z: 0 });
  assert.deepEqual(actor(initial).position, { x: 0, y: 0, z: 15 });
  assert.equal(actor(initial).health, initial.playerHealth.current);
  assert.equal(actor(initial).maxHealth, initial.playerHealth.max);
  assert.throws(() => motion({ strafe: -2 }), /strafe/);
  assert.throws(() => motion({ facing: NaN }), /motion/);
  assert.throws(() => motion({ tilt: 1 }), /motion/);
  assert.deepEqual(frame(), initial);
  motion({ forward: 1 });
  const step = advance(0.25);
  if (motionFrame) {
    const { commands, ...pose } = step;
    assert.ok(Object.keys(commands).length);
    assert.deepEqual(motionFrame(), pose);
  }
  assert.equal(step.phase, "prepull");
  near(step.distance, 13.25);
  assert.equal(step.moving, true);
  motion({ forward: -1 });
  advance(1.75 / 4.5);
  motion({});
  near(frame().distance, 15);
  assert.equal(frame().moving, false);
  const prep = advance(1).elapsed;
  assert.equal(press("battle_stance").outcome, "cast");
  assert.equal(press("charge").outcome, "cast");
  const dash = advance(0.25);
  assert.equal(dash.phase, "fight");
  near(dash.elapsed, prep + 0.25);
  near(dash.t, 0.25);
  assert.equal(dash.travel.kind, "charge");
  assert.ok(actor(dash).velocity.z < 0);
  assert.ok(dash.distance < 15 && dash.distance > 4.5);
  near(actor(dash).position.z, dash.distance);
  assert.equal(events.some(e => e.kind === "damage"), false);
  near(events.find(e => e.kind === "stance").elapsed, prep);
  near(events.find(e => e.kind === "phase" && e.phase === "start").elapsed, prep);
  const contact = advance(0.26);
  assert.equal(contact.inMelee, true);
  near(actor(contact).position.z, 4.5);
  const impact = events.find(e => e.kind === "damage" && e.hand === "main");
  near(impact.t, 0.5);
  near(impact.elapsed, prep + 0.5);
  motion({ facing: Math.PI });
  assert.equal(frame().facingTarget, false);
  assert.equal(press("bloodthirst").reason, "wrong_facing");
  advance(0.25);
  motion({ facing: 0, strafe: 1, jump: true });
  const airborne = advance(0.2);
  assert.equal(airborne.airborne, true);
  assert.equal(actor(airborne).grounded, false);
  assert.ok(actor(airborne).position.x > 0 && actor(airborne).position.y > 0);
  const far = advance(0.8);
  assert.equal(far.airborne, false);
  assert.equal(far.inMelee, false);
  assert.equal(press("bloodthirst").reason, "out_of_range");
  motion({});
  const { x, z } = actor(far).position;
  assert.equal(advance(2).damage, far.damage);
  motion({ facing: Math.atan2(-x, z), forward: 1 });
  const back = advance(0.7);
  assert.equal(back.inMelee, true);
  assert.equal(back.facingTarget, true);
  motion({});
  const end = advance(10);
  assert.equal(end.finished, true);
  near(actor(end, "target").health, 0);
  assert.equal(end.damage, events.filter(e => e.kind === "damage").reduce((sum, e) => sum + e.amount, 0));
  assert.ok(events.every((event, i) => Number.isFinite(event.elapsed) &&
    (i === 0 || events[i - 1].elapsed <= event.elapsed + 1e-10)));
});
assert.deepEqual(live.report.config, practice);
assert.ok(live.report.timeline.movement.some(sample => sample.t < 0 && sample.input.forward === 1));
assert.ok(live.report.timeline.movement.some(sample => sample.t > 0 && sample.input.jump));
const turnAway = live.report.timeline.movement.find(sample => sample.input.facing === Math.PI);
const refused = live.report.presses.findIndex(p => p.reason === "wrong_facing");
near(turnAway.t, live.report.presses[refused].t);
assert.equal(turnAway.beforePress, live.report.timeline.prepPresses.length + refused);
assert.equal(live.report.timeline.movement.find(sample => sample.input.jump).beforePress,
  turnAway.beforePress + 1);
assert.ok(live.report.timeline.wrongFacing.some(span => span.end > span.start));
assert.ok(live.report.timeline.outOfRange.some(span => span.end - span.start > 2));
assert.equal(live.report.deniedByReason.wrong_facing, 1);
assert.equal(live.report.deniedByReason.out_of_range, 1);

const script = fight(practice, "autopilot", ({ motion, advance }) => {
  motion({ strafe: 1, jump: true });
  const end = advance(20);
  assert.equal(end.finished, true);
  near(actor(end).position.x, 0);
});
const sameFight = JSON.parse(engine.expectation(raw, 1, 42));
assert.deepEqual(sameFight.config, practice);
near(sameFight.dps.mean, script.report.tally.dps);
near(sameFight.perFight.damage, script.report.tally.damage);
for (const run of [live, script]) {
  const marks = run.events.filter(e => e.kind === "marker");
  assert.deepEqual(marks.map(e => [e.id, e.t, e.reactionAt]),
    [["pull", 0, 0.25], ["midair", 0.125, 0.375], ["quarter", 6, 6.25]]);
  for (const mark of marks) near(mark.elapsed, run.report.timeline.pullAt + mark.t);
  assert.ok(Array.isArray(JSON.parse(engine.analyze(JSON.stringify(run.report), JSON.stringify(sameFight)))));
}
const wrong = structuredClone(sameFight);
wrong.config.useRacial = true;
assert.throws(() => engine.analyze(JSON.stringify(live.report), JSON.stringify(wrong)), /racial/);
wrong.config.useRacial = false;
wrong.config.encounter.events = [];
assert.throws(() => engine.analyze(JSON.stringify(live.report), JSON.stringify(wrong)), /config|encounter/i);
for (const source of ["report", "expectation"]) {
  const report = { ...live.report, replay: source === "report" };
  const estimate = { ...sameFight, replay: source === "expectation" };
  const replay = JSON.parse(engine.analyze(JSON.stringify(report), JSON.stringify(estimate)));
  assert.deepEqual(replay.map(f => f.id), ["replay"]);
  assert.equal(replay[0].dpsGap, null);
}

for (const replace of [false, true]) {
  const prep = fight(ready, "manual", ({ press, advance }) => {
    assert.equal(press("berserker_rage").outcome, "cast");
    assert.equal(advance(1.25).commands.reckless_swings.queueable, true);
    assert.equal(press("reckless_swings").outcome, "queued");
    if (replace) assert.equal(press("battle_shout").outcome, "queued");
    assert.equal(advance(0.5).phase, "prepull");
    assert.equal(press("intercept").outcome, "cast");
    assert.equal(advance(1).phase, "fight");
  });
  const { prepPresses, prepCasts, pullAt } = prep.report.timeline;
  assert.equal(pullAt, 1.75);
  assert.equal(prepPresses.find(p => p.command === "reckless_swings").t, 1.25);
  const final = replace ? "battle_shout" : "reckless_swings";
  assert.deepEqual(prepCasts, [
    { t: 0, command: "berserker_rage", queued: false },
    { t: 1.5, command: final, queued: true },
  ]);
  assert.ok(prep.events.some(e => e.kind === "cast" && e.command === final && e.elapsed === 1.5 && e.queued));
  const used = prep.report.tally.utility.find(e => e.name === "Reckless Swings")?.count ?? 0;
  assert.equal(used, replace ? 0 : 1);
  const history = prep.report.timeline.history;
  if (history) {
    const queued = prepPresses.find(p => p.command === final);
    const action = history.find(row => row.id === queued.historyId);
    assert.equal(action.kind, "press");
    assert.equal(action.prep, true);
    assert.equal(action.command, final);
    assert.equal(action.outcome, "queued");
    near(action.t, -0.5);
    const resolved = history.filter(row => row.kind === "cast" && row.command === final);
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].parentId, action.id);
    near(resolved[0].t, -0.25);
    assert.equal(history.some(row => row.kind === "cast" && row.command === "reckless_swings"), !replace);
  }
}

fight(ready, "manual", ({ frame, press, advance, events }) => {
  assert.equal(press("equip_immovable_object").outcome, "cast");
  assert.equal(frame().equipment.shield, true);
  assert.equal(press("equip_frostbite").outcome, "cast");
  assert.equal(frame().equipment.shield, false);
  const hp = actor(frame()).health;
  assert.equal(press("reckless_swings").outcome, "cast");
  const hurt = advance(0);
  const loss = events.find(e => e.kind === "health" && e.source === "reckless_swings");
  assert.equal(loss.actorId, "player");
  near(loss.amount, -0.25 * hurt.playerHealth.base);
  near(hp + loss.amount, actor(hurt).health);
  assert.equal(loss.current, hurt.playerHealth.current);
  assert.equal(press("major_healthstone").outcome, "cast");
  const healed = advance(0);
  assert.ok(actor(healed).health > actor(hurt).health);
  const gain = events.find(e => e.kind === "health" && e.source === "major_healthstone");
  near(actor(hurt).health + gain.amount, actor(healed).health);
  assert.equal(gain.current, healed.playerHealth.current);
});

const kick = structuredClone(ready);
kick.session.startingDistance = 4;
fight(kick, "manual", ({ frame, press, advance }) => {
  assert.equal(press("pummel").outcome, "cast");
  near(frame().commands.pummel.cooldown.remaining, 10);
  near(frame().commands.shield_bash.cooldown.remaining, 10);
  near(frame().gcd.remaining, 1.5);
  advance(1.5);
  assert.equal(press("pummel").reason, "cooldown");
});

fight(kick, "manual", ({ frame, press, advance, motion, events }) => {
  advance(0);
  motion({ strafe: 1 });
  assert.equal(press("slam").reason, "moving");
  motion({});
  assert.equal(press("slam").outcome, "cast");
  const channel = advance(0.25);
  assert.deepEqual(channel.casts, [{
    id: "slam", actorId: "player", name: "Slam", start: 0, duration: 1.5, interruptible: false,
  }]);
  near(channel.castRemaining, 1.25);
  assert.deepEqual(advance(1.25).casts, []);
  near(frame().commands.slam.cooldown.remaining, 15);
  const windows = events.filter(e => e.cast?.id === "slam");
  assert.deepEqual(windows.map(e => [e.kind, e.t, e.elapsed]), [
    ["castStarted", 0, 0], ["castEnded", 1.5, 1.5],
  ]);
  assert.deepEqual(windows[0].cast, channel.casts[0]);
  assert.deepEqual(windows[1].cast, channel.casts[0]);
  assert.equal(windows[1].interruptedBy, undefined);
});

fight(kick, "manual", ({ press, advance, motion, events }) => {
  advance(0);
  assert.equal(press("slam").outcome, "cast");
  advance(0.125);
  motion({ forward: 1 });
  assert.deepEqual(advance(2).casts, []);
  const windows = events.filter(e => e.cast?.id === "slam");
  assert.deepEqual(windows.map(e => [e.kind, e.elapsed]), [
    ["castStarted", 0], ["castEnded", 0.125],
  ]);
  assert.equal(windows[1].interruptedBy, "movement");
});

fight(kick, "manual", ({ press, advance, events }) => {
  advance(0);
  assert.equal(press("slam").outcome, "cast");
  assert.deepEqual(advance(2).casts, []);
  assert.deepEqual(events.filter(e => e.cast?.id === "slam").map(e => [e.kind, e.elapsed]), [
    ["castStarted", 0], ["castEnded", 1.5],
  ]);
});

fight(kick, "manual", ({ start, frame, advance, motion, events }) => {
  start();
  near(actor(frame()).position.z, 4.5);
  motion({ forward: 1 });
  const center = advance(4.5 / 7);
  near(actor(center).position.z, 0);
  assert.equal(center.facingTarget, false);
  assert.equal(center.inFront, false);
  const beyond = advance(0.1);
  near(actor(beyond).position.z, -0.7);
  assert.equal(beyond.inFront, true);
  assert.equal(beyond.inMelee, true);
  assert.equal(beyond.facingTarget, false);
  motion({});
  const swings = () => events.filter(e => e.kind === "damage" && e.hand === "main").length;
  const before = swings();
  advance(3);
  assert.equal(swings(), before);
  motion({ facing: Math.PI });
  assert.equal(frame().facingTarget, true);
  assert.equal(frame().inFront, true);
  advance(3);
  assert.ok(swings() > before);
});

const ground = fight(kick, "manual", ({ frame, press, pressAt, advance }) => {
  const initial = advance(0.01);
  assert.throws(() => pressAt("thorium_grenade", NaN, 0), /finite/);
  assert.throws(() => pressAt("thorium_grenade", 0, Infinity), /finite/);
  assert.deepEqual(frame(), initial);
  assert.equal(pressAt("bloodthirst", 0, 0).reason, "unavailable");
  assert.equal(pressAt("thorium_grenade", 100, 0).reason, "out_of_range");
  const grenade = pressAt("thorium_grenade", 5, 1);
  assert.equal(grenade.outcome, "cast");
  assert.deepEqual(grenade.ground, { x: 5, z: 1 });
  assert.ok(advance(0.25).casts.some(c => c.id === "thorium_grenade"));
  assert.equal(advance(1).phase, "prepull");
  assert.equal(press("start_attack").outcome, "cast");
  assert.equal(advance(0.01).phase, "fight");
  assert.equal(pressAt("thorium_grenade", 0.2, -0.1).reason, "cooldown");
});
assert.deepEqual(ground.report.timeline.prepPresses.at(-1).ground, { x: 5, z: 1 });
assert.deepEqual(ground.report.presses.at(-1).ground, { x: 0.2, z: -0.1 });
assert.ok(ground.events.some(e => e.kind === "damage" && e.source === "thorium_grenade" &&
  e.amount === 0 && e.outcome === "miss"));

for (const start of [15, 100]) {
  const cfg = structuredClone(defaults);
  cfg.session.startingDistance = start;
  fight(cfg, "manual", ({ advance, events, frame, motion, press }) => {
    motion(start === 15 ? { strafe: 1 } : { forward: 1 });
    advance(start === 15 ? 0.31 : (start - 15) / 7);
    motion({});
    assert.equal(press("battle_stance").outcome, "cast");
    assert.equal(press("charge").outcome, "cast");
    const { travel, duration } = advance(0);
    const arrival = travel.start + travel.duration;
    const mainSwings = () => events.filter(e => e.kind === "damage" && e.source === "mh_white");
    for (let i = 0; i < Math.floor(travel.duration * 60) - 2; i++) advance(1 / 60);
    advance(arrival - 1 / 60 - frame().elapsed);
    assert.equal(mainSwings().length, 0);
    const reached = advance(arrival - frame().elapsed);
    assert.equal(reached.travel ?? null, null);
    assert.equal(mainSwings().length, 1);
    assert.equal(mainSwings()[0].t, travel.duration);
    assert.equal(mainSwings()[0].elapsed, arrival);
    advance(1 / 60);
    assert.equal(mainSwings().length, 1);
    assert.equal(advance(travel.start + duration - frame().elapsed).finished, true);
  });
}

console.log(`Engine ${engine.engine_version()} ABI ${engine.engine_abi()} | WASM ${digest} | 30s direct ${total.toFixed(1)} damage | script from preparation ${prepared.report.tally.dps.toFixed(2)} DPS | 500 fights mean ${mean.toFixed(2)} | ${findings.length} findings | manual ${live.report.timeline.movement.length} motion inputs | 3 markers | 8s script and estimate ${sameFight.dps.mean.toFixed(2)} DPS`);
