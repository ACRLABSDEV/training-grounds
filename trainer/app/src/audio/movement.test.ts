import { expect, it } from "vitest";
import type { Footfall, SceneActor, SceneEvent, SceneWorld } from "../../../contracts/scene";
import { soundtrack, type Note } from "./score";

function rig() {
  const log: Note[] = [];
  const score = soundtrack((note) => log.push(note));
  const player: SceneActor = {
    id: "player", position: { x: 0, y: 0, z: 2 }, velocity: { x: 0, y: 0, z: 0 }, grounded: true, turn: 0, facing: 0,
  };
  const target: SceneActor = { ...player, id: "target", position: { x: 0, y: 0, z: 0 } };
  const world: SceneWorld = { actors: [target, player], player, target, areas: [], casts: [] };
  const snapshot = {
    t: 0, duration: 30, started: true, finished: false, rage: 30, heroicStrikeQueued: false,
    inExecute: false, swing: { main: { remaining: 1, total: 1 }, off: null }, inMelee: true,
    facingTarget: true, overpowerWindow: 0,
  };
  const step = (time: number, contacts: SceneEvent[] = [], feet: Footfall[] = []) => {
    snapshot.t = time;
    score.update({ time, world, snapshot }, contacts, feet);
  };
  return { log, score, world, snapshot, step, played: () => log.map((note) => note.kind) };
}

const foot = (gait: string, time: number, side: Footfall["side"] = "l") => ({ gait, time, side, strength: 0.84 });
const cast = (command: string, contactTime: number) =>
  ({ kind: "cast", t: contactTime, command, queued: false, contactTime }) as const;

it("moves a heel, scuff and planted foot to their authored draws and lets the airborne span breathe", () => {
  const { step, played, log } = rig();
  step(0.05, [], [foot("strafe_l", 0.045, "r")]);
  step(0.2, [], [foot("strafe_r", 0.2), foot("backpedal", 0.391), foot("jump", 0.401)]);
  expect(played()).toEqual(["scuff", "scuff"]);
  expect(log[0].pan).toBeLessThan(-0.2);
  expect(log[1].pan).toBeGreaterThan(0.2);
  for (let i = 13; i < 78; i++) step(i / 60);
  step(1.3, [], [foot("land", 1.296)]);
  expect(played()).toEqual(["scuff", "scuff", "heel", "jump", "land"]);
  expect(log.map((n) => n.startTime)).toEqual([0.05, 0.2, 24 / 60, 25 / 60, 1.3]);
});

it("sounds the dash once at launch and plants the foot on arrival, independent of a missed swing", () => {
  const { step, played } = rig();
  step(2, [cast("charge", 2), { kind: "phase", phase: "start", t: 0, contactTime: 2 }], [foot("charge", 2)]);
  step(2.35, [{ kind: "damage", source: "mh_white", amount: 0, label: "Swing", outcome: "miss", t: 0.35,
    contactTime: 2.35 }], [foot("arrive", 2.35)]);
  expect(played()).toEqual(["charge", "pull", "mh_miss", "arrive"]);
});

it("lands with one heavy left plant and follows the right boot only when it settles", () => {
  for (const gait of ["land", "arrive"]) {
    const { step, played, log } = rig();
    step(2, [], [foot(gait, 2)]);
    step(2.1, [], [{ ...foot(gait, 2.1, "r"), strength: 0.48 }]);
    expect(played()).toEqual([gait, "step"]);
    expect(log[1].gain).toBeLessThan(log[0].gain);
    expect(log[1].pan).toBeGreaterThan(0);
    step(3, [], [foot(gait, 3)]);
    step(3.2);
    expect(played()).toEqual([gait, "step", gait]);
  }
});

it("fades the rush at the engine's arrival stamp even when the first draw is already in flight", () => {
  const { log, score, snapshot } = rig();
  for (const duration of [0.16, 0.93]) {
    score.reset();
    const travel = { kind: "intercept", duration, from: 16, to: 4.5, start: 2.25 } as const;
    score.update({ time: 2.26, snapshot: { ...snapshot, travel, elapsed: 2.26 } }, [cast("intercept", 2.25)]);
    const rush = log.at(-1)!;
    expect(rush.kind).toBe("intercept");
    expect(rush.startTime + rush.span!).toBeCloseTo(2.25 + duration);
  }
});

it("points at the target after a turn and announces lost and restored reach just once per transition", () => {
  const { step, world, snapshot, played, log } = rig();
  step(0);
  world.player.facing = Math.PI / 2;
  snapshot.facingTarget = false;
  step(0.5);
  step(0.6);
  expect(log[0].pan).toBeLessThan(-0.5);
  world.player.facing = -Math.PI / 2;
  step(0.8, [{ kind: "denied", command: "bloodthirst", reason: "wrong_facing", t: 0.8, contactTime: 0.8 }]);
  expect(log[1].pan).toBeGreaterThan(0.5);
  snapshot.inMelee = false;
  snapshot.swing.main.remaining = 0.05;
  snapshot.facingTarget = true;
  step(1);
  step(1.3);
  snapshot.inMelee = true;
  step(1.6);
  expect(played()).toEqual(["facing_lost", "facing_lost", "melee_lost", "engaged", "trail_mh"]);
});

it("reserves the opening for the dodge contact that created an actual window, even on a delayed strike", () => {
  const { step, snapshot, played } = rig();
  const dodge = { kind: "damage", source: "bloodthirst", label: "Strike", amount: 0, outcome: "dodge",
    t: 2, contactTime: 2.12 } as const;
  snapshot.overpowerWindow = 5;
  step(2, [dodge]);
  step(2.1);
  expect(played()).toEqual([]);
  step(2.133);
  snapshot.overpowerWindow = 4.7;
  step(2.3);
  snapshot.overpowerWindow = 0;
  step(3, [{ ...dodge, t: 3, contactTime: 3 }]);
  expect(played()).toEqual(["mh_dodge", "opening", "mh_dodge"]);
});

it("reports the accepted buffered command apart from a swing queue and ignores marked retries", () => {
  const { step, snapshot, played, score } = rig();
  step(0);
  score.pressed({ t: 0, command: "charge", outcome: "cast" });
  score.pressed({ t: 0, command: "start_attack", outcome: "cast" });
  score.pressed({ t: 0, command: "heroic_strike", outcome: "queued" });
  snapshot.heroicStrikeQueued = true;
  step(0.1);
  const queued = { t: 0.1, command: "whirlwind", outcome: "queued" } as const;
  score.pressed(queued);
  score.pressed(queued);
  const denial = { kind: "denied", t: 0.2, contactTime: 0.2, command: "whirlwind", reason: "gcd" } as const;
  step(0.2, [{ ...denial, repeat: true }]);
  step(0.4, [denial]);
  expect(played()).toEqual(["press", "queue", "buffered", "deny_time"]);
});

const refused = (command: string, t: number, reason: "rage" | "gcd" | "cooldown" = "gcd") =>
  ({ kind: "denied", command, t, contactTime: t, reason }) as const;

it("voices one simultaneous warning and lets a continuous pair of blocked keys stay quiet", () => {
  const { step, log, played } = rig();
  for (let i = 0; i < 30; i++) {
    const t = i / 5;
    step(t, [refused("whirlwind", t)]);
    step(t, [refused("bloodthirst", t)]);
  }
  expect(played()).toEqual(["deny_time"]);
  expect(log[0]).toMatchObject({ startTime: 0, gain: 1 });
  step(6, [refused("whirlwind", 6, "rage"), refused("bloodthirst", 6)]);
  step(6.2, [refused("bloodthirst", 6.2, "cooldown")]);
  expect(played()).toEqual(["deny_time", "deny_rage", "deny_time"]);
});

it("rearms on a quiet gap, acceptance, queued release or reset without hiding an unrelated mistake", () => {
  const { step, log, score } = rig();
  step(0, [refused("whirlwind", 0)]);
  step(0.196, [refused("bloodthirst", 0.196)]);
  step(1, [refused("whirlwind", 1)]);
  step(2.2, [refused("whirlwind", 2.2)]);
  score.pressed({ command: "whirlwind", t: 2.2, outcome: "queued" });
  step(2.5, [refused("whirlwind", 2.5)]);
  step(2.7, [{ ...cast("whirlwind", 2.7), queued: true }]);
  step(2.9, [refused("whirlwind", 2.9)]);
  score.reset();
  step(3, [refused("whirlwind", 3)]);
  expect(log.filter((n) => n.kind === "deny_time").map((n) => [n.startTime, n.gain]))
    .toEqual([0, 0.196, 2.2, 2.5, 2.9, 3].map((time) => [time, 1]));
});

it("keeps actor and area indications local, distinct and edge triggered across a reset", () => {
  const { step, score, world, played, log } = rig();
  world.target.position.x = -3;
  world.areas = [{ id: "one", name: "Test", position: { x: 2, y: 0, z: 2 }, radius: 1, start: 0, duration: 2 }];
  world.casts = [{ actorId: "target", id: "one", name: "Test", start: 0, duration: 2, interruptible: true }];
  step(0);
  step(1, [{ kind: "marker", id: "new", t: 1, contactTime: 1, reactionAt: 1.25 }]);
  expect(log[0].pan).toBeLessThan(-0.3);
  expect(log[1].pan).toBeGreaterThan(0.5);
  score.reset();
  step(0);
  expect(played()).toEqual(["casting", "area", "marker", "casting", "area"]);
});

it("preserves ongoing casts and areas across the pull clock change and still hears a new use", () => {
  const { world, score, snapshot, played } = rig();
  function draw(elapsed: number, started: boolean, t: number, start: number) {
    world.casts = [{ actorId: "player", id: "use_0", name: "Use", start, duration: 2, interruptible: false }];
    world.areas = [{ id: "zone", name: "Test", position: world.target.position, radius: 1, start, duration: 2 }];
    score.update({ time: elapsed, world, snapshot: { ...snapshot, elapsed, started, t } }, []);
  }
  draw(3.1, false, 0, 3);
  draw(3.5, true, 0, -0.5);
  draw(3.7, true, 0.2, -0.5);
  expect(played()).toEqual(["casting", "area"]);
  draw(5.5, true, 2, 2);
  expect(played()).toEqual(["casting", "area", "casting", "area"]);
});

it("keeps exact event starts through same-frame endings and merges them with rebased active rows", () => {
  const { world, score, snapshot, played, log } = rig();
  world.target.position.x = -3;
  const cast = { actorId: "target", id: "short", name: "Test", start: 3, duration: 0.004, interruptible: true };
  const area = { id: "point", name: "Test", position: { x: 2, y: 0, z: 2 }, radius: 1, start: 3, duration: 0.004 };
  const at = (elapsed: number) => ({ t: elapsed, elapsed, contactTime: elapsed });
  const frame = { time: 3.013, world, snapshot: { ...snapshot, elapsed: 3.013, t: 3.013 } };
  const starts: SceneEvent[] = [
    { kind: "castStarted", cast, ...at(3) },
    { kind: "areaStarted", area, ...at(3) },
  ];
  score.update(frame, [...starts, { kind: "castEnded", cast, ...at(3.004) }, { kind: "areaEnded", area, ...at(3.004) }]);
  expect(played()).toEqual(["casting", "area"]);
  expect(log.map((n) => [n.contactTime, n.startTime])).toEqual([[3, 3.013], [3, 3.013]]);
  expect(log[0].pan).toBeLessThan(-0.3);
  expect(log[1].pan).toBeGreaterThan(0.5);
  score.reset();
  world.casts = [{ ...cast, start: -0.5, duration: 4 }];
  world.areas = [{ ...area, start: -0.5, duration: 4 }];
  const rebased = { time: 3.5, world, snapshot: { ...snapshot, elapsed: 3.5, t: 0 } };
  score.update(rebased, [
    { kind: "castStarted", cast: { ...cast, duration: 4 }, ...at(3) },
    { kind: "areaStarted", area: { ...area, duration: 4 }, ...at(3) },
  ]);
  score.update(rebased, []);
  expect(played()).toEqual(["casting", "area", "casting", "area"]);
  expect(log.slice(2).map((n) => n.event.kind)).toEqual(["castStarted", "areaStarted"]);
});

it("marks only confirmed interruptions, aligning the target cue to the blow and own cancellation to movement", () => {
  const { step, played, log } = rig();
  const cast = { actorId: "target", id: "one", name: "Test", start: 0, duration: 2, interruptible: true };
  const end = { kind: "castEnded", t: 1, contactTime: 1, cast } as const;
  step(1, [{ kind: "damage", source: "pummel", outcome: "hit", label: "Melee", amount: 43, t: 1, contactTime: 1.12 },
    { ...end, interruptedBy: "pummel" }]);
  expect(played()).toEqual([]);
  step(1.133);
  step(2, [{ ...end, t: 2, contactTime: 2, interruptedBy: "movement", cast: { ...cast, actorId: "player" } }]);
  expect(played()).toEqual(["pummel", "interrupt", "cast_stopped"]);
  expect(log.map((n) => n.contactTime)).toEqual([1.12, 1.12, 2]);
});

it("avoids false interrupts, duplicate defenses, and invented impacts on a missed utility strike", () => {
  const { step, played } = rig();
  const hit = { kind: "damage", outcome: "hit", label: "Melee", amount: 43, t: 1, contactTime: 1 } as const;
  step(1, [cast("pummel", 1), { ...hit, source: "pummel" }]);
  step(2, [cast("shield_bash", 2), { ...hit, t: 2, contactTime: 2, source: "shield_bash", outcome: "miss", amount: 0 }]);
  step(3, [cast("shield_wall", 3), { kind: "aura", on: "self", id: "shield_wall", name: "Shield Wall", change: "gain",
    t: 3, contactTime: 3 }]);
  const hp = { kind: "health", actorId: "player", source: "bloodrage", max: 4900, amount: -312,
    current: 3210, t: 4, contactTime: 4 } as const;
  step(4, [hp]);
  step(5, [{ ...hp, source: "regeneration", amount: 17 }, { ...hp, source: "major_healthstone", amount: 1040 }]);
  expect(played()).toEqual(["pummel", "mh_miss", "guard", "health_lost", "heal"]);
});
