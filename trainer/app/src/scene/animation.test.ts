import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it, vi } from "vitest";
import type { CombatEvent, Snapshot } from "../../../contracts/engine";
import type { AnimationSetup, SceneFrame } from "../../../contracts/scene";
import { wrap } from "../engine/wasmEngine";
import { animation } from "./animation";

const beats: Record<string, number> = {
  idle_combat: 0,
  attack_mh: 0.2,
  attack_mh_2: 0.16,
  attack_oh: 0.18,
  heroic_strike: 0.19,
  whirlwind: 0.2,
  bloodthirst: 0.16,
  execute: 0.18,
  hamstring: 0.15,
  overpower: 0.16,
  sunder_armor: 0.16,
  rend: 0.16,
  battle_stance: 0.13,
  berserker_stance: 0.14,
  bloodrage: 0.12,
  berserking: 0.15,
  shout: 0.15,
  dynamite: 0.16,
  potion: 0.2,
  idle_combat_2: 0.4,
};

function fixture() {
  const root = new T.Group();
  const bones = new Map<string, T.Bone>();
  function bone(name: string) {
    const b = new T.Bone();
    b.name = name;
    root.add(b);
    bones.set(name, b);
    return b.position;
  }
  const main = bone("hand_r");
  const off = bone("forearm_twist_l");
  const body = bone("hips");
  const mace = new T.Group();
  mace.name = "mace";
  bones.get("hand_r")!.add(mace);
  const clips = Object.entries(beats).map(([name, contact], index) => {
    const tracks = [...bones.keys()].map(
      (joint) =>
        new T.VectorKeyframeTrack(
          joint + ".position",
          contact ? [0, contact, 2] : [0, 1, 2],
          contact ? [0, index, 1, 1, index, 1, 0, index, 1] : [0, 0, 1, -1, 0, 1, 0, 0, 1],
        ),
    );
    return new T.AnimationClip(name, 2, tracks);
  });
  const metadata = Object.fromEntries(
    Object.entries(beats).map(([name, contact]) => [name, { markers: { contact } }]),
  );
  const player = animation({
    warrior: { root, bones, clips, sockets: { hand_r: bones.get("hand_r") } },
    assets: {
      manifest: {
        warriorClips: {
          path: "test",
          clips: {
            ...metadata,
            potion: { ...metadata.potion, prop: { hideWeapon: [0.03, 0.7] } },
          },
        },
      },
    },
  } as unknown as AnimationSetup);
  let last = 0;
  function draw(time: number, events: CombatEvent[] = [], snapshot: Snapshot | null = null) {
    const frame: SceneFrame = {
      time,
      dt: time - last,
      events: events.map((e) => ({ ...e, contactTime: time })),
      snapshot,
      hudVisible: true,
      frozen: false,
    };
    player.update(frame);
    last = time;
    return player.contacts;
  }
  return { draw, main, off, body, player, mace };
}

function state(main: number, off: number, heroicStrikeQueued = false) {
  return {
    started: true,
    finished: false,
    heroicStrikeQueued,
    t: 1,
    swing: { main: { remaining: main, total: 1.3 }, off: { remaining: off, total: 1.3 } },
  } as Snapshot;
}

const cast = (command: string, t = 1): CombatEvent => ({ kind: "cast", command, t, queued: false });
const hit = (
  source: string,
  hand?: "main" | "off",
  t = 1,
): Extract<CombatEvent, { kind: "damage" }> => ({
  kind: "damage",
  source,
  hand,
  t,
  label: source,
  outcome: "hit",
  amount: 320,
});

it("prepares both arms independently and rephases a queued strike on haste without speeding the clip", () => {
  const { draw, main, off, body } = fixture();
  draw(7, [], state(0.19, 0.18, true));
  draw(7.08, [cast("bloodrage")], state(0.11, 0.1, true));
  expect(main.x).toBeCloseTo(0.08 / 0.19);
  expect(off.x).toBeCloseTo(0.08 / 0.18);
  const before = main.clone();
  draw(7.08, [], state(0.08, 0.073, true));
  expect(main.distanceTo(before)).toBeLessThan(1e-6);
  draw(7.14, [], state(0.02, 0.013, true));
  expect(main.x).toBeCloseTo(0.17 / 0.19);
  expect(off.x).toBeCloseTo(0.167 / 0.18);
  const events = draw(7.16, [
    cast("heroic_strike"),
    { ...hit("heroic_strike", "main"), outcome: "miss", amount: 0 },
    { ...hit("oh_white", "off"), outcome: "dodge", amount: 0 },
  ]);
  expect(events.map((e) => e.contactTime)).toEqual([7.16, 7.16, 7.16]);
  expect(main.distanceTo(new T.Vector3(1, 4, 1))).toBeLessThan(1e-6);
  expect(off.distanceTo(new T.Vector3(1, 3, 1))).toBeLessThan(1e-6);
  draw(7.34);
  expect(main.y).toBeGreaterThan(0);
  expect(main.y).toBeLessThan(4);
  draw(7.46);
  for (const joint of [main, off, body]) {
    expect(joint.y).toBe(0);
    expect(joint.x).toBeCloseTo(-0.54);
  }
});

it("answers the press immediately, groups both Whirlwind hands, and schedules exactly once", () => {
  const { draw, main, off } = fixture();
  draw(0);
  const contacts = draw(0.4, [
    cast("whirlwind"),
    hit("whirlwind_mh", "main"),
    hit("whirlwind_oh", "off"),
  ]);
  expect(main.y).toBeGreaterThan(0);
  expect(main.y).toBeLessThan(5);
  const when = contacts[0].contactTime;
  expect(when).toBeGreaterThan(0.4);
  expect(when).toBeLessThan(0.55);
  expect(contacts.map((e) => e.contactTime)).toEqual([when, when, when]);
  expect(draw(when - 1 / 60)).toHaveLength(0);
  expect(main.x).toBeLessThan(0.95);
  expect(draw(when)).toHaveLength(0);
  expect(main.x).toBeCloseTo(1);
  expect(off.x).toBeCloseTo(1);
  draw(when + 0.3);
  expect(main.y + off.y).toBe(0);
});

it("releases extra damage and target auras with the blow without replaying the swing", () => {
  const { draw, main } = fixture();
  const events = draw(2, [
    cast("bloodthirst"),
    hit("bloodthirst", "main"),
    hit("windfury", "main"),
    hit("extra_attack", "main"),
    hit("item_proc"),
    { kind: "aura", t: 1, on: "target", name: "Deep Wounds", id: "bleed", change: "refresh" },
  ]);
  const deadline = events[0].contactTime;
  expect(deadline).toBeGreaterThan(2);
  expect(events.every((e) => e.contactTime === deadline)).toBe(true);
  draw(deadline);
  expect(main.y).toBe(Object.keys(beats).indexOf("bloodthirst"));
  expect(main.x).toBeCloseTo(1);
});

it("keeps periodic damage, refused presses and aura noise out of the action layers", () => {
  const { draw, main } = fixture();
  const e = draw(9, [
    { kind: "denied", command: "execute", reason: "rage", t: 1 },
    { ...hit("rend"), outcome: "tick" },
    { kind: "aura", change: "gain", on: "self", id: "buff_0", name: "Flurry", t: 1 },
  ]);
  expect(e.every((event) => event.contactTime === 9)).toBe(true);
  expect(main.y).toBe(0);
  draw(9.1, [cast("battle_stance"), { kind: "stance", to: "battle", rageLost: 15, t: 1 }]);
  draw(9.2);
  expect(main.y).toBe(Object.keys(beats).indexOf("battle_stance"));
  draw(0);
  expect(main.y).toBe(0);
});

it("does not wind up either stopped hand even when a swing or an arrival is due", () => {
  const { draw, main, off } = fixture();
  const stopped = { ...state(0.1, 0.1), autoAttacking: false };
  draw(1, [], stopped);
  draw(1.08, [], { ...stopped, travel: { kind: "charge", start: 0, from: 15, to: 4.5, duration: 0.1 } });
  draw(1.16, [], { ...state(0, 0), autoAttacking: false });
  expect([main.y, off.y]).toEqual([0, 0]);
});

it("uses arrival for the opening swing and ignores parked timers before the pull", () => {
  for (const kind of ["walk", "charge", "intercept"] as const) {
    const { draw, main, off } = fixture();
    const ready: Snapshot = { ...state(0, 0), phase: "prepull", started: false, elapsed: 9 };
    draw(11, [], ready);
    draw(11.5, [], ready);
    expect([main.y, off.y]).toEqual([0, 0]);
    const traveling: Snapshot = {
      ...ready,
      started: kind !== "walk",
      travel: { kind, start: 9, from: 15, to: 4.5, duration: 0.5 },
    };
    draw(12, [cast(kind)], traveling);
    draw(12.06, [], { ...traveling, elapsed: 9.06 });
    expect(main.y).toBeGreaterThan(0);
    draw(12.3, [], { ...traveling, elapsed: 9.3 });
    draw(12.4, [], { ...traveling, elapsed: 9.4 });
    expect(main.x).toBeCloseTo(0.5);
    expect(off.y).toBe(0);
    const landed = draw(12.5, [hit("mh_white", "main")], state(1.3, 0.65));
    expect(landed[0].contactTime).toBe(12.5);
    expect(main.x).toBeCloseTo(1);
  }
});

it("follows the use effect when item slots move and restores the mace before a swing", () => {
  const { draw, player, mace } = fixture();
  draw(1, [
    cast("use_4"),
    { t: 1, kind: "aura", id: "buff", name: "Mighty Rage", change: "gain", on: "self" },
  ]);
  draw(1.06, [], state(0.19, 0.7));
  expect(mace.visible).toBe(false);
  draw(1.13, [], state(0.12, 0.63));
  expect(mace.visible).toBe(true);
  player.pose("potion", 0.2);
  expect(mace.visible).toBe(false);
  player.play("idle_combat");
  expect(mace.visible).toBe(true);
});

async function liveEngine() {
  const pkg = (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") + "/forever_trainer_engine";
  const wasm = await import(pkg + ".js");
  wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
  return wrap(wasm);
}

it.for([false, true])("observes both returning swings on their first legal frame, continuous steering %s", async (turn, context) => {
  const engine = await liveEngine();
  const config = engine.defaultConfig("troll");
  config.rotation.startingRage = 100;
  config.rotation.prepull = false;
  config.session.autoPrepull = false;
  config.session.startingDistance = turn ? 4.5 : 15;
  const session = engine.createSession(config, 42, "manual");
  try {
    if (!session.motion) return context.skip();
    const { draw, main, off } = fixture();
    if (turn) session.press("start_attack");
    else {
      session.press("battle_stance");
      session.press("charge");
    }
    let now = 0;
    function advance(seconds: number) {
      now += seconds;
      return draw(now, session.advance(seconds), session.snapshot());
    }
    advance(turn ? 0.15 : 0.5);
    session.motion({ facing: Math.PI, forward: 0, strafe: 0, turn: 0 });
    advance(4);
    if (turn) session.motion({ forward: 0, strafe: 0, turn: 1 });
    else session.motion({ facing: 0, forward: 0, strafe: 0, turn: 0 });
    const returned = advance(turn ? 0.5 : 0).filter(e => e.kind === "damage" &&
      (e.source === "mh_white" || e.source === "oh_white"));
    expect(returned).toHaveLength(2);
    for (const hit of returned) {
      expect(hit.t).toBeCloseTo(turn ? 4.65 : 4.5);
      expect(hit.contactTime).toBeCloseTo(hit.t);
    }
    expect(main.x).toBeCloseTo(1);
    expect(off.x).toBeCloseTo(1);
  } finally {
    session.dispose();
  }
});

async function record(seed: number, startingRage: number) {
  const engine = await liveEngine();
  const config = engine.defaultConfig("troll");
  config.rotation.startingRage = startingRage;
  config.encounter.duration = 24;
  config.encounter.variation = 0;
  config.gear.find((g) => g.slot === "mainHand")!.id = 14555;
  config.gear.find((g) => g.slot === "offHand")!.id = 13368;
  const session = engine.createSession(config, seed, "autopilot");
  const ready = session.snapshot();
  session.start();
  const frames = Array.from({ length: 1439 }, () => ({
    events: session.advance(1 / 60),
    snapshot: session.snapshot(),
  }));
  session.dispose();
  return { ready, frames };
}

it.each([[5, 50], [8, 0]])("replays high-haste WASM seed %i at %i rage with the contact pose on the damage frame and bounded weights", async (seed, startingRage) => {
  const { frames } = await record(seed, startingRage);
  const { draw, main, off, body } = fixture();
  const scheduled: { when: number; source: string; hand?: string }[] = [];
  const observed = new Set<string>();
  let swings = 0,
    specials = 0;
  for (const { events, snapshot } of frames) {
    const now = 40 + snapshot.t;
    const contacts = draw(now, events, snapshot);
    expect(contacts.length).toBe(events.length);
    for (const joint of [main, off, body]) {
      expect(joint.z).toBeCloseTo(1, 6);
      expect(joint.x).toBeLessThanOrEqual(1.000001);
      expect(joint.x).toBeGreaterThanOrEqual(-1);
    }
    for (const event of contacts) {
      if (event.kind !== "damage") continue;
      const { source, contactTime, hand } = event;
      if (["mh_white", "oh_white", "heroic_strike"].includes(source)) {
        swings++;
        expect(Math.abs(contactTime - event.t - 40)).toBeLessThanOrEqual(1 / 60 + 1e-8);
        expect((hand === "main" ? main : off).x, source + " at " + event.t).toBeCloseTo(1, 3);
        observed.add(source + ":" + event.outcome);
      } else if (source.startsWith("whirlwind") || (source in beats && event.outcome !== "tick")) {
        expect(contactTime - now).toBeGreaterThan(0);
        expect(contactTime - now).toBeLessThan(1 / 6);
        scheduled.push({ source, when: contactTime, hand });
      }
    }
    while (scheduled.length && scheduled[0].when <= now) {
      const { source, when, hand } = scheduled.shift()!;
      expect(now - when).toBeLessThanOrEqual(1 / 60 + 1e-8);
      const arm = hand === "off" ? off : main;
      expect(arm.x, source + " at " + now).toBeCloseTo(1, 1);
      specials++;
    }
  }
  expect(scheduled).toHaveLength(0);
  expect(swings).toBeGreaterThan(40);
  expect(specials).toBeGreaterThan(8);
  expect(observed).toContain("heroic_strike:dodge");
  expect(observed).toContain("oh_white:miss");
  expect(Math.min(...frames.map((f) => f.snapshot.swing.main.total))).toBeLessThan(0.9);
  draw(64.3);
  expect([main.y, off.y, body.y]).toEqual([0, 0, 0]);
});

for (const [rig, directory] of [["published", "../art/out"], ["staged", process.env.TRAINER_TEST_ART ?? "../art/next"]]) {
  const fragment = directory + "/manifest.d/clips.json";
  it.skipIf(!existsSync(fragment))(
    `keeps the ${rig} rig continuous and every track fully blended through overlapping spins`,
    async () => {
      const manifest = JSON.parse(readFileSync(fragment, "utf8")).assets;
      const bytes = readFileSync(directory + "/" + manifest.warriorClips.path);
      const { scene: root, animations } = await new GLTFLoader().parseAsync(
        Uint8Array.from(bytes).buffer,
        "",
      );
      const bones = new Map<string, T.Bone>();
      root.traverse((node) => {
        if (node instanceof T.Bone) bones.set(node.name, node);
      });
      expect(bones.size).toBeGreaterThan(60);
      const { ready, frames } = await record(5, 50);
      const actions = vi.spyOn(T.AnimationMixer.prototype, "clipAction");
      try {
        const hand_r = bones.get("hand_r")!,
          hand_l = bones.get("hand_l")!;
        hand_r.add(Object.assign(new T.Group(), { name: "mace" }));
        hand_l.add(Object.assign(new T.Group(), { name: "axe" }));
        const player = animation({
          assets: { manifest: { ...manifest, target: { path: "target.glb" } } },
          warrior: { root, bones, clips: animations, sockets: { hand_r, hand_l }, rig: {} },
        } as unknown as AnimationSetup);
        const previous = new Map<T.Bone, T.Quaternion>();
        let maxError = 0,
          maxStep = 0,
          overlaps = 0,
          spins = 0;
        for (let i = -179; i < frames.length; i++) {
          const { events, snapshot } = frames[i] ?? { events: [], snapshot: ready };
          const time = 3 + i / 60;
          player.update({
            time,
            dt: 1 / 60,
            snapshot,
            frozen: false,
            hudVisible: true,
            events: events.map((e) => ({ ...e, contactTime: time })),
          });
          const weights = new Map<string, number>();
          for (const result of actions.mock.results) {
            const action = result.value as T.AnimationAction;
            if (!action.isScheduled()) continue;
            const weight = action.getEffectiveWeight();
            const clip = action.getClip();
            if (weight > 0 && clip.name === "whirlwind") spins++;
            for (const track of clip.tracks) {
              const prior = weights.get(track.name) ?? 0;
              if (prior > 0 && weight > 0) overlaps++;
              weights.set(track.name, prior + weight);
            }
          }
          for (const total of weights.values()) maxError = Math.max(maxError, Math.abs(total - 1));
          for (const bone of bones.values()) {
            const last = previous.get(bone);
            if (last) maxStep = Math.max(maxStep, last.angleTo(bone.quaternion));
            previous.set(bone, bone.quaternion.clone());
          }
        }
        expect(overlaps).toBeGreaterThan(100);
        expect(spins).toBeGreaterThan(60);
        expect(maxError).toBeLessThan(1e-6);
        expect(T.MathUtils.radToDeg(maxStep)).toBeLessThan(60);
      } finally {
        actions.mockRestore();
      }
    },
  );
}
