import { expect, it, vi } from "vitest";
import type { EffectsSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { feedback } from "./feedback";

it("writes only changed properties during a settled crit, rising swing and cost", () => {
  const writes: string[] = [];
  const create = vi.fn(() => ({
    style: new Proxy({}, {
      set(object, key, value) {
        writes.push(String(key));
        return Reflect.set(object, key, value);
      },
    }),
    dataset: {},
    setAttribute(key: string) {
      writes.push(key);
    },
    append() {},
    remove() {},
  }));
  vi.stubGlobal("document", { createElement: create, createElementNS: create });
  const animation = { contacts: [] as SceneEvent[] };
  const setup = { animation, container: { append() {} } } as unknown as EffectsSetup;
  const screen = feedback(setup);
  create.mockClear();
  const draw = (time: number, hudVisible = true) => {
    writes.length = 0;
    screen.update({
      time,
      events: animation.contacts,
      hudVisible,
      dt: 0,
      frozen: true,
      snapshot: null,
    } as SceneFrame);
    animation.contacts = [];
    return [...writes];
  };
  try {
    const hit = {
      kind: "damage",
      t: 0,
      contactTime: 0,
      source: "bloodthirst",
      label: "Bloodthirst",
      outcome: "crit",
      amount: 1104,
    } as const;
    animation.contacts = [
      hit,
      { ...hit, source: "oh_white", label: "Off-hand swing", hand: "off", outcome: "hit" },
      { kind: "health", actorId: "player", source: "bloodrage", t: 0, contactTime: 0,
        amount: -338, current: 7026, max: 7364 },
    ];
    expect(draw(0)).toContain("transform");
    expect(draw(0)).toEqual([]);
    expect(draw(0.05)).toEqual(expect.arrayContaining(["transform", "stroke-width", "fill", "opacity"]));
    draw(0.2);
    expect(draw(0.21)).toEqual(["translate", "translate"]);
    expect(draw(0.21, false)).toEqual(["visibility", "visibility", "visibility"]);
    expect(draw(0.21, false)).toEqual([]);
    expect(draw(0.21)).toEqual(["visibility", "visibility", "visibility"]);
    expect(draw(1)).toContain("opacity");
    expect(draw(1.5)).toEqual(["opacity"]);
    expect(draw(1.5)).toEqual([]);
    screen.reset();
    animation.contacts = [{ ...hit, outcome: "miss", amount: 0, contactTime: 2 }];
    draw(2);
    expect(create).not.toHaveBeenCalled();
  } finally {
    screen.reset();
    vi.unstubAllGlobals();
  }
});
