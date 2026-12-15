import * as T from "three";
import { expect, it } from "vitest";
import type { SceneEvent } from "../../../contracts/scene";
import { animation } from "../scene/animation";
import { combatText } from "../scene/combatText";
import { impact, soundtrack, type Note } from "./score";

function hit(source: string, contactTime: number, hand: "main" | "off" = "main") {
  return { t: 3, kind: "damage", outcome: "hit", source, label: source, amount: 288, contactTime, hand } as const;
}

const cast = (command: string, contactTime: number) =>
  ({ kind: "cast", t: 3, command, queued: false, contactTime }) as const;

const aura = (name: string, contactTime: number, on: "target" | "self" = "target") =>
  ({ kind: "aura", change: "gain", t: 3, id: "buff_9", name, on, contactTime }) as const;

it("plays once on each number's first frame even when the two Whirlwind markers separate", () => {
  const markers = { contact: 0.19, contact_oh: 0.263, trail_start: 0.1 };
  const clips = { whirlwind: { markers, command: "whirlwind" } };
  const player = animation({
    warrior: {
      root: new T.Group(), bones: new Map(), sockets: {},
      clips: [new T.AnimationClip("whirlwind", 0.6, [new T.NumberKeyframeTrack(".position[x]", [0, 0.6], [0, 1])])],
    },
    assets: { manifest: { warriorClips: { path: "timing", clips } } },
  } as unknown as Parameters<typeof animation>[0]);
  const words = combatText();
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n), clips);
  const events = [cast("whirlwind", 11), hit("whirlwind_mh", 11), hit("whirlwind_oh", 11, "off")];
  const firstDraw = new Map<string, number>();
  for (let i = 0; i < 24; i++) {
    const time = 11 + i / 60;
    const frame = { dt: 1 / 60, time, events: i ? [] : events, snapshot: null, hudVisible: true, frozen: true };
    player.update(frame);
    score.update(frame, player.contacts);
    const seen = words(time, player.contacts).words.map((word) => {
      if (!firstDraw.has(word.hit.source)) firstDraw.set(word.hit.source, time);
      return [word.hit.source, firstDraw.get(word.hit.source), word.start];
    });
    const heard = log.filter((n) => n.event.kind === "damage").map((n) => [n.kind, n.startTime, n.contactTime]);
    expect(heard).toEqual(seen);
  }
  expect(log.map((n) => n.kind)).toEqual(["spin", "whirlwind_mh", "whirlwind_oh"]);
  expect(log[1].startTime).toBeCloseTo(11 + 8 / 60);
  expect(log[2].startTime).toBeCloseTo(11 + 12 / 60);
  for (const n of log) expect(n.startTime - n.contactTime).toBeLessThanOrEqual(0.017);
});

it("holds a future blow through frozen draws, answers the refusal now, and clears stale sounds on restart", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n));
  const frame = (time: number, events: SceneEvent[] = []) => score.update({ time, snapshot: null }, events);
  frame(2, [cast("bloodthirst", 2.12), hit("bloodthirst", 2.12),
    { kind: "denied", t: 22, command: "execute", reason: "rage", contactTime: 2.16 }]);
  frame(2);
  frame(2.1199);
  expect(log.map((n) => [n.startTime, n.kind])).toEqual([[2, "deny_rage"]]);
  frame(2.12, [hit("oh_white", 2.12, "off")]);
  frame(2.12);
  expect(log.map((n) => n.kind)).toEqual(["deny_rage", "bloodthirst", "oh_hit"]);
  frame(4, [hit("execute", 4.12)]);
  score.reset();
  frame(4.2);
  expect(log).toHaveLength(3);
});

it("distinguishes activation, tick, aura-only applications, items and stance duplicates", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n));
  score.update({ time: 10, snapshot: null }, [
    cast("rend", 10.12), aura("Rend", 10.12),
    cast("sunder_armor", 10.12), aura("Sunder Armor", 10.12),
    cast("battle_stance", 10.15), { t: 3, kind: "stance", to: "battle", rageLost: 2, contactTime: 10.15 },
    cast("use_4", 10.15), aura("Mighty Rage", 10, "self"),
    cast("use_5", 10.16), hit("explosive", 10.16),
  ]);
  expect(log.map((n) => n.kind)).toEqual(["potion", "fuse"]);
  score.update({ time: 10.12, snapshot: null }, []);
  score.update({ time: 10.15, snapshot: null }, []);
  score.update({ time: 10.16, snapshot: null }, []);
  score.update({ time: 11, snapshot: null }, [cast("use_1", 11)]);
  score.update({ time: 13, snapshot: null }, [
    { ...hit("rend", 13), outcome: "tick" }, { ...hit("deep_wounds", 13), outcome: "tick" },
  ]);
  expect(log.map((n) => n.kind)).toEqual(["potion", "fuse", "rend", "sunder_armor",
    "battle_stance", "explosive", "potion", "rend_tick", "deep_wounds"]);
});

it("announces queue, cap, threshold and collapse on edges, without canceling a released strike", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n));
  const snapshot = {
    t: 3, duration: 30, started: true, finished: false, rage: 100, heroicStrikeQueued: true,
    inExecute: true, swing: { main: { remaining: 1, total: 1 }, off: null },
  };
  score.update({ time: 7, snapshot }, []);
  score.update({ time: 7.01, snapshot }, []);
  snapshot.heroicStrikeQueued = false;
  score.update({ time: 8, snapshot }, [cast("heroic_strike", 8), hit("heroic_strike", 8)]);
  snapshot.heroicStrikeQueued = true;
  snapshot.rage = 50;
  score.update({ time: 8.1, snapshot }, []);
  snapshot.heroicStrikeQueued = false;
  score.update({ time: 8.2, snapshot }, []);
  for (const time of [8.3, 8.399, 8.4, 8.41, 8.93, 8.94, 10]) {
    snapshot.finished = time >= 8.4;
    score.update({ time, snapshot, endingStart: 8.4 }, []);
  }
  expect(log.map((n) => n.kind)).toEqual(["queue", "cap", "execute_phase", "heroic_strike", "queue", "cancel", "kill", "fall"]);
  expect(log.slice(-2).map((n) => n.startTime)).toEqual([8.4, 8.94]);
});

it.each(["glance", "empty", "miss", "late"] as const)(
  "waits for the first non-fighting draw and preserves the final contact with a %s ending", (ending) => {
    const log: Note[] = [];
    const score = soundtrack((n) => log.push(n));
    const pull = 118, previous = pull + 1786, end = pull + 1800;
    const previousTime = previous / 60;
    const late = ending === "late";
    const marker = late ? (end + 6) / 60 : previousTime;
    const last: SceneEvent = { ...hit("mh_white", marker),
      t: late ? 29.99 : 1786 / 60, outcome: ending === "miss" ? "miss" : late ? "hit" : "glance",
      amount: ending === "miss" ? 0 : 120 };
    const stale: SceneEvent = { t: 1786 / 60, kind: "phase", phase: "end", contactTime: previousTime };
    for (let draw = previous; draw <= end + 60; draw++) {
      const snapshot = {
        t: Math.min(30, (draw - pull) / 60), elapsed: Math.min(draw, end) / 60, started: true,
        finished: draw >= end, duration: 30, rage: 40, heroicStrikeQueued: false, inExecute: false,
        swing: { main: { remaining: 1, total: 1 }, off: null },
      };
      const frame = { time: draw / 60, snapshot, endingStart: marker };
      const events: SceneEvent[] = [];
      if (ending !== "empty" && draw === (late ? end : previous)) events.push(last);
      if (draw === previous || draw === end) events.push(stale);
      score.update(frame, events);
      score.update(frame, []);
      expect(log.filter((n) => n.kind === "kill")).toHaveLength(draw < end ? 0 : 1);
    }
    const strokes = log.filter((n) => n.event.kind === "damage");
    expect(strokes.map((n) => n.kind)).toEqual(ending === "empty" ? [] : [late ? "mh_hit" : "mh_" + ending]);
    if (strokes.length) expect(strokes[0].startTime).toBe(marker);
    const endingNotes = log.filter((n) => n.kind === "kill" || n.kind === "fall");
    expect(endingNotes.map((n) => n.kind)).toEqual(["kill", "fall"]);
    expect(endingNotes[0]).toMatchObject({ contactTime: end / 60, startTime: end / 60 });
    expect(endingNotes[1].contactTime).toBeCloseTo((end + 32) / 60);
    expect(endingNotes[1].startTime - endingNotes[1].contactTime).toBeLessThan(0.017);
  });

it("preserves avoided, proc and crit identities when the engine omits the hand", () => {
  const event = { ...hit("whirlwind_oh", 0), hand: undefined };
  expect(impact({ ...event, outcome: "dodge" })).toBe("oh_dodge");
  expect(impact({ ...event, outcome: "crit" })).toBe("whirlwind_oh_crit");
  expect(impact({ ...event, outcome: "miss", source: "bloodthirst" })).toBe("mh_miss");
  expect(impact(hit("windfury", 0))).toBe("windfury");
  expect(impact(hit("item_proc", 0))).toBe("item_proc");
  expect(impact({ ...hit("item_proc", 0), outcome: "tick" })).toBe("item_proc");
});

it("hears a new queue when the last one was consumed and immediately rearmed between frames", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n));
  const snapshot = {
    t: 3, duration: 30, started: true, finished: false, rage: 50, heroicStrikeQueued: true,
    inExecute: false, swing: { main: { remaining: 1, total: 1 }, off: null },
  };
  score.update({ time: 1, snapshot }, []);
  score.update({ time: 2, snapshot }, [hit("heroic_strike", 2)]);
  score.update({ time: 3, snapshot }, []);
  expect(log.map((n) => n.kind)).toEqual(["queue", "heroic_strike", "queue"]);
});

it("does not add a plain impact to a crit when fire sends cast and damage in consecutive draws", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n));
  const first = { time: 1, snapshot: null };
  score.update(first, [cast("bloodthirst", 1.12)]);
  score.update(first, [{ ...hit("bloodthirst", 1.12), outcome: "crit" }]);
  score.update({ time: 1.13, snapshot: null }, []);
  expect(log.map((n) => n.kind)).toEqual(["bloodthirst_crit"]);
});

it("does not confuse the aura-less Great Rage Potion with a racial when the use slots change", () => {
  const log: Note[] = [];
  const score = soundtrack((n) => log.push(n), { berserking: { command: "use_0" } });
  const snapshot = {
    t: 3, duration: 30, started: true, finished: false, rage: 20, heroicStrikeQueued: false,
    inExecute: false, swing: { main: { remaining: 1, total: 1 }, off: null },
  };
  score.update({ time: 0, snapshot }, [cast("use_0", 0), hit("mh_white", 0), aura("Flurry", 0, "self")]);
  score.update({ time: 1, snapshot }, [cast("use_1", 1.12), aura("Diamond Flask", 1, "self")]);
  score.update({ time: 1.15, snapshot }, []);
  expect(log.map((n) => n.kind)).toEqual(["potion", "mh_hit", "flurry", "trinket"]);
});
