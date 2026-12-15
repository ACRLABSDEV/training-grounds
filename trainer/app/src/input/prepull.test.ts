import { expect, it, vi } from "vitest";
import type { CombatEvent } from "../../../contracts/engine";
import { createPractice, useFrame } from "../controller";
import { practiceGear } from "../setup/config";
import { capture } from "./binds";
import { engine, imported } from "./combatFixture";

function practice(mode: "manual" | "autopilot" = "manual", automatic?: boolean, seed = 42, gear?: "planned") {
  const events: CombatEvent[] = [];
  const scene = { standIn: true, noGL: true, show(e: CombatEvent) { events.push(e); }, frame() {}, zoom() {}, home() {} };
  const app = createPractice(engine, structuredClone(imported), false, scene, "?duration=120");
  if (automatic !== undefined || gear) {
    const cfg = structuredClone(app.config);
    if (automatic !== undefined) cfg.session.autoPrepull = automatic;
    if (gear) cfg.gear = practiceGear(imported.gear[gear]!);
    app.setup.apply(cfg);
  }
  const clock = vi.spyOn(performance, "now").mockReturnValue(0);
  try {
    app.start(mode, seed);
  } finally {
    clock.mockRestore();
  }
  const at = (time: number, key?: string) => {
    app.frame(time * 1000);
    if (key) app.pressKey(key);
    return app.state().snapshot!;
  };
  return { app, events, at, log: () => useFrame.getState().log.join("\n") };
}

const r2Prepull = [
  [200, "X", "bloodrage"],
  [320, "G", "berserker_rage"],
  [440, "META-MOUSEWHEELUP", "battle_shout"],
  [560, "1", "reckless_swings"],
  [680, "META-1", "battle_stance"],
  [800, "2", "charge"],
] as const;

for (const run of ["default", "auto_off"]) {
  it("replays the R2 prepull_" + run + " sequence through the owner's real keys", () => {
    const { app, at, log } = practice("manual", run === "default" ? undefined : false);
    expect(app.config.session.autoPrepull).toBe(false);
    expect(at(0.2)).toMatchObject({ t: 0, phase: "prepull", rage: 0, distance: 15 });
    const result = r2Prepull.map(([ms, key, command], i) => {
      const state = at(ms / 1000, key);
      const press = useFrame.getState().press!;
      expect(press.elapsed).toBeCloseTo(0.2 + i * 0.12, 9);
      expect(press.result.command).toBe(command);
      return { state, key: press.key, line: log().split("\n").at(-1) };
    });
    expect(result.map(r => r.key)).toEqual(["X", "G", "META-MOUSEWHEELUP", "1", "META-1", "2"]);
    expect(result[0].state.rage).toBe(10);
    expect(result[1].state.rage).toBe(20);
    expect(result[2].line).toContain("Global cooldown");
    expect(result[3].line).toContain("Global cooldown");
    expect(result[4].state.stance).toBe("battle");
    expect(result[5].line).toContain("Charge · cast");
    const fight = result[5].state;
    expect(fight).toMatchObject({ phase: "fight", t: 0, travel: { kind: "charge", duration: 0.5 } });
    expect(fight.commands.bloodrage.cooldown.remaining).toBeCloseTo(59.4);
    expect(fight.commands.berserker_rage.cooldown.remaining).toBeCloseTo(29.52);
    expect(fight.auras.map(a => a.name)).toEqual(expect.arrayContaining(["Bloodrage", "Berserker Rage"]));
    app.back();
  });
}

it("waits indefinitely, carries all opener buffs, a potion and remaining cooldowns, and measures only the pull", () => {
  const { app, at, events } = practice();
  expect(at(3600)).toMatchObject({ phase: "prepull", t: 0, inExecute: false, damage: 0, targetHealthPct: 1 });
  at(3600, "X");
  at(3600, "G");
  const buffed = at(3601.5, "META-MOUSEWHEELUP");
  expect(buffed.rage).toBe(11);
  expect(buffed.auras.some(a => a.name === "Battle Shout")).toBe(true);
  at(3603, "1");
  const ap = at(3603.1, "META-1").attackPower;
  const great = app.lookup("Great Rage Potion")!.id;
  expect(at(3603.5, "SHIFT-1").attackPower).toBe(ap);
  const start = at(3604, "2");
  expect(start.commands.reckless_swings.cooldown.remaining).toBe(14);
  expect(start.commands[great].cooldown.remaining).toBeCloseTo(119.5);
  expect(start.commands[app.lookup("Mighty Rage Potion")!.id].cooldown.remaining).toBeCloseTo(119.5);
  expect(start.auras.some(a => a.name === "Reckless Swings")).toBe(true);
  expect(events.filter(e => e.kind === "cast").map(e => e.command)).toEqual([
    "bloodrage", "berserker_rage", "battle_shout", "reckless_swings", "battle_stance",
    great, "charge",
  ]);
  app.fastForward(120);
  const report = app.report()!;
  expect(report.tally.seconds).toBe(120);
  expect(report.presses.map(p => p.command)).toEqual(["charge"]);
  expect(report.timeline?.pullAt).toBe(3604);
  expect(report.timeline?.prepPresses?.map(p => p.command)).toEqual([
    "bloodrage", "berserker_rage", "battle_shout", "reckless_swings", "battle_stance",
    great,
  ]);
  expect(report.timeline?.lanes.find(l => l.command === "charge")?.casts).toEqual([0]);
  expect(report.tally.uses.find(u => u.name === "Great Rage Potion")?.count).toBe(1);
  expect(report.tally.uses.find(u => u.name === "Mighty Rage Potion")?.count).toBe(0);
  expect(report.gcdIdleSeconds).toBeCloseTo(120);
  expect(report.decisions).toHaveLength(0);
  expect(report.deniedByReason).toEqual({});
});

it("pull 1 pages key 2 from Charge back to Berserker Stance, with a swing 5 ms from the log", () => {
  const { app, at, events } = practice();
  at(0.406, "META-1");
  expect(at(2.189, "2")).toMatchObject({ stance: "battle", t: 0, rage: 15 });
  expect(at(2.439).distance).toBeCloseTo(9.75);
  expect(events.some(e => e.kind === "damage")).toBe(false);
  expect(at(2.694)).toMatchObject({ travel: null, distance: 4.5 });
  expect(events.find(e => e.kind === "damage")).toMatchObject({ t: 0.5, source: "mh_white" });
  at(3.215, "8");
  at(3.384, "8");
  at(3.524, "8");
  expect(at(5.045, "2").stance).toBe("berserker");
  expect(events.some(e => e.kind === "cast" && e.command === "sunder_armor")).toBe(true);
  app.back();
});

it("pull 4 ticks twice on approach and refuses Sunder before first contact", () => {
  const { app, at, events } = practice("manual", false, 1);
  at(0.138, "X");
  expect(at(1.536, "W").rage).toBe(11);
  expect(app.state().controls.forward).toBe(1);
  expect(at(2.745, "8").rage).toBe(12);
  at(2.962, "8");
  expect(at(2.965).t).toBeCloseTo(0);
  expect(app.state().distance).toBeCloseTo(5);
  app.releaseKey("W");
  expect(events.filter(e => e.kind === "denied")).toHaveLength(2);
  expect(events.find(e => e.kind === "damage")).toMatchObject({ source: "mh_white", t: 0, outcome: "miss" });
  at(3.128, "8");
  at(3.448, "8");
  at(4.709, "4");
  at(5.32, "1");
  expect(events.filter(e => e.kind === "denied")).toHaveLength(5);
  expect(events.filter(e => e.kind === "cast").map(e => e.command)).toEqual([
    "bloodrage", "reckless_swings",
  ]);
  app.back();
});

it("pull 5 with the planned gear can enter with Bloodrage cooling, arm Swings and Sunder on arrival", () => {
  const { app, at, events } = practice("manual", false, 42, "planned");
  at(0, "X");
  at(41.045, "X");
  expect(useFrame.getState().refusal?.reason).toBe("cooldown");
  at(41.8595, "`");
  expect(app.state().controls.autorun).toBe(true);
  expect(at(42.759, "1").gcd.remaining).toBe(1);
  at(43.169, "8");
  expect(at(43.289).t).toBeCloseTo(0.001);
  app.pressKey("`");
  expect(app.state().controls.autorun).toBe(false);
  at(43.758, "8");
  at(43.806, "8");
  at(43.932, "8");
  at(44.095, "8");
  expect(events.filter(e => e.kind === "cast").map(e => e.command)).toEqual([
    "bloodrage", "reckless_swings", "sunder_armor",
  ]);
  app.back();
});

it("stops on W release and dashes from the new position with the real Intercept cost", () => {
  const { app, at } = practice();
  const window = new EventTarget();
  capture(app.active, app.pressKey, window as Window, app.releaseForward);
  window.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyW" }));
  at(0.5);
  window.dispatchEvent(Object.assign(new Event("keyup"), { code: "KeyW" }));
  expect(at(5).distance).toBeCloseTo(11.5);
  at(5, "2");
  expect(useFrame.getState().refusal).toMatchObject({ reason: "rage", detail: "Not enough rage · needs 10, has 0" });
  at(5, "X");
  expect(at(5, "2")).toMatchObject({
    rage: 0, travel: { kind: "intercept", from: expect.closeTo(11.5, 10), duration: 0.333 },
  });
  expect(at(5.334).travel).toBeNull();
  app.back();
});

for (const mode of ["autopilot", "manual"] as const) {
  it("uses the same visible scheduled casts in " + mode, () => {
    const { app, at, events, log } = practice(mode, mode === "manual");
    expect(log()).toContain("Berserker Rage · cast");
    expect(at(1.5).phase).toBe("prepull");
    expect(log()).toContain("Bloodrage · cast");
    at(3);
    expect(log()).toContain("Reckless Swings · cast");
    expect(at(3.6).travel?.kind).toBe("intercept");
    expect(log()).toContain("Intercept · cast");
    expect(events.filter(e => e.kind === "cast").map(e => e.command)).toEqual([
      "berserker_rage", "bloodrage", "battle_shout", "reckless_swings", "intercept",
    ]);
    app.back();
  });
}

it("identifies passive items and resolves both trinket slot numbers against Setup", () => {
  const { app, at, log } = practice("manual", false, 42, "planned");
  at(0.1, "META-4");
  expect(useFrame.getState().refusal).toMatchObject({ reason: "no_on_use", detail: "No on-use effect" });
  expect(log()).toContain("Darkmoon Card: Maelstrom");
  at(0.2, "META-5");
  expect(log()).toContain("Heart of Wyrmthalak");
  app.back();
  const cfg = structuredClone(app.config);
  cfg.gear.find(g => g.slot === "trinket1")!.id = 20130;
  cfg.gear.find(g => g.slot === "trinket2")!.id = 21180;
  app.setup.apply(cfg);
  app.start("manual", 42);
  const ap = app.state().attackPower!;
  const earth = app.lookup("Earthstrike")!;
  const flask = app.lookup("Diamond Flask")!;
  const potion = app.lookup("Great Rage Potion")!;
  expect(earth.id).toBe(app.lookup("14")!.id);
  expect(flask.id).toBe(app.lookup("13")!.id);
  app.pressKey("META-4");
  expect(app.state().attackPower).toBeCloseTo(ap + 280);
  expect(app.state().commands![earth.id].cooldown.remaining).toBe(120);
  app.pressKey("META-5");
  expect(app.state().commands![flask.id].cooldown.remaining).toBe(360);
  expect(app.state().commands![potion.id].cooldown.remaining).toBe(60);
  expect(app.state().commands![app.lookup("Mighty Rage Potion")!.id].cooldown.remaining).toBe(60);
  app.pressKey("G");
  expect(useFrame.getState().refusal?.detail).toBe("Still casting · 5.0 s");
  app.fastForward(5);
  app.pressKey("SHIFT-1");
  expect(useFrame.getState().refusal?.detail).toBe("On cooldown · 55.0 s");
  app.fastForward(15);
  expect(app.state().attackPower).toBeCloseTo(ap);
  app.start("manual", 43);
  app.pressKey("SHIFT-1");
  expect(app.state().commands![flask.id].cooldown.remaining).toBe(60);
  app.back();
});

it("resolves an item name and applies the shared trinket timer to the other equipped slot", () => {
  const profile = structuredClone(imported);
  profile.macros.Trinket1.body = "/use Earthstrike";
  const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
  const app = createPractice(engine, profile, false, scene, "");
  const cfg = structuredClone(app.config);
  cfg.gear.find(g => g.slot === "trinket1")!.id = 21180;
  cfg.gear.find(g => g.slot === "trinket2")!.id = 23041;
  app.setup.apply(cfg);
  app.start("manual", 42);
  app.pressKey("META-5");
  const other = app.lookup("14")!;
  expect(other.name).toBe("Slayer's Crest");
  expect(app.state().commands![other.id].cooldown.remaining).toBe(20);
  app.pressKey("META-4");
  expect(useFrame.getState().refusal).toMatchObject({ reason: "cooldown", detail: "On cooldown · 20.0 s" });
  app.fastForward(20);
  app.pressKey("META-4");
  expect(app.state().commands![other.id].cooldown.remaining).toBe(120);
  app.back();
});

it("keeps Heroic Strike on repeat or competing Cleave, then Stop clears it for a single Cleave", () => {
  const { app, at, events, log } = practice();
  at(0.1, "SHIFT-1");
  expect(at(0.2, "MOUSEWHEELUP").heroicStrikeQueued).toBe(true);
  expect(at(0.25, "MOUSEWHEELUP").heroicStrikeQueued).toBe(true);
  expect(log().match(/Heroic Strike · queued/g)).toHaveLength(1);
  expect(log()).not.toContain("canceled");
  expect(at(0.3, "MOUSEWHEELDOWN")).toMatchObject({ heroicStrikeQueued: true, cleaveQueued: false });
  expect(useFrame.getState().refusal).toMatchObject({
    reason: "swing_queued", detail: "Heroic Strike queued · Stop (Shift+=), then Wheel down",
  });
  expect(at(0.4, "SHIFT-=")).toMatchObject({
    autoAttacking: false, heroicStrikeQueued: false, cleaveQueued: false,
  });
  expect(useFrame.getState().refusal).toBeUndefined();
  expect(log()).toContain("Auto attack · off");
  expect(log()).toContain("Stop · queue cleared");
  expect(at(0.6, "MOUSEWHEELDOWN")).toMatchObject({ autoAttacking: true, cleaveQueued: true });
  expect(log()).toContain("Auto attack · on");
  expect(at(0.65, "MOUSEWHEELUP")).toMatchObject({ cleaveQueued: true, heroicStrikeQueued: false });
  expect(useFrame.getState().refusal?.detail).toBe("Cleave queued · Stop (Shift+=), then Wheel up");
  at(0.7, "W");
  const state = at(2.201);
  app.releaseKey("W");
  expect(app.state().controls.forward).toBe(0);
  expect(state.cleaveQueued).toBe(false);
  expect(events.find(e => e.kind === "damage")).toMatchObject({ source: "cleave", hand: "main" });
  expect(log()).toContain("Cleave · cast");
  app.fastForward(121);
  const row = app.report()!.tally.sources.find(s => s.source === "cleave")!;
  expect(row.count).toBe(1);
  expect(app.report()!.tally.damage).toBeCloseTo(app.report()!.tally.sources.reduce((n, s) => n + s.damage, 0));
});

it("runs both Stop lines in combat and resumes a due swing only after the wheel macro queues Cleave", () => {
  const { app, at, events, log } = practice();
  const target = new EventTarget();
  capture(app.active, app.pressKey, target as Window);
  const send = (kind: string, input: object) => target.dispatchEvent(Object.assign(new Event(kind), input));
  at(0.1, "SHIFT-1");
  at(0.2, "W");
  expect(at(1.71).started).toBe(true);
  app.releaseKey("W");
  expect(app.state().controls.forward).toBe(0);
  for (let i = 0; i < 4; i++) send("wheel", { deltaY: -1 });
  expect(app.state().heroicStrikeQueued).toBe(true);
  expect(log()).not.toContain("canceled");
  send("keydown", { code: "Equal", shiftKey: true });
  expect(app.state()).toMatchObject({ autoAttacking: false, heroicStrikeQueued: false });
  expect(log()).toContain("Stop · queue cleared");
  events.length = 0;
  at(9);
  expect(events.filter(e => e.kind === "damage" && e.hand)).toEqual([]);
  expect(events.some(e => e.kind === "damage" && e.source === "deep_wounds")).toBe(true);
  events.length = 0;
  send("wheel", { deltaY: 1 });
  expect(app.state()).toMatchObject({ autoAttacking: true, cleaveQueued: true });
  at(9.01);
  expect(events.find(e => e.kind === "damage")).toMatchObject({ source: "cleave", hand: "main" });
  expect(events.some(e => e.kind === "damage" && e.source === "oh_white")).toBe(true);
  expect(log()).toContain("Cleave · cast");
  app.fastForward(120);
  const report = app.report()!;
  expect(report.presses.map(p => p.command)).toEqual([
    ...Array(4).fill("heroic_strike"), "stop_attack", "stop_casting", "start_attack", "cleave",
  ]);
  expect(report.presses.find(p => p.command === "stop_casting")?.clearedSwing).toBe("heroic_strike");
  expect(report.inputLog.filter(l => l.includes("Heroic Strike · queued"))).toHaveLength(1);
  expect(report.deniedByReason).toEqual({});
});

it("keeps a held strike for stopattack alone, then lets Attack resume it without making a new bind", () => {
  const { app, at, log } = practice();
  expect(app.profile.macros.Stop.body.trim()).toBe("/stopattack\n/stopcasting");
  expect(app.profile.macros.attack.body).toContain("/startattack");
  expect(app.profile.slots[1]).toMatchObject({ name: "Attack", id: 6603 });
  expect(app.lookup("Attack")!.id).toBe(app.lookup("startattack")!.id);
  at(0.1, "SHIFT-1");
  at(0.2, "MOUSEWHEELDOWN");
  expect(at(0.3, "SHIFT-7")).toMatchObject({ autoAttacking: false, cleaveQueued: true });
  expect(useFrame.getState().refusal).toMatchObject({
    command: "intimidating_shout", reason: "out_of_range", detail: "Out of range · needs 10 yd",
  });
  app.pressSlot(1);
  expect(app.state()).toMatchObject({ autoAttacking: true, cleaveQueued: true });
  expect(at(0.4, "SHIFT-=")).toMatchObject({ autoAttacking: false, cleaveQueued: false });
  expect(log().split("\n").at(-1)).toContain("Stop · queue cleared");
  at(0.5, "SHIFT-=");
  expect(log().split("\n").at(-1)).toContain("Stop · nothing queued");
  expect(at(0.6, "5").autoAttacking).toBe(true);
  expect(useFrame.getState().refusal?.reason).toBe("out_of_range");
  app.back();
});

it("respects Stop in flight and runs startattack before the rest of a wheel macro in melee range", () => {
  const { app, events, at } = practice();
  at(0.1, "META-1");
  at(0.2, "2");
  expect(at(0.3, "SHIFT-=")).toMatchObject({ travel: { kind: "charge" }, autoAttacking: false });
  expect(at(5)).toMatchObject({ travel: null, autoAttacking: false });
  expect(events.some(e => e.kind === "damage")).toBe(false);
  app.back();
  app.setup.apply({ ...app.config, session: { ...app.config.session, startingDistance: 5 } });
  app.start("manual", 42);
  events.length = 0;
  app.pressKey("SHIFT-1");
  app.pressKey("MOUSEWHEELUP");
  expect(app.state()).toMatchObject({ started: true, heroicStrikeQueued: true });
  app.fastForward(0.01);
  expect(events.find(e => e.kind === "damage")).toMatchObject({ source: "heroic_strike" });
  app.back();
});

it("respects the separate repeat, replacement and Stop switches without misreporting the held attack", () => {
  const { app, log } = practice();
  app.back();
  const cfg = structuredClone(app.config);
  Object.assign(cfg.session, { repeatHeroicStrikeCancels: true, stopCastingClearsQueue: false });
  app.setup.apply(cfg);
  app.start("manual", 42);
  app.pressKey("SHIFT-1");
  app.pressKey("MOUSEWHEELUP");
  app.pressKey("MOUSEWHEELUP");
  expect(app.state().heroicStrikeQueued).toBe(false);
  expect(log()).toContain("Heroic Strike · canceled");
  app.pressKey("MOUSEWHEELDOWN");
  app.pressKey("SHIFT-=");
  expect(app.state()).toMatchObject({ autoAttacking: false, cleaveQueued: true });
  expect(log()).toContain("Stop · Cleave still queued");
  app.pressKey("MOUSEWHEELUP");
  expect(useFrame.getState().refusal?.detail).toBe("Cleave queued · Wait for the swing, then Wheel up");
  app.pressKey("MOUSEWHEELDOWN");
  expect(app.state().cleaveQueued).toBe(false);
  expect(log()).toContain("Cleave · canceled");
  app.back();
  app.setup.apply({ ...cfg, session: { ...cfg.session, replaceQueuedAttack: true } });
  app.start("manual", 42);
  app.pressKey("SHIFT-1");
  app.pressKey("MOUSEWHEELDOWN");
  app.pressKey("MOUSEWHEELUP");
  expect(app.state()).toMatchObject({ heroicStrikeQueued: true, cleaveQueued: false });
  expect(log()).toContain("Heroic Strike · queued");
  app.pressKey("MOUSEWHEELDOWN");
  expect(app.state()).toMatchObject({ heroicStrikeQueued: false, cleaveQueued: true });
  expect(log().split("\n").at(-1)).toContain("Cleave · queued");
  expect(useFrame.getState().refusal).toBeUndefined();
  app.back();
});

it("pages all twelve Defensive buttons and uses both entry macros and the shared timer", () => {
  const { app, at, log } = practice();
  at(0.1, "SHIFT-1");
  expect(at(0.2, "META-2")).toMatchObject({
    stance: "defensive", rage: 25, equipment: { shield: true, offHandName: "The Immovable Object" },
  });
  expect(log().split("\n").at(-1)).toContain("Off hand · The Immovable Object");
  expect(app.equipped).toContain("Shields");
  expect(Array.from({ length: 12 }, (_, i) => app.profile.slots[85 + i].trainerName ?? app.profile.slots[85 + i].name))
    .toEqual(["Reckless Swings", "GapBD", "ThunderClap", "Revenge", "Strike", "Shield Block",
      "Rend", "Sunder", "Taunt", "Berserking", "Death Wish", "Shield Wall"]);
  at(0.3, "4");
  expect(log()).toContain("Revenge");
  expect(at(0.4, "META-3")).toMatchObject({
    stance: "defensive", equipment: { shield: false, offHandName: "Frostbite" },
  });
  expect(app.equipped).not.toContain("Shields");
  expect(log().split("\n").at(-1)).toContain("Off hand · Frostbite");
  expect(useFrame.getState().refusal?.reason).toBe("cooldown");
  expect(at(1.3, "META-3").stance).toBe("berserker");
  expect(at(2.4, "META--").stance).toBe("defensive");
  expect(at(3.5, "META-1").stance).toBe("battle");
  app.back();
});

it("collapses a repeated queue and logs its one eventual cast", () => {
  const { app, at, log } = practice();
  at(0.1, "G");
  for (const t of [1.21, 1.25, 1.3, 1.39]) at(t, "1");
  expect(log().match(/Reckless Swings · queued/g)).toHaveLength(1);
  at(1.61);
  expect(log().match(/Reckless Swings · cast/g)).toHaveLength(1);
  app.back();
});

it("routes every modeled trinket through either physical slot and starts the item's own timer", () => {
  const { app, events } = practice();
  const catalog = engine.catalog();
  const names = [
    "Thunderbrew's Boot Flask", "Linken's Boomerang", "Smokey's Lighter", "Blackhand's Breadth",
    "Ragged John's Neverending Cup", "Diamond Flask", "Earthstrike", "Slayer's Crest",
    "Molten Heart of the Mountain", "Golden Banana", "Weakness Analyzer", "Everlook Pathcarver",
    "Everlook Delivery Bot", "Flamebreak Talisman", "Greater Insignia of the Horde",
  ];
  for (const name of names) {
    const item = catalog.items.find(i => i.name === name)!;
    for (const [slot, bind] of [["trinket1", "META-5"], ["trinket2", "META-4"]]) {
      const cfg = structuredClone(app.setup.defaults);
      cfg.gear.find(g => g.slot === slot)!.id = item.id;
      cfg.gear.find(g => g.slot === (slot === "trinket1" ? "trinket2" : "trinket1"))!.id = 19289;
      cfg.session.startingDistance = item.id === 11905 ? 15 : 5;
      app.setup.apply(cfg);
      app.start("manual", 42);
      const command = engine.commands(app.config).find(c => c.name === name)!;
      events.length = 0;
      app.pressKey(bind);
      const label = name + " " + bind + " " + (useFrame.getState().refusal?.detail ?? "accepted");
      expect.soft(events.filter(e => e.kind === "cast" && e.command === command.id), label).toHaveLength(1);
      expect.soft(app.state().commands![command.id].cooldown.remaining, label).toBe(command.cooldown);
      app.pressKey(bind);
      expect.soft(useFrame.getState().refusal?.reason, label).toBe("cooldown");
      app.back();
    }
  }
});
