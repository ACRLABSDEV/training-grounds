import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createPractice, useFrame } from "../controller";
import { actionKeys } from "../screens/compare";
import { Results } from "../screens/Results";
import { engine, imported } from "./combatFixture";
import { resolveSlot } from "./macros";
import { atPull } from "./movementFixture";
import { recordUnboundUses, supplies, unavailableUse } from "./uses";

const scene = {
  standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {},
  pick(x: number, y: number) {
    if (x === 100 && y === 100) return { target: false, ground: { x: 0, y: 0, z: 0 } };
  },
};
const practice = (profile = structuredClone(imported)) =>
  createPractice(atPull(engine), profile, false, scene, "?duration=30");

function withDynamite(profile = structuredClone(imported)) {
  const app = practice(profile);
  const config = structuredClone(app.config);
  config.consumables.dynamite = true;
  app.setup.apply(config);
  return app;
}

function aimAtDummy(app: ReturnType<typeof practice>) {
  const target = new EventTarget();
  app.attach(target as Window);
  target.dispatchEvent(Object.assign(new Event("mousemove"), { clientX: 100, clientY: 100 }));
  return target;
}

it("casts the owner's rage potion, racial and cursor dynamite through the physical keys", () => {
  const app = withDynamite();
  expect(app.profile.slots[61]).toMatchObject({ type: "item", id: 5633, name: "Great Rage Potion" });
  expect(app.config.consumables.ragePotion).toBe("great");
  app.start("manual", 43);
  app.fastForward(2);
  const target = aimAtDummy(app);
  const context = { stance: app.state().stance!, combat: true, equipped: app.equipped };
  const commands = engine.commands(app.config);
  const keys = [
    [{ code: "Digit1", shiftKey: true }, "Great Rage Potion", 120, 61],
    [{ code: "Digit0" }, "Berserking", 180, 106],
    [{ code: "Digit3", altKey: true }, "SAF-T Clever Dynamite", 60, 27],
  ] as const;
  for (const [event, name, cooldown, slot] of keys) {
    expect(resolveSlot(app.profile, app.profile.slots[slot], context).label).toBe(name);
    const command = commands.find((c) => c.name === name)!;
    target.dispatchEvent(Object.assign(new Event("keydown"), event));
    expect(app.state().commands![command.id].cooldown.remaining).toBe(cooldown);
  }
  app.fastForward(28);
  const report = app.report()!;
  expect(report.presses).toHaveLength(3);
  expect(report.tally.uses.find(u => u.name === "Mighty Rage Potion")?.count).toBe(0);
  expect(report.expectation.perFight.uses.map(u => u.name)).not.toContain("Mighty Rage Potion");
  expect(renderToStaticMarkup(createElement(Results, { app }))).not.toContain("Mighty Rage Potion");
  for (const [index, [, name]] of keys.entries()) {
    expect(report.inputLog[index]).toContain(name + " · cast");
    expect(report.presses[index]).toMatchObject({
      command: commands.find((c) => c.name === name)!.id,
      outcome: "cast",
    });
    expect(report.tally.uses.find((u) => u.name === name)?.count).toBe(1);
    expect(report.expectation.perFight.uses.find((u) => u.name === name)!.count).toBeGreaterThan(0);
  }
  expect(report.findings.some((f) => f.id.startsWith("unbound-"))).toBe(false);
});

it("follows /use 14 and 13 and the selected dynamite even when gear shifts the command IDs", () => {
  const app = withDynamite();
  const passive = structuredClone(app.config);
  passive.gear.find((g) => g.slot === "trinket1")!.id = 22321;
  passive.gear.find((g) => g.slot === "trinket2")!.id = 19289;
  app.setup.apply(passive);
  expect(app.lookup("13")).toBeUndefined();
  expect(app.lookup("14")).toBeUndefined();
  const originalPotion = app.lookup("Great Rage Potion")!.id;
  const config = structuredClone(app.config);
  config.gear.find((g) => g.slot === "trinket1")!.id = 13965;
  config.gear.find((g) => g.slot === "trinket2")!.id = 11905;
  config.consumables.dynamiteName = "Ez-Thro Dynamite II";
  config.consumables.dynamiteDamage = "[213.0,287.0]";
  app.setup.apply(config);
  expect(app.lookup("Great Rage Potion")!.id).not.toBe(originalPotion);
  app.start("manual", 43);
  expect(app.state().distance).toBeCloseTo(4.5);
  app.pressKey("META-4");
  expect(useFrame.getState().refusal).toMatchObject({
    reason: "out_of_range", detail: "Out of range · needs 8–30 yd",
  });
  app.pressKey("S");
  app.fastForward(2);
  app.releaseKey("S");
  expect(app.state().distance).toBeGreaterThan(8);
  expect(app.state().distance).toBeLessThan(30);
  aimAtDummy(app);
  const ctx = { stance: app.state().stance!, combat: true, equipped: app.equipped };
  const label = (slot: number) => resolveSlot(app.profile, app.profile.slots[slot], ctx).label;
  expect(label(52)).toBe("Linken's Boomerang");
  expect(label(53)).toBe("Blackhand's Breadth");
  expect(label(27)).toBe("Ez-Thro Dynamite II");
  app.pressKey("META-4");
  app.fastForward(2);
  const approach = (app.state().distance! - 4.5) / 7;
  app.pressKey("W");
  app.fastForward(approach);
  app.releaseKey("W");
  expect(app.state().distance).toBeCloseTo(4.5);
  app.fastForward(23 - approach);
  for (const key of ["META-5", "0", "SHIFT-1", "ALT-3"]) app.pressKey(key);
  app.fastForward(3);
  const report = app.report()!;
  expect(report.inputLog.map((line) => line.split("  ")[1])).toEqual([
    "Linken's Boomerang · Out of range · needs 8–30 yd",
    "Linken's Boomerang · cast",
    "Blackhand's Breadth · cast",
    "Berserking · cast",
    "Great Rage Potion · cast",
    "Ez-Thro Dynamite II · cast",
  ]);
  expect(report.tally.uses.map(u => [u.name, u.count]).sort()).toEqual([
    ["Berserking", 1],
    ["Blackhand's Breadth", 1],
    ["Ez-Thro Dynamite II", 1],
    ["Great Rage Potion", 1],
    ["Linken's Boomerang", 1],
    ["Mighty Rage Potion", 0],
  ]);
  expect(report.findings.some((f) => f.id.startsWith("unbound-"))).toBe(false);
});

it("follows moved buttons and keeps the sapper, grenade and healing potion distinct", () => {
  const profile = structuredClone(imported);
  const slots = profile.slots;
  [slots[61], slots[27]] = [slots[27], slots[61]];
  const app = withDynamite(profile);
  app.start("manual", 43);
  app.fastForward(2);
  aimAtDummy(app);
  for (const key of ["SHIFT-3", "SHIFT-8", "META-8", "ALT-3", "SHIFT-1"]) app.pressKey(key);
  app.fastForward(28);
  expect(app.report()!.inputLog.map((line) => line.split("  ")[1])).toEqual([
    "Goblin Sapper Charge · None in bags · choose in Setup",
    "Thorium Grenade · None in bags",
    "Major Healing Potion · None in bags",
    "Great Rage Potion · cast",
    "SAF-T Clever Dynamite · cast",
  ]);
});

it("refuses an unaimed cursor use without spending a charge or cooldown", () => {
  const profile = structuredClone(imported);
  profile.itemCounts!["SAF-T Clever Dynamite"] = 1;
  const app = withDynamite(profile);
  const id = app.lookup("SAF-T Clever Dynamite")!.id;
  app.start("manual", 43);
  app.fastForward(2);
  app.pressKey("ALT-3");
  expect(useFrame.getState().refusal).toMatchObject({
    command: id, reason: "unavailable", detail: "Point at the ground in the yard",
  });
  expect(app.profile.remainingItems?.["SAF-T Clever Dynamite"]).toBe(1);
  expect(app.state().commands![id].cooldown.remaining).toBe(0);
  aimAtDummy(app);
  app.pressKey("ALT-3");
  expect(app.profile.remainingItems?.["SAF-T Clever Dynamite"]).toBe(0);
  expect(app.state().commands![id].cooldown.remaining).toBe(60);
  app.pressKey("ALT-3");
  expect(useFrame.getState().refusal?.detail).toBe("None left in bags");
  app.back();
});

it("uses the sapper only when enabled and leaves disabled items unavailable", () => {
  const app = practice();
  const config = structuredClone(app.config);
  Object.assign(config.consumables, { dynamite: false, ragePotion: "none", sapper: true });
  app.setup.apply(config);
  app.start("manual", 43);
  app.fastForward(2);
  for (const key of ["SHIFT-1", "ALT-3", "SHIFT-8", "META-8", "SHIFT-3"]) app.pressKey(key);
  app.fastForward(28);
  const report = app.report()!;
  expect(report.deniedByReason.unavailable).toBe(4);
  expect(report.presses.slice(0, 4).map((p) => p.detail)).toEqual([
    "Disabled in Setup", "None in bags · choose in Setup", "None in bags", "None in bags",
  ]);
  expect(report.inputLog.at(-1)).toContain("Goblin Sapper Charge · cast");
  expect(report.tally.uses.find((u) => u.name === "Goblin Sapper Charge")?.count).toBe(1);
  expect(report.findings.some((f) => f.id.startsWith("unbound-"))).toBe(false);
});

it("counts successful uses once, retaining the saved bags on cooldown, retry and return to Setup", () => {
  const app = practice();
  const great = "Great Rage Potion";
  const original = app.profile.itemCounts;
  expect(original?.[great]).toBe(8);
  app.start("manual", 43);
  expect(app.profile.remainingItems).toBe(original);
  app.pressKey("SHIFT-1");
  const after = app.profile.remainingItems;
  expect(after?.[great]).toBe(7);
  expect(after).not.toBe(original);
  app.pressKey("SHIFT-1");
  expect(useFrame.getState().refusal?.reason).toBe("cooldown");
  expect(app.profile.remainingItems).toBe(after);
  app.start("manual", 43);
  expect(app.profile.remainingItems).toBe(original);
  app.pressKey("SHIFT-1");
  app.back();
  expect(app.profile.remainingItems).toBe(original);
  expect(original?.[great]).toBe(8);
});

it("keeps uncounted supplies unknown, honors explicit practice stock and restores snapshots", () => {
  const dynamite = "SAF-T Clever Dynamite";
  const great = "Great Rage Potion";
  const config = structuredClone(practice().config);
  const profile = structuredClone(imported);
  expect(config.consumables.dynamite).toBe(false);
  expect(unavailableUse(dynamite, config, profile)).toBe("None in bags · choose in Setup");
  config.consumables.dynamite = true;
  expect(unavailableUse(dynamite, config, profile)).toBeUndefined();
  expect(unavailableUse("Dense Dynamite", config, profile)).toBe("None in bags · choose in Setup");
  delete profile.itemCounts;
  expect(unavailableUse("Thorium Grenade", config, profile)).toBeUndefined();
  const unknown = supplies(profile);
  unknown.cast("Thorium Grenade");
  expect(unknown.counts).toBeUndefined();
  profile.itemCounts = { [great]: 1, [dynamite]: 0, "The Immovable Object": 1, Frostbite: 0 };
  const inventory = supplies(profile);
  inventory.cast("The Immovable Object");
  inventory.cast("Frostbite");
  inventory.cast(dynamite);
  expect(inventory.counts).toBe(profile.itemCounts);
  inventory.cast(great);
  const spent = inventory.counts;
  inventory.cast(great);
  expect(inventory.counts).toBe(spent);
  expect(spent?.[great]).toBe(0);
  expect(unavailableUse(great, config, { ...profile, remainingItems: spent })).toBe("None left in bags");
  inventory.reset();
  expect(inventory.counts?.[great]).toBe(1);
  inventory.restore(spent);
  expect(inventory.counts?.[great]).toBe(0);
});

it("logs each empty use in order without suppressing a later valid macro line", () => {
  const app = practice();
  app.start("manual", 43);
  app.fastForward(2);
  app.pressKey("SHIFT-1");
  app.pressKey("META-7");
  app.pressKey("ALT-9");
  expect(useFrame.getState().refusal).toMatchObject({ reason: "unavailable", detail: "None in bags" });
  expect(useFrame.getState().press).toMatchObject({
    key: "ALT-9", slot: 33, result: { command: "challenging_shout", outcome: "cast" },
  });
  app.fastForward(28);
  const report = app.report()!;
  expect(report.inputLog.map((line) => line.split("  ")[1])).toEqual([
    "Great Rage Potion · cast", "Major Healthstone · None in bags",
    "Whipper Root Tuber · None in bags", "Limited Invulnerability Potion · None in bags",
    "Challenging Shout · cast",
  ]);
  expect(report.presses.map((press) => press.outcome)).toEqual(["cast", "denied", "denied", "denied", "cast"]);
  expect(report.presses.slice(1, 4).every((p) => p.clientOnly)).toBe(true);
  expect(report.deniedByReason.unavailable).toBe(3);
  app.back();
});

it("reports a counted use with no bind even when the macro and its slot still exist", () => {
  const profile = structuredClone(imported);
  profile.binds = profile.binds.filter((b) => b.key !== "ALT-3");
  const app = withDynamite(profile);
  app.start("manual", 43);
  app.fastForward(2);
  app.pressKey("ALT-3");
  app.fastForward(28);
  const report = app.report()!;
  expect(report.presses).toHaveLength(0);
  const missing = report.findings.filter((f) => f.id.startsWith("unbound-"));
  expect(report.expectation.perFight.uses.filter(u => u.name.endsWith("Rage Potion"))).toEqual([
    expect.objectContaining({ name: "Great Rage Potion", count: 1 }),
  ]);
  expect(missing).toHaveLength(1);
  expect(missing[0].detail).toContain("The expectation includes SAF-T Clever Dynamite");
  expect(missing[0].evidence.expectedCasts).toBe(1);
  expect(app.profile.gaps.some((gap) => gap.id === missing[0].id)).toBe(true);
  expect(renderToStaticMarkup(createElement(Results, { app }))).toMatch(
    /no matching key[^<]*SAF-T Clever Dynamite/,
  );
  app.back();
  const config = structuredClone(app.config);
  config.consumables.dynamite = false;
  app.setup.apply(config);
  app.start("manual", 43);
  app.fastForward(30);
  expect(app.report()!.findings.some((f) => f.id === missing[0].id)).toBe(false);
  expect(app.profile.gaps.some((gap) => gap.id === missing[0].id)).toBe(false);
});

it("drinks the bar's Great potion in the 30 second script and its 5,000-fight expectation", () => {
  const app = practice();
  expect(imported.ragePotion).toBe("great");
  expect(imported.gaps.filter(g => g.id.startsWith("unbound-"))).toEqual([]);
  for (const id of ["repeat-heroic-strike", "replace-queued-attack", "stop-attack"]) {
    expect(imported.assumptions.some(note => note.id === id)).toBe(true);
    expect(imported.gaps.find(note => note.id === id)?.text).toMatch(/\?$/);
  }
  const great = app.lookup("Great Rage Potion")!;
  app.start("autopilot", 43);
  app.fastForward(30);
  const report = app.report()!;
  expect(report.tally.seconds).toBe(30);
  expect(report.expectation.iterations).toBe(5000);
  expect(report.expectation.seed).toBe(42);
  expect(report.config.consumables.ragePotion).toBe("great");
  expect(report.timeline?.lanes.find(l => l.command === great.id)?.casts).toHaveLength(1);
  for (const t of [report.tally, report.expectation.perFight]) {
    expect(t.uses.filter(u => u.name.endsWith("Rage Potion"))).toEqual([
      expect.objectContaining({ name: "Great Rage Potion", count: 1 }),
    ]);
  }
  expect(report.findings.filter(f => f.id.startsWith("unbound-"))).toEqual([]);
  const rendered = renderToStaticMarkup(createElement(Results, { app }));
  expect(rendered).toContain("Great Rage Potion");
  expect(rendered).not.toMatch(/Mighty Rage Potion|no matching key|has no key bind/);
});

it("keeps unbound Mighty hypothetical and runs both modes and their expectations with the bar's Great potion", () => {
  const app = practice();
  const cfg = structuredClone(app.config);
  cfg.consumables.ragePotion = "mighty";
  app.setup.apply(cfg);
  expect(app.setup.current.draft.consumables.ragePotion).toBe("mighty");
  expect(app.config.consumables.ragePotion).toBe("great");
  const hypothetical = app.setup.expectation(app.setup.current.draft).perFight.uses;
  expect(hypothetical.filter(u => u.name.endsWith("Rage Potion"))).toEqual([
    expect.objectContaining({ name: "Mighty Rage Potion", count: 1 }),
  ]);
  const keys = actionKeys(app.profile, app.lookup, app.equipped);
  expect(recordUnboundUses(structuredClone(imported), hypothetical, keys).map(f => f.id))
    .toEqual(["unbound-Mighty Rage Potion"]);
  app.start("autopilot", 43);
  app.fastForward(30);
  const report = app.report()!;
  expect(report.config.consumables.ragePotion).toBe("great");
  for (const t of [report.tally, report.expectation.perFight]) {
    expect(t.uses.filter(u => u.name.endsWith("Rage Potion"))).toEqual([
      expect.objectContaining({ name: "Great Rage Potion", count: 1 }),
    ]);
  }
  expect(report.findings.filter(f => f.id.startsWith("unbound-"))).toEqual([]);
  app.back();
  app.start("manual", 43);
  app.pressKey("SHIFT-1");
  expect(useFrame.getState().press).toMatchObject({
    slot: 61, key: "SHIFT-1", result: { command: app.lookup("Great Rage Potion")!.id, outcome: "cast" },
  });
  expect(app.profile.remainingItems?.["Great Rage Potion"]).toBe(7);
  expect(app.state().commands![app.lookup("Mighty Rage Potion")!.id].cooldown.remaining).toBe(120);
  app.fastForward(30);
  const manual = app.report()!;
  expect(manual.config.consumables.ragePotion).toBe("great");
  expect(manual.expectation).toEqual(report.expectation);
  expect(manual.tally.uses.find(u => u.name === "Great Rage Potion")?.count).toBe(1);
  expect(manual.tally.uses.find(u => u.name === "Mighty Rage Potion")?.count).toBe(0);
  app.back();
  const disabled = structuredClone(cfg);
  disabled.consumables.ragePotion = "none";
  app.setup.apply(disabled);
  expect(app.lookup("Great Rage Potion")).toBeUndefined();
  expect(app.lookup("Mighty Rage Potion")).toBeUndefined();
  app.start("autopilot", 43);
  app.fastForward(30);
  const without = app.report()!;
  for (const t of [without.tally, without.expectation.perFight])
    expect(t.uses.filter(u => u.name.endsWith("Rage Potion"))).toEqual([]);
  expect(without.findings.filter(f => f.id.startsWith("unbound-"))).toEqual([]);
});

it("migrates a saved potion switch and preserves unrelated settings and explicit queue choices", () => {
  const old = structuredClone(practice().config);
  old.session.queueWindowMs = 265;
  delete old.session.replaceQueuedAttack;
  delete old.session.stopCastingClearsQueue;
  delete old.session.repeatHeroicStrikeCancels;
  delete old.consumables.ragePotion;
  let saved = "";
  vi.stubGlobal("window", { localStorage: {
    getItem: () => saved,
    setItem: (_: string, value: string) => { saved = value; },
  } });
  try {
    for (const enabled of [false, true]) {
      old.consumables.mightyRagePotion = enabled;
      saved = JSON.stringify({ version: 1, config: old });
      const app = practice();
      expect(app.config.session).toMatchObject({
        queueWindowMs: 265, repeatHeroicStrikeCancels: false, replaceQueuedAttack: false,
        stopCastingClearsQueue: true,
      });
      expect(app.config.consumables.ragePotion).toBe(enabled ? "great" : "none");
      expect(app.config.consumables).not.toHaveProperty("mightyRagePotion");
      const next = structuredClone(app.config);
      next.consumables.ragePotion = "mighty";
      next.session.replaceQueuedAttack = true;
      next.session.stopCastingClearsQueue = false;
      app.setup.apply(next);
      const restored = practice();
      expect(restored.setup.current.draft).toEqual(next);
      expect(restored.config).toEqual({ ...next, consumables: { ...next.consumables, ragePotion: "great" } });
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
