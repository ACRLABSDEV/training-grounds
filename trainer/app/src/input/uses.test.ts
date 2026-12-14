import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Profile } from "../../../contracts/profile";
import * as wasm from "../../../engine-wasm/pkg/forever_trainer_engine.js";
import { createPractice } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { Results } from "../screens/Results";
import { capture } from "./binds";
import { resolveSlot } from "./macros";

wasm.initSync({ module: readFileSync("../engine-wasm/pkg/forever_trainer_engine_bg.wasm") });
const engine = wrap(wasm);
const imported: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
const practice = (profile = structuredClone(imported)) =>
  createPractice(engine, profile, false, scene, "?duration=30");

it("casts the owner's rage potion, racial and cursor dynamite through the physical keys", () => {
  const app = practice();
  expect(app.profile.slots[61]).toMatchObject({ type: "item", id: 5633, name: "Great Rage Potion" });
  expect(app.config.consumables.ragePotion).toBe("great");
  const target = new EventTarget();
  capture(app.active, app.pressKey, target as Window);
  app.start("manual", 43);
  app.fastForward(2);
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
  const app = practice();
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
  app.fastForward(2);
  const ctx = { stance: app.state().stance!, combat: true, equipped: app.equipped };
  const label = (slot: number) => resolveSlot(app.profile, app.profile.slots[slot], ctx).label;
  expect(label(52)).toBe("Linken's Boomerang");
  expect(label(53)).toBe("Blackhand's Breadth");
  expect(label(27)).toBe("Ez-Thro Dynamite II");
  app.pressKey("META-4");
  app.fastForward(25);
  for (const key of ["META-5", "0", "SHIFT-1", "ALT-3"]) app.pressKey(key);
  app.fastForward(3);
  const report = app.report()!;
  expect(report.inputLog.map((line) => line.split("  ")[1])).toEqual([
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
  const app = practice(profile);
  app.start("manual", 43);
  app.fastForward(2);
  for (const key of ["SHIFT-3", "SHIFT-8", "META-8", "ALT-3", "SHIFT-1"]) app.pressKey(key);
  app.fastForward(28);
  expect(app.report()!.inputLog.map((line) => line.split("  ")[1])).toEqual([
    "Goblin Sapper Charge · not modeled",
    "Thorium Grenade · not modeled",
    "Major Healing Potion · not modeled",
    "Great Rage Potion · cast",
    "SAF-T Clever Dynamite · cast",
  ]);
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
  expect(report.deniedByReason.not_modeled).toBe(4);
  expect(report.inputLog.at(-1)).toContain("Goblin Sapper Charge · cast");
  expect(report.tally.uses.find((u) => u.name === "Goblin Sapper Charge")?.count).toBe(1);
  expect(report.findings.some((f) => f.id.startsWith("unbound-"))).toBe(false);
});

it("reports a counted use with no bind even when the macro and its slot still exist", () => {
  const profile = structuredClone(imported);
  profile.binds = profile.binds.filter((b) => b.key !== "ALT-3");
  const app = practice(profile);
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

it("drinks the bar's Great potion in the 30 second script and its 500-fight expectation", () => {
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
  expect(report.expectation.iterations).toBe(500);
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

it("selects Mighty or none explicitly while keeping a genuine missing key visible", () => {
  const app = practice();
  const cfg = structuredClone(app.config);
  cfg.consumables.ragePotion = "mighty";
  app.setup.apply(cfg);
  app.start("autopilot", 43);
  app.fastForward(30);
  const report = app.report()!;
  for (const t of [report.tally, report.expectation.perFight]) {
    expect(t.uses.filter(u => u.name.endsWith("Rage Potion"))).toEqual([
      expect.objectContaining({ name: "Mighty Rage Potion", count: 1 }),
    ]);
  }
  expect(report.findings.filter(f => f.id.startsWith("unbound-")).map(f => f.id))
    .toEqual(["unbound-Mighty Rage Potion"]);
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
      expect(practice().config).toEqual(next);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
