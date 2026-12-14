import { existsSync, readFileSync } from "node:fs";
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
    expect((first.top - bounds.top) * 1117).toBeCloseTo(frame);
  }
});

it("waits for each absolute scene contact and only samples target health on positive contacts", () => {
  const advance = combatText();
  const at = (targetHealthPct: number) => ({ targetHealthPct, finished: false });
  const later = { ...swing, t: 42, contactTime: 3.25 };
  const earlier = { ...swing, outcome: "dodge", amount: 0, contactTime: 3.125 } as const;
  expect(advance(3, [later, earlier], at(0.3))).toMatchObject({ words: [], health: 1 });
  expect(advance(3.125, [], at(0.29))).toMatchObject({
    words: [{ face: { text: "DODGE" } }],
    health: 1,
  });
  expect(advance(3.24, [], at(0.28)).words).toHaveLength(1);
  const impact = advance(3.25, [], at(0.27));
  expect(impact.words.map((w) => w.face.text)).toEqual(["DODGE", "335"]);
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

it("takes the playback timestamp over raw damage and resets both visible and pending hits", () => {
  const visible = new Set<object>();
  const animation = { contacts: [] as SceneEvent[] };
  const container = { append: (node: object) => visible.add(node) };
  const screen = feedback({ animation, container } as unknown as EffectsSetup);
  const frame = (time: number, events: SceneEvent[] = []) =>
    screen.update({
      time,
      events,
      dt: 0.01,
      frozen: false,
      hudVisible: true,
      snapshot: { started: true, targetHealthPct: 0.75 } as SceneFrame["snapshot"],
    });
  vi.stubGlobal("document", {
    createElementNS: () => ({
      style: {},
      setAttribute() {},
      append() {},
      remove() {
        visible.delete(this);
      },
    }),
  });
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
    expect(useTargetHealth.getState().health).toBe(0.75);
    screen.reset();
    frame(2.25);
    expect(visible.size).toBe(0);
    expect(useTargetHealth.getState().health).toBe(1);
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
  expect(crit.text).toBe("335!");
  expect(lettering({ ...swing, outcome: "glance" }).italic).toBe(true);
  const avoids = (["miss", "dodge", "parry"] as const).map((outcome) =>
    lettering({ ...swing, amount: 0, outcome, hand: "off" }),
  );
  expect(avoids.map((word) => word.text)).toEqual(["MISS", "DODGE", "PARRY"]);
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

const pkg = process.cwd() + "/../engine-wasm/pkg/forever_trainer_engine";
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

it("lands opaque at peak, settles in five frames, never yields the centre to 45 and fades last", () => {
  const advance = combatText();
  const first = advance(0, [big]).words[0];
  expect(first.opacity).toBe(1);
  expect(first.scale).toBeGreaterThanOrEqual(1.2);
  expect(first.flash).toBe(1);
  expect(advance(0.08, []).words[0].scale).toBeGreaterThan(1);
  expect(advance(0.16, []).words[0]).toMatchObject({ scale: 1, flash: 0 });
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
