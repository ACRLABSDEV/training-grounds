import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { Object3D, PerspectiveCamera, Vector3 } from "three";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import type { Profile } from "../../../contracts/profile";
import { wrap } from "../engine/wasmEngine";
import { createSetup } from "../setup/config";
import { box, layout, type Box } from "../hud/layout";
import { combatText, critImpact, lettering } from "./combatText";
import { feedback, targetSpace, useTargetHealth } from "./feedback";

const swing = {
  t: 1,
  contactTime: 0,
  kind: "damage",
  source: "mh_white",
  label: "Main-hand swing",
  amount: 335.1,
  outcome: "hit",
  hand: "main",
} as const;

it("appears at contact, fades in for three frames at final size, holds and fades for 18 frames", () => {
  const advance = combatText();
  const frames = Array.from({ length: 46 }, (_, i) =>
    advance(i / 30, i ? [] : [swing]).words.at(0),
  );
  expect(frames.filter(Boolean)).toHaveLength(45);
  expect(frames[0]!.opacity).toBeGreaterThan(0);
  expect(frames[0]!.opacity).toBeLessThan(frames[1]!.opacity);
  expect(frames[1]!.opacity).toBeLessThan(frames[2]!.opacity);
  expect(frames[2]!.opacity).toBeLessThan(1);
  for (const word of frames.slice(3, 28)) expect(word!.opacity).toBeCloseTo(1);
  expect(frames[28]!.opacity).toBeLessThan(1);
  for (let i = 28; i <= 44; i++) expect(frames[i]!.opacity).toBeLessThan(frames[i - 1]!.opacity);
  expect(frames[36]!.opacity).toBeCloseTo(0.707);
  expect(frames[44]!.opacity).toBeGreaterThan(0.2);
  expect(frames[45]).toBeUndefined();
  const first = frames[0]!.bounds;
  for (const [frame, word] of frames.slice(0, 45).entries()) {
    const { bounds, face } = word!;
    expect(face.size).toBe(36);
    expect(bounds.right - bounds.left).toBeCloseTo(first.right - first.left);
    expect(bounds.bottom - bounds.top).toBeCloseTo(first.bottom - first.top);
    expect((first.top - bounds.top) * 1117).toBeCloseTo(frame * 2);
  }
});

it("waits for each absolute scene contact and only samples target health on positive contacts", () => {
  const advance = combatText();
  const at = (targetHealthPct: number) => ({ targetHealthPct, finished: false });
  const later = { ...swing, t: 42, contactTime: 3.25 };
  const earlier = { ...swing, outcome: "dodge", amount: 0, contactTime: 3.125 } as const;
  expect(advance(3, [later, earlier], at(0.3))).toMatchObject({ words: [], health: 1 });
  expect(advance(3.125, [], at(0.29))).toMatchObject({
    words: [{ face: { text: "Dodge" } }],
    health: 1,
  });
  expect(advance(3.24, [], at(0.28)).words).toHaveLength(1);
  const impact = advance(3.25, [], at(0.27));
  expect(impact.words.map((w) => w.face.text)).toEqual(["Dodge", "335"]);
  expect(impact.health).toBe(0.27);
  expect(advance(3.25, [], at(0.27))).toEqual(impact);
  expect(advance(6, [], at(0.1))).toMatchObject({ words: [], health: 0.27 });
  expect(advance(6.8, [swing, { ...swing, contactTime: 7.1 }], at(0.01)).words).toHaveLength(1);
  expect(advance(7, [], { finished: true, targetHealthPct: 0 })).toMatchObject({
    words: [],
    health: 0,
  });
  expect(advance(8, []).words).toHaveLength(0);
});

it("uses engine contact live, preview contact offline and resets both visible and pending hits", () => {
  const visible = new Set<object>();
  const animation = { contacts: [] as SceneEvent[] };
  const container = { append: (node: object) => visible.add(node) };
  const frame = (time: number, events: SceneEvent[] = [], elapsed?: number) =>
    screen.update({
      time,
      events,
      dt: 0.01,
      frozen: false,
      hudVisible: true,
      snapshot: { started: true, targetHealthPct: 0.75, elapsed } as SceneFrame["snapshot"],
    });
  vi.stubGlobal("document", {
    createElement: () => ({ style: {} }),
    createElementNS: () => ({
      style: {},
      setAttribute() {},
      append() {},
      remove() {
        visible.delete(this);
      },
    }),
  });
  const screen = feedback({ animation, container } as unknown as EffectsSetup);
  try {
    animation.contacts = [
      { ...swing, contactTime: 2.15 },
      { ...swing, contactTime: 2.25 },
    ];
    frame(2, [swing]);
    animation.contacts = [];
    frame(2.14);
    expect(visible.size).toBe(0);
    expect(useTargetHealth.getState().health).toBe(1);
    frame(2.15);
    expect(visible.size).toBe(1);
    const [first] = visible;
    expect(useTargetHealth.getState().health).toBe(0.75);
    screen.reset();
    frame(2.25);
    expect(visible.size).toBe(0);
    expect(useTargetHealth.getState().health).toBe(1);
    const instant = { ...swing, elapsed: 3, contactTime: 3, source: "bloodthirst" };
    animation.contacts = [{ ...instant, contactTime: 3.12 }];
    frame(3, [instant], 3);
    expect(visible.size).toBe(1);
    expect([...visible][0]).toBe(first);
    expect(useTargetHealth.getState().health).toBe(0.75);
    animation.contacts = [];
    frame(3.12, [], 3.12);
    expect(visible.size).toBe(1);
  } finally {
    screen.reset();
    vi.unstubAllGlobals();
  }
});

it("distinguishes the hand independently of outcome and keeps avoidance labels unambiguous", () => {
  const main = lettering(swing);
  const special = lettering({ ...swing, source: "whirlwind_mh" });
  expect(main.color).not.toBe(special.color);
  expect(lettering({ ...swing, source: "whirlwind_oh", hand: "off" })).toMatchObject({
    off: true,
    color: special.color,
  });
  const crit = lettering({ ...swing, outcome: "crit" });
  expect(crit.size).toBeGreaterThan(main.size);
  expect(crit.weight).toBeGreaterThan(main.weight);
  expect(crit.text).toBe("335");
  expect(lettering({ ...swing, outcome: "glance" }).italic).toBe(true);
  const avoids = (["miss", "dodge", "parry"] as const).map((outcome) =>
    lettering({ ...swing, amount: 0, outcome, hand: "off" }),
  );
  expect(avoids.map((word) => word.text)).toEqual(["Miss", "Dodge", "Parry"]);
  expect(avoids.every((word) => word.off)).toBe(true);
  expect(new Set(avoids.map((word) => word.color)).size).toBe(3);
});

const { count, cues, ...panels } = layout;
const obstacles = [
  ...Object.values(panels),
  ...Object.values(cues),
  box(0.335, 0.665, 0.74, 0.797),
  box(0.433, 0.568, 0.338, 0.382),
];

function separation(a: Box, b: Box) {
  return Math.max(
    1728 * (a.left - b.right),
    1728 * (b.left - a.right),
    1117 * (a.top - b.bottom),
    1117 * (b.top - a.bottom),
  );
}

function clearance(words: { bounds: Box }[]) {
  let gap = Infinity;
  const boxes = [...obstacles];
  for (const { bounds } of words) {
    if (bounds.left < 0 || bounds.right > 1 || bounds.top < 0 || bounds.bottom > 1) return -1;
    for (const other of boxes) gap = Math.min(gap, separation(bounds, other));
    boxes.push(bounds);
  }
  return gap;
}

it("keeps the full boxes of simultaneous hits clear of every fighting panel", () => {
  const advance = combatText();
  advance(0, [swing]);
  const burst: SceneEvent[] = Array.from({ length: 18 }, (_, i) => ({
    ...swing,
    contactTime: 0.1,
    source: ["whirlwind_mh", "whirlwind_oh", "item_proc"][i % 3],
    hand: i % 3 === 1 ? "off" : "main",
    outcome: i % 2 ? "dodge" : "crit",
    amount: i % 2 ? 0 : 13568,
  }));
  for (let i = 0; i < 90; i++) {
    const { words } = advance(0.1 + i / 60, i ? [] : burst);
    expect(words.length).toBeGreaterThanOrEqual(18);
    expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
  }
});

const pkg = resolve(process.env.TRAINER_WASM_DIR ?? "../engine-wasm/pkg", "forever_trainer_engine");
const profilePath = "../profile/profile.json";
it.skipIf(!existsSync(pkg + "_bg.wasm") || !existsSync(profilePath))(
  "retains every hit through a fast dual-wield engine fight, including simultaneous procs",
  async () => {
    const wasm = await import(pkg + ".js");
    wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const engine = wrap(wasm);
    const profile: Profile = JSON.parse(readFileSync(profilePath, "utf8"));
    const config = createSetup(engine, profile, "?duration=60").current.config;
    config.gear.find((g) => g.slot === "mainHand")!.id = 17142;
    config.gear.find((g) => g.slot === "offHand")!.id = 14555;
    const session = engine.createSession(config, 20, "autopilot");
    session.start();
    const advance = combatText();
    const times: number[] = [];
    let fastest = Infinity,
      peak = 0,
      minGap = Infinity;
    for (let f = 1; f <= 1800; f++) {
      const time = f / 30;
      const events = session.advance(1 / 30).map((event) => ({ ...event, contactTime: time }));
      for (const event of events)
        if (event.kind === "damage") times.push(f + (event.outcome === "crit" ? 60 : 45));
      for (let i = times.length - 1; i >= 0; i--) if (times[i] <= f) times.splice(i, 1);
      fastest = Math.min(fastest, session.snapshot().swing.main.total);
      const { words } = advance(time, events);
      expect(words.length).toBe(times.length);
      peak = Math.max(peak, words.length);
      minGap = Math.min(minGap, clearance(words));
    }
    session.dispose();
    expect(fastest).toBeLessThan(0.75);
    expect(peak).toBeGreaterThanOrEqual(10);
    expect(minGap).toBeGreaterThanOrEqual(9.9);
  },
);

const big = { ...swing, amount: 1128, source: "execute", outcome: "crit" } as const;
const small = { ...swing, hand: "off", source: "oh_white", outcome: "crit", amount: 310 } as const;

it("grows from contact to a peak at 100 ms, settles at 200 ms, never yields the centre to 45 and fades last", () => {
  const advance = combatText();
  const first = advance(0, [big]).words[0];
  expect(first.opacity).toBeGreaterThan(0.5);
  expect(first.scale).toBeLessThan(1);
  const peak = advance(0.1, []).words[0];
  expect(peak).toMatchObject({ opacity: 1, flash: 1 });
  expect(peak.scale).toBeCloseTo(1.66);
  expect(advance(0.16, []).words[0].scale).toBeLessThan(peak.scale);
  expect(advance(0.2, []).words[0]).toMatchObject({ scale: 1, flash: 0 });
  for (let i = 7; i <= 49; i++) {
    const { words } = advance(i / 25, i === 7 ? [{ ...swing, source: "execute", amount: 45 }] : []);
    expect(words[0].bounds).toEqual(first.bounds);
    expect(words[0].opacity).toBeGreaterThan(0);
    if (i <= 35) expect(words[0].opacity).toBeCloseTo(1);
    if (i === 7) expect(words[0].face.size / words[1].face.size).toBeGreaterThan(1.5);
    if (i >= 45) expect(words).toHaveLength(1);
  }
  expect(advance(2, []).words).toHaveLength(0);
});

it("scales by amount, marks extra attacks and supplies the same crit timing to effects", () => {
  expect(lettering(big).size).toBeGreaterThan(lettering(small).size);
  expect(lettering(small).size).toBeGreaterThanOrEqual(
    1.5 * lettering({ ...small, outcome: "hit" }).size,
  );
  expect(lettering({ ...big, amount: 300 }).size).toBeLessThan(lettering(big).size);
  expect(lettering({ ...swing, amount: 45 }).size).toBeLessThan(
    lettering({ ...swing, amount: 900 }).size,
  );
  expect(
    ["item_proc", "windfury", "extra_attack"].map((source) => lettering({ ...swing, source }).tag),
  ).toEqual(["PROC", "WF", "+1"]);
  expect(critImpact({ ...big, contactTime: 3.14 })).toMatchObject({
    contactTime: 3.14,
    hand: "main",
  });
  expect(critImpact(big)!.strength).toBeGreaterThan(critImpact(small)!.strength);
  expect(critImpact(swing)).toBeUndefined();
});

it("reserves both centres through ten blows in 300 ms, including the largest entrance envelopes", () => {
  const stream = [big, swing, small, swing, swing, swing, swing, swing, swing, swing].map(
    (hit, i) => ({ ...hit, contactTime: i / 30 }),
  );
  const advance = combatText();
  const pinned = new Map<number, Box>();
  const lanes = new Map<number, number>();
  for (let i = 0; i < 64; i++) {
    const { words } = advance(i / 30, i ? [] : stream);
    if (i === 9) expect(words).toHaveLength(10);
    expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
    for (const w of words) {
      if (w.hit.outcome !== "crit") {
        expect(w.column).toBe(lanes.get(w.start) ?? w.column);
        lanes.set(w.start, w.column);
        continue;
      }
      expect(w.column).toBe(0);
      expect(w.bounds).toEqual(pinned.get(w.hit.amount) ?? w.bounds);
      pinned.set(w.hit.amount, w.bounds);
    }
  }
  expect(pinned.size).toBe(2);
});

it("keeps four simultaneous crits in the centre and holds each slot across expiry of an older one", () => {
  const advance = combatText();
  const hits = [1001, 2002, 3003, 4004].map((amount) => ({ ...big, amount }));
  const words = advance(0, hits).words;
  expect(words.map((w) => w.column)).toEqual([0, 0, 0, 0]);
  expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
  advance(2, [big]);
  const second = advance(2.2, [small]).words[1];
  expect(advance(4, [swing]).words[0].bounds).toEqual(second.bounds);
});

it("never advances without a valid contact and keeps the live edge still as the lost slice drains", () => {
  const advance = combatText();
  const at = (targetHealthPct: number) => ({ finished: false, targetHealthPct });
  expect(advance(0, [{ ...swing, contactTime: NaN }], at(0.9))).toMatchObject({
    words: [],
    health: 1,
    trail: 1,
    bite: 0,
  });
  const struck = advance(1, [big], at(0.89));
  expect(struck).toMatchObject({ health: 0.89, trail: 1 });
  expect(struck.bite).toBeGreaterThan(15);
  expect(advance(1.22, [], at(0.86)).trail).toBeCloseTo(1);
  const draining = advance(1.39, [], at(0.84));
  expect(draining.health).toBe(0.89);
  expect(draining.trail).toBeCloseTo(0.945);
  expect(advance(1.4, [swing], at(0.83)).trail).toBeGreaterThan(0.93);
  expect(advance(2, [], at(0.78))).toMatchObject({ health: 0.83, trail: 0.83, bite: 0 });
  expect(advance(2.1, [{ ...swing, amount: 45 }], at(0.77)).bite).toBeLessThan(5);
});

it.each([
  ["play", 28.94, 0.415, 0.3855, 1.55, 897],
  ["zoomed out", 39, 0.415, 0.3855, 1.55, 889],
  ["zoomed in", 0, 0, 0, 2.1, 864],
] as const)(
  "projects the numbers anchor at %s and clears the pad and translated plate",
  (_, distance, yaw, pitch, height, x) => {
    const camera = new PerspectiveCamera(54, 1728 / 1117, 0.08, 130);
    const focus = new Vector3(0, height, 2.32);
    camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(distance)
      .add(focus);
    if (distance) camera.lookAt(focus);
    camera.updateMatrixWorld();
    const at = (y: number, z: number) => {
      const node = new Object3D();
      node.position.set(0, y, z);
      return node;
    };
    const anchors = { numbers: at(4.95, 0.12), nameplate: at(4.55, 0), impact_c: at(1.81, 0.665) };
    const space = targetSpace({ camera, target: { anchors } } as EffectsSetup)!;
    expect(space.x).toBe(x);
    const pad = space.pad!;
    const four = combatText()(
      0,
      [big, small, { ...big, amount: 2002 }, { ...big, amount: 4004 }],
      undefined,
      space,
    );
    expect(four.words.map((w) => w.column)).toEqual([0, 0, 0, 0]);
    expect(clearance(four.words)).toBeGreaterThanOrEqual(9.9);
    const shield = box(pad.left / 1728, pad.right / 1728, pad.top / 1117, pad.bottom / 1117);
    const advance = combatText();
    const burst = [
      big,
      small,
      ...Array.from({ length: 8 }, (_, i) => ({ ...swing, amount: i + 42 })),
    ];
    for (let tick = 0; tick < 45; tick++) {
      const { words } = advance(tick / 30, tick ? [] : burst, undefined, space);
      expect(words).toHaveLength(10);
      expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
      for (const w of words) {
        expect(separation(w.bounds, shield)).toBeGreaterThanOrEqual(9.9);
        if (w.hit.outcome === "crit") expect((w.bounds.left + w.bounds.right) * 864).toBeCloseTo(x);
      }
    }
  },
);

it("reserves a pending crit before 398 lands and keeps the seven staggered numbers on their own paths", () => {
  const advance = combatText();
  const hits: [number, SceneEvent][] = [
    [0, { ...big, amount: 1042, contactTime: 0.12 }],
    [0, { ...small, amount: 521, contactTime: 0.24 }],
    [3, { ...swing, amount: 398, contactTime: 0.05 }],
    [6, { ...swing, amount: 204, hand: "off", contactTime: 0.1 }],
    [9, { ...swing, amount: 441, source: "windfury", contactTime: 0.15 }],
    [12, { ...swing, amount: 166, source: "item_proc", contactTime: 0.2 }],
    [15, { ...swing, amount: 131, outcome: "tick", source: "deep_wounds", contactTime: 0.25 }],
  ];
  const first = new Map<number, Box>();
  for (let frame = 0; frame <= 135; frame++) {
    const at = hits.filter(([f]) => f === frame).map(([, hit]) => hit);
    const { words } = advance(frame / 60, at);
    if (frame === 3) expect(words).toMatchObject([{ column: -1, hit: { amount: 398 } }]);
    if (frame === 35) expect(words).toHaveLength(7);
    if (frame === 135) expect(words).toHaveLength(0);
    expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
    for (const { hit, bounds } of words) {
      const before = first.get(hit.amount);
      if (before) {
        expect(bounds.left).toBe(before.left);
        if (hit.outcome === "crit") expect(bounds).toEqual(before);
        else expect((before.top - bounds.top) * 1117).toBeCloseTo(1);
      }
      first.set(hit.amount, bounds);
    }
  }
  expect(first.size).toBe(7);
});

it("keeps two older hits in place when an unannounced Execute lands over their lane", () => {
  const advance = combatText();
  const older = advance(0, [swing, { ...swing, amount: 487, source: "heroic_strike" }]).words;
  const { words } = advance(1 / 60, [{ ...big, amount: 2876 }]);
  expect(words).toHaveLength(3);
  expect(words[2].column).toBe(0);
  expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
  for (const [index, word] of older.entries()) {
    expect(words[index].bounds.left).toBe(word.bounds.left);
    expect((word.bounds.top - words[index].bounds.top) * 1117).toBeCloseTo(1);
  }
});

it("follows the projected target at bounded speed and never animates while the scene is frozen", () => {
  const advance = combatText();
  const hits = [big, swing, small, { ...swing, hand: "off" as const }];
  let before = advance(0, hits).words;
  for (let i = 1; i < 90; i++) {
    const next = { x: i < 45 ? 1400 : 200, bottom: i < 45 ? 280 : 367 };
    expect(advance((i - 1) / 60, [], null, next).words).toEqual(before);
    const { words } = advance(i / 60, [], null, next);
    expect(words).toHaveLength(4);
    expect(clearance(words)).toBeGreaterThanOrEqual(9.9);
    for (const [j, word] of words.entries()) {
      const b = before[j];
      const dx = (word.bounds.left - b.bounds.left) * 1728;
      const dy = (word.bounds.top - b.bounds.top) * 1117;
      expect(word.column).toBe(b.column);
      expect(Math.hypot(dx, dy)).toBeLessThan(8);
    }
    before = words;
  }
});

it("skips already expired contacts and ages partial lives exactly after a long engine step", () => {
  const advance = combatText();
  const at = { finished: false, targetHealthPct: 0.8 };
  const fresh = { ...big, elapsed: 4.88, contactTime: 5 };
  advance(4.88, [fresh], at);
  const batch = advance(6.7, [{ ...swing, elapsed: 4.97, contactTime: 4.97 }], at);
  expect(batch.words).toHaveLength(1);
  expect(batch.words[0].opacity).toBeCloseTo(0.707);
  expect(batch).toMatchObject({ health: 0.8, bite: 0, trail: 0.8 });
  expect(advance(7, []).words).toHaveLength(0);
});

it("keeps target contact independent of the player, then silently resyncs on movement, execute and the ending", () => {
  const advance = combatText();
  const at = (t: number, health: number, inMelee = true) => ({
    t,
    finished: false,
    inMelee,
    inExecute: health <= 20,
    targetHealthPct: 1,
    actors: (["player", "target"] as const).map((id) => ({
      id,
      name: id,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      grounded: true,
      turn: 0,
      facing: 0,
      health: id === "player" ? 25 : health,
      maxHealth: 100,
      auras: [],
    })),
  });
  expect(advance(1, [swing], at(1, 91)).health).toBe(0.91);
  expect(advance(2, [], at(2, 82)).health).toBe(0.91);
  expect(advance(3, [], at(3, 73, false))).toMatchObject({ health: 0.73, bite: 0, trail: 0.73 });
  expect(advance(8, [swing], at(8, 24)).health).toBe(0.24);
  expect(advance(8.8, [], at(8.8, 20))).toMatchObject({ health: 0.2, bite: 0, trail: 0.2 });
  expect(advance(9, [], at(9, 18)).health).toBe(0.2);
  expect(advance(11, [], at(11, 0))).toMatchObject({ health: 0, bite: 0, trail: 0 });
});

it("labels bleed ticks and reserves green for healing", () => {
  const bleed = lettering({ ...swing, source: "deep_wounds", outcome: "tick" });
  expect(bleed.tag).toBe("BLEED");
  expect(bleed.color).not.toBe("#86ffbd");
  expect(lettering({ ...swing, source: "rend", outcome: "tick" }).tag).toBe("BLEED");
  expect(lettering({ ...swing, source: "item_proc", outcome: "tick" }).tag).toBe("TICK");
});

it("keeps a settled crit and a glancing off-hand clear of the crest through a held zoom", () => {
  const camera = new PerspectiveCamera(54, 1728 / 1117, 0.08, 130);
  const focus = new Vector3(0, 1.55, 2.32);
  const root = new Object3D();
  const pin = (y: number, z: number) => {
    const anchor = new Object3D();
    anchor.position.set(0, y, z);
    root.add(anchor);
    return anchor;
  };
  const anchors = { numbers: pin(4.95, 0.12), nameplate: pin(4.55, 0), impact_c: pin(1.81, 0.665) };
  const setup = { camera, target: { root, anchors } } as unknown as EffectsSetup;
  const advance = combatText();
  const yaw = 0.415;
  const pitch = 0.3855;
  const eye = new Vector3(
    Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
  );
  let distance = 28.94;
  let requested = distance;
  let previous: Box[] = [];
  for (let f = 0; f < 130; f++) {
    if (f % 5 === 0 && f >= 10)
      requested = (requested + 4) * Math.exp(f < 70 ? -0.105 : 0.105) - 4;
    distance = requested + (distance - requested) * Math.exp(-19 / 60);
    camera.position.copy(focus).addScaledVector(eye, distance);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    const space = targetSpace(setup)!;
    const b = space.plate!;
    const plate = box(b.left / 1728, b.right / 1728, b.top / 1117, b.bottom / 1117);
    const hits = [big, { ...swing, hand: "off" as const, outcome: "glance" as const }];
    const { words } = advance(f / 60, f ? [] : hits, undefined, space);
    expect(words.length).toBe(f < 90 ? 2 : f < 120 ? 1 : 0);
    for (const [index, { bounds }] of words.entries()) {
      expect(separation(bounds, plate), "zoom frame " + f).toBeGreaterThanOrEqual(9.9);
      const old = previous[index];
      if (old)
        expect(Math.hypot((bounds.left - old.left) * 1728, (bounds.top - old.top) * 1117))
          .toBeLessThan(8);
    }
    previous = words.map((w) => w.bounds);
  }
});

it("keeps both Whirlwind hands and the next Bloodthirst near the health bar under six other hits", () => {
  const advance = combatText();
  const at = { finished: false, actors: [], targetHealthPct: 0.8 };
  const plate = box(749, 982, 425.85, 475);
  const prompt = box(530 / 1728, 740 / 1728, 456 / 1117, 490 / 1117);
  const space = { x: 896, bottom: 367, plate };
  const crowd = [small, swing, big, swing, small, swing].map((hit, i) => ({
    ...hit, contactTime: 0.72 + i * 0.05, amount: 171 + i,
  }));
  const series: SceneEvent[] = ["whirlwind", "bloodthirst", "whirlwind"].flatMap((command, i) => {
    const t = 1 + i * 1.5;
    const contactTime = t + 0.12;
    const pair = command === "whirlwind";
    return [
      { kind: "cast", command, t, contactTime, queued: i === 1 } as const,
      { ...big, t, contactTime, source: pair ? "whirlwind_mh" : command },
      ...(pair ? [{ ...small, t, contactTime, source: "whirlwind_oh" }] : []),
    ];
  });
  let prior = new Map<SceneEvent, Box>();
  const first = new Map<SceneEvent, number>();
  for (let f = 0; f < 370; f++) {
    const now = f / 60;
    const events = f === 0 ? crowd : series.filter((e) => e.t === now);
    const { words } = advance(now, events, at, space);
    if (f === 70) expect(words).toHaveLength(8);
    const boxes = [prompt, box(749 / 1728, 982 / 1728, 425.85 / 1117, 475 / 1117)];
    for (const { hit, bounds } of words) {
      if (!first.has(hit)) first.set(hit, now);
      const old = prior.get(hit);
      if (old)
        expect(Math.hypot((bounds.left - old.left) * 1728, (bounds.top - old.top) * 1117))
          .toBeLessThan(8);
      for (const other of boxes) expect(separation(bounds, other)).toBeGreaterThan(9.9);
      boxes.push(bounds);
      if (!series.includes(hit) || now - hit.contactTime > 0.25) continue;
      const x = (bounds.left + bounds.right) * 864 - 883.64;
      const y = (bounds.top + bounds.bottom) * 558.5 - 467.94;
      expect(Math.hypot(x, y)).toBeLessThan(150);
    }
    prior = new Map(words.map(({ hit, bounds }) => [hit, bounds]));
  }
  expect(first.size).toBe(11);
  for (const [hit, born] of first) {
    expect(born).toBeGreaterThanOrEqual(hit.contactTime);
    expect(born - hit.contactTime).toBeLessThan(1 / 60);
  }
});

it.each(["crit", "miss", "dodge", "hit"] as const)(
  "keeps a %s and the other Whirlwind hand close to both projected bar centers during an orbit",
  (outcome) => {
    const advance = combatText();
    const at = { finished: false, actors: [], targetHealthPct: 0.82 };
    const camera = new PerspectiveCamera(73, 1728 / 1117, 0.08, 130);
    const root = new Object3D();
    const pin = (height: number, z: number) => {
      const anchor = new Object3D();
      anchor.position.set(0, height, z);
      root.add(anchor);
      return anchor;
    };
    const anchors = { numbers: pin(4.95, 0.12), nameplate: pin(4.55, 0), impact_c: pin(1.85, 0.66) };
    const setup = { camera, target: { root, anchors } } as unknown as EffectsSetup;
    const focus = new Vector3(0, 2.19, 2.32);
    const atCue = { t: 1, contactTime: 1.12, elapsed: 1 };
    const hits: SceneEvent[] = [
      { ...atCue, kind: "cast", command: "whirlwind", queued: false },
      { ...big, ...atCue, source: "whirlwind_mh", outcome },
      { ...small, ...atCue, source: "whirlwind_oh" },
    ];
    const crowd = [small, swing, small, swing, swing, swing].map((hit, i) => ({
      ...hit, elapsed: 0.72 + i * 0.05, contactTime: 0.72 + i * 0.05, amount: 171 + i,
    }));
    const prior = new Map<SceneEvent, Box>();
    let observed = 0;
    for (let f = 0; f < 190; f++) {
      const time = f / 60;
      const yaw = -0.68 * Math.sin(time * 2);
      const pitch = 0.81 + 0.09 * Math.sin(time * 3);
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .multiplyScalar(21.82).add(focus);
      camera.lookAt(focus);
      camera.updateMatrixWorld();
      const space = targetSpace(setup)!;
      const plate = space.plate!;
      const { words } = advance(time, f === 60 ? hits : f === 40 ? crowd : [], at, space);
      if (f === 70) expect(words).toHaveLength(8);
      const boxes = [
        box(plate.left / 1728, plate.right / 1728, plate.top / 1117, plate.bottom / 1117),
        layout.buffs,
      ];
      for (const { hit, bounds } of words) {
        for (const other of boxes) expect(separation(bounds, other), "frame " + f).toBeGreaterThan(9.9);
        boxes.push(bounds);
        const old = prior.get(hit);
        if (old)
          expect(Math.hypot((bounds.left - old.left) * 1728, (bounds.top - old.top) * 1117))
            .toBeLessThan(8);
        prior.set(hit, bounds);
        if (!hits.includes(hit) || time - hit.contactTime > 0.25) continue;
        observed++;
        const x = (bounds.left + bounds.right) * 864 - plate.right;
        const y = (bounds.top + bounds.bottom) * 558.5 - plate.bottom;
        expect(Math.hypot(x + 98.36, y + 7.06)).toBeLessThan(150);
        expect(Math.hypot(x + 85.54, y + 12.85)).toBeLessThan(150);
      }
    }
    expect(observed).toBe(30);
  },
);

it("uses the extra HUD rows when a seventh debuff and fifteenth buff appear", () => {
  const camera = new PerspectiveCamera(73, 1728 / 1117, 0.08, 130);
  camera.position.set(0, 11, 16);
  camera.lookAt(0, 1.8, 0);
  camera.updateMatrixWorld();
  const anchor = (y: number) => {
    const node = new Object3D();
    node.position.y = y;
    return node;
  };
  const anchors = { numbers: anchor(4.95), nameplate: anchor(4.55), impact_c: anchor(1.85) };
  const setup = { camera, target: { anchors } } as EffectsSetup;
  const first = targetSpace(setup)!;
  const second = targetSpace(setup, {
    auras: Array(15),
    targetAuras: Array(7),
  } as SceneFrame["snapshot"])!;
  expect(first.plate!.top - second.plate!.top).toBeCloseTo(0.018 * 1117);
  expect(second.buffs!.bottom).toBeCloseTo((layout.buffs.bottom + 0.038) * 1117);
  const words = combatText()(0, [big, small, swing], { finished: false, targetHealthPct: 1, actors: [] }, second).words;
  for (const b of [second.plate!, second.buffs!])
    for (const word of words)
      expect(separation(word.bounds, box(b.left / 1728, b.right / 1728, b.top / 1117, b.bottom / 1117)))
        .toBeGreaterThan(9.9);
});

it("does not show a whole skipped phase as one strike on a 22-second seek", () => {
  const advance = combatText();
  const at = (t: number) => ({ finished: false, targetHealthPct: 1 - t / 30, t, actors: [] });
  advance(2.82, [{ ...swing, contactTime: 2.82 }], at(2.82));
  const latest = { ...swing, elapsed: 24.7, contactTime: 24.7, amount: 100 };
  const old = { ...big, elapsed: 5, contactTime: 5, amount: 2000 };
  const frame = advance(24.82, [old, latest], at(24.82));
  expect(frame.words.map((w) => w.hit.amount)).toEqual([100]);
  expect(frame.health).toBeCloseTo(1 - 24.82 / 30);
  expect(frame.trail).toBe(frame.health);
  expect(frame.bite).toBeCloseTo(4.2);
  const next = advance(24.83, [{ ...latest, elapsed: 24.83, contactTime: 24.83 }], at(24.83));
  expect(next.trail).toBeCloseTo(frame.health);
  expect(next.health).toBeLessThan(next.trail);
});

it.each([1.804, 2.32, 2.58])("clears the crest while zooming through a landed crit at %sm", (distance) => {
  const camera = new PerspectiveCamera(73, 1728 / 1117, 0.08, 130);
  const root = new Object3D();
  const anchor = (y: number, z: number) => {
    const node = new Object3D();
    node.position.set(0, y, z);
    root.add(node);
    return node;
  };
  const anchors = { numbers: anchor(4.95, 0.12), nameplate: anchor(4.55, 0), impact_c: anchor(1.85, 0.66) };
  const setup = { camera, target: { root, anchors } } as unknown as EffectsSetup;
  const eye = new Vector3(0, Math.sin(0.81), Math.cos(0.81));
  const advance = combatText();
  const height = 2.686635;
  const scale = height / 2.12;
  let zoom = 8.12 * height;
  let requested = zoom;
  const snapshot = { actors: [], finished: false, targetHealthPct: 0.9 };
  const hits: SceneEvent[] = [
    { kind: "cast", command: "bloodthirst", queued: false, t: 1, contactTime: 0 },
    { ...big, source: "bloodthirst" },
    { ...swing, outcome: "glance", hand: "off" },
  ];
  const last = new Map<SceneEvent, Box>();
  for (let i = 0; i < 120; i++) {
    if (i >= 10 && i % 5 === 0)
      requested = (requested + 4) * Math.exp(i < 70 ? -0.105 : 0.105) - 4;
    zoom = requested + (zoom - requested) * Math.exp(-19 / 60);
    const f = Math.min(1, zoom / (4 * scale));
    const focus = new Vector3(0, 1.84 * scale + (0.815 * height - 1.84 * scale) * f * f * (3 - 2 * f), distance);
    camera.position.copy(focus).addScaledVector(eye, zoom);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    const space = targetSpace(setup)!;
    const b = space.plate;
    const { words } = advance(i / 60, i ? [] : hits, snapshot, space);
    expect(words).toHaveLength(i < 90 ? 2 : 1);
    const boxes: Box[] = [layout.buffs];
    if (b) boxes.push(box(b.left / 1728, b.right / 1728, b.top / 1117, b.bottom / 1117));
    for (const { hit, bounds } of words) {
      for (const box of boxes) expect(separation(bounds, box), "zoom " + i).toBeGreaterThan(9.9);
      const old = last.get(hit);
      if (old)
        expect(Math.hypot((bounds.left - old.left) * 1728, (bounds.top - old.top) * 1117))
          .toBeLessThan(8);
      last.set(hit, bounds);
      boxes.push(bounds);
    }
  }
});

it("keeps a fresh strike and six previous outcomes clear of the standing range warning", () => {
  const space = { x: 864, bottom: 367, plate: box(716, 950, 395, 444) };
  const alert = box(800 / 1728, 928 / 1728, 141 / 1117, 166 / 1117);
  const snapshot = { finished: false, inMelee: false, actors: [], targetHealthPct: 0.9 };
  const advance = combatText();
  const hits: SceneEvent[] = [
    { kind: "cast", command: "whirlwind", queued: true, t: 1, contactTime: 0.12 },
    { ...big, source: "whirlwind_mh", contactTime: 0.12 },
    small, { ...small }, swing, { ...swing }, { ...swing, hand: "off" }, { ...swing, source: "item_proc" },
  ];
  for (let i = 0; i < 88; i++) {
    const { words } = advance(i / 60, i ? [] : hits, snapshot, space);
    if (i >= 8) expect(words.length).toBe(7);
    for (const word of words) expect(separation(word.bounds, alert)).toBeGreaterThan(9.9);
  }
});

it("leaves the range warning clear when retreating under a lingering off-hand crit", () => {
  const advance = combatText();
  const alert = box(800 / 1728, 928 / 1728, 141 / 1117, 166 / 1117);
  const first: SceneEvent[] = [
    { kind: "cast", command: "bloodthirst", queued: false, t: 1, contactTime: 0 },
    { ...big, source: "bloodthirst", amount: 1104 },
  ];
  const off = { ...small, contactTime: 1.9, amount: 416 };
  let last: Box | undefined;
  for (let i = 0; i < 234; i++) {
    const retreat = Math.max(0, Math.min(1, (i - 208) / 20));
    const y = 475 - retreat * 51;
    const space = { x: 842, bottom: 367, plate: box(716, 950, y - 49, y) };
    const snapshot = { finished: false, inMelee: i < 222, actors: [], targetHealthPct: 0.7 };
    const events = i === 0 ? first : i === 114 ? [off] : [];
    const { words } = advance(i / 60, events, snapshot, space);
    if (i < 114) continue;
    const bounds = words.find((w) => w.hit === off)!.bounds;
    if (last) {
      expect(bounds.left).toBe(last.left);
      expect(Math.abs(bounds.top - last.top) * 1117).toBeLessThan(8);
    }
    if (i < 120) expect(separation(bounds, words[0]!.bounds)).toBeGreaterThan(9.9);
    if (!snapshot.inMelee) expect(separation(bounds, alert)).toBeGreaterThan(9.9);
    last = bounds;
  }
});
