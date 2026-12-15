import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Stance } from "../../../contracts/engine";
import { createPractice, useFrame } from "../controller";
import { Results } from "../screens/Results";
import { slotNumber } from "./binds";
import { engine, imported } from "./combatFixture";
import { equipment, interpret, primaryAction, resolveSlot } from "./macros";
import { passiveSpell, recordUnboundUses } from "./uses";

const defaultGear = equipment(imported);

function play(profile = structuredClone(imported)) {
  const scene = { standIn: true, noGL: true, frozen: true, show() {}, frame() {}, zoom() {}, home() {} };
  const app = createPractice(engine, profile, false, scene, "?duration=60");
  const target = new EventTarget();
  app.attach(target as Window);
  const send = (type: string, fields: object) => {
    const event = Object.assign(new Event(type, { cancelable: true }), fields);
    expect(target.dispatchEvent(event)).toBe(false);
    return app.state().snapshot!;
  };
  const wheel = (deltaY: number, metaKey = false) => send("wheel", { deltaY, metaKey });
  const key = (code: string, flags: { shiftKey?: boolean; metaKey?: boolean } = {}) => {
    const snapshot = send("keydown", { code, ...flags });
    target.dispatchEvent(Object.assign(new Event("keyup"), { code, ...flags }));
    return snapshot;
  };
  const advance = app.fastForward;
  app.start("manual", 42);
  return { app, key, wheel, advance, state: () => app.state().snapshot! };
}

const pages = {
  battle: [
    "Reckless Swings", "Berserker Stance", "Overpower", "Berserker Stance", "Bloodthirst",
    "Rend", "Execute", "Sunder Armor", "Berserker Stance", "Berserking", "Death Wish", "Retaliation",
  ],
  defensive: [
    "Reckless Swings", "Berserker Stance", "Thunder Clap", "Revenge", "Bloodthirst",
    "Shield Block", "Rend", "Sunder Armor", "Taunt", "Berserking", "Death Wish", "Shield Wall",
  ],
  berserker: [
    "Reckless Swings", "Intercept", "Battle Stance", "Whirlwind", "Bloodthirst",
    "Battle Stance", "Execute", "Sunder Armor", "Berserker Rage", "Berserking", "Death Wish", "Recklessness",
  ],
};

for (const stance of Object.keys(pages) as Stance[]) {
  for (const combat of [false, true]) {
    it(`resolves the owner's full ${stance} page ${combat ? "in combat" : "before contact"}`, () => {
      const context = { stance, combat, equipped: defaultGear };
      const actual = [..."1234567890-="].map((key) => {
        const bind = imported.binds.find((bind) => bind.key === key)!;
        const slot = slotNumber(bind.command, imported.stancePages, stance)!;
        return primaryAction(resolveSlot(imported, imported.slots[slot], context).steps);
      });
      const expected = [...pages[stance]];
      if (!combat && stance !== "berserker") expected[1] = "Charge";
      expect(actual).toEqual(expected);
    });
  }
}

it("runs the saved off-hand lines after the stance line, respecting every two-hand guard", () => {
  const ctx = { stance: "battle" as const, combat: true, equipped: defaultGear };
  const def = imported.macros.DefShield.body;
  const zerk = imported.macros.ZerkDual.body;
  expect(interpret(def, ctx)).toEqual([
    { action: "Defensive Stance" }, { action: "equip_immovable_object", equip: true },
  ]);
  expect(interpret(zerk, ctx)).toEqual([
    { action: "Berserker Stance" }, { action: "equip_frostbite", equip: true },
  ]);
  expect(interpret(zerk, { ...ctx, offHandName: "Frostbite" })).toEqual([{ action: "Berserker Stance" }]);
  expect(interpret(def, { ...ctx, offHandName: "The Immovable Object" })).toEqual([{ action: "Defensive Stance" }]);
  for (const type of ["Two-Hand", "Two-Handed Axes", "Two-Handed Maces", "Two-Handed Swords", "Polearms", "Staves"]) {
    const guarded = { ...ctx, equipped: [type] };
    expect(interpret(def, guarded)).toEqual([{ action: "Defensive Stance" }]);
    expect(interpret(zerk, guarded)).toEqual([{ action: "Berserker Stance" }]);
  }
  expect(interpret("/equipslot 16 Frostbite", ctx)).toEqual([{ action: "/equipslot 16 Frostbite", skip: true }]);
  expect(primaryAction(interpret(def, ctx))).toBe("Defensive Stance");
  expect(primaryAction(interpret(imported.macros.IntimShout.body, ctx))).toBe("Intimidating Shout");
  expect(primaryAction(interpret(imported.macros.Stop.body, ctx))).toBe("stopcasting");
  expect(primaryAction(interpret(imported.macros.attack.body, ctx))).toBe("startattack");
});

for (const [source, name, direction, held] of [
  ["heroic_strike", "Heroic Strike", -1, "heroicStrikeQueued"],
  ["cleave", "Cleave", 1, "cleaveQueued"],
] as const) {
  for (const pulses of [1, 2, 3, 4]) {
    it(`lands 12 successive ${name} attempts from ${pulses} wheel pulses 34 ms apart`, () => {
      const { app, key, wheel, advance, state } = play();
      key("KeyX");
      expect(key("Digit2").travel?.kind).toBe("intercept");
      advance(12);
      for (let i = 0; i < 12; i++) {
        const potion = app.lookup("Great Rage Potion")!;
        if (state().rage < 37 && state().commands[potion.id].usable) key("Digit1", { shiftKey: true });
        if (state().rage < 50 && state().commands.reckless_swings.usable) key("Digit1");
        if (state().rage < 40 && state().commands.berserker_rage.usable) key("KeyG");
        advance(state().swing.main.remaining - 0.2);
        expect(state()[held], "before swing " + (i + 1)).toBe(false);
        for (let tick = 0; tick < pulses; tick++) {
          if (tick) advance(0.034);
          expect(wheel(direction * [1, 4, 120, 1][tick])[held]).toBe(true);
          expect(useFrame.getState().refusal).toBeUndefined();
          if (source === "cleave" && tick) {
            expect(useFrame.getState().press).toMatchObject({
              key: "MOUSEWHEELDOWN", repeat: true, elapsed: state().elapsed,
              result: { command: "cleave", outcome: "queued" },
            });
          }
        }
        const { main, off } = state().swing;
        if (off && off.remaining < main.remaining) advance(off.remaining);
        advance(state().swing.main.remaining + 0.01);
        expect(state()[held], "after swing " + (i + 1)).toBe(false);
      }
      advance(60);
      const report = app.report()!;
      expect(report.tally.sources.find((line) => line.source === source)?.count).toBe(12);
      expect(report.inputLog.filter((line) => line.includes("canceled"))).toEqual([]);
      for (const status of ["queued", "cast"]) {
        expect(report.inputLog.filter((line) => line.endsWith(name + " · " + status))).toHaveLength(12);
      }
      const attempts = report.presses.filter((press) => press.command === source);
      expect(attempts.every((press) => press.outcome === "queued")).toBe(true);
      if (source === "heroic_strike") {
        expect(attempts).toHaveLength(12 * pulses);
        const swings = report.timeline!.lanes.find((lane) => lane.command === source)!.casts;
        expect(swings.filter((t) => t >= 16.598 && t <= 33.218)).toHaveLength(8);
      }
      app.back();
    });
  }
}

it("follows a moved Cleave on the other wheel direction and leaves the button toggle intact", () => {
  const profile = structuredClone(imported);
  [profile.slots[145], profile.slots[146]] = [profile.slots[146], profile.slots[145]];
  const { app, key, wheel, state } = play(profile);
  key("Digit1", { shiftKey: true });
  expect(wheel(-4).cleaveQueued).toBe(true);
  expect(wheel(-1).cleaveQueued).toBe(true);
  app.pressSlot(145);
  expect(state().cleaveQueued).toBe(false);
  expect(wheel(4).heroicStrikeQueued).toBe(true);
  expect(wheel(1).heroicStrikeQueued).toBe(true);
  key("Equal", { shiftKey: true });
  expect(state()).toMatchObject({ autoAttacking: false, heroicStrikeQueued: false, cleaveQueued: false });
  app.back();
});

const meta = { metaKey: true };

it("keeps the saved cursor, mouseover and self-targeted actions on their own slots", () => {
  const ctx = { stance: "defensive" as const, combat: true, equipped: defaultGear };
  const press = (slot: number, mouseover = false) =>
    resolveSlot(imported, imported.slots[slot], { ...ctx, mouseover }).steps;
  expect(press(27)).toEqual([{ action: "SAF-T Clever Dynamite", target: "cursor" }]);
  expect(press(68)).toEqual([{ action: "Thorium Grenade", target: "cursor" }]);
  expect(press(58)).toEqual([{ action: "Heavy Runecloth Bandage", target: "player" }]);
  expect(press(93, true)).toEqual([{ action: "Taunt", target: "mouseover" }]);
  expect(press(93)).toEqual([{ action: "Taunt" }]);
  expect(press(34)).toEqual([{ action: "Cross", mark: 7 }]);
  expect(press(35)).toEqual([{ action: "Skull", mark: 8 }]);
  expect(press(34, true)).toEqual([{ action: "Cross", mark: 7, target: "mouseover" }]);
  expect(press(35, true)).toEqual([{ action: "Skull", mark: 8, target: "mouseover" }]);
});

it("uses the saved Battle 9 FearBreak, then resolves the Berserker page on the next press", () => {
  const { app, key, advance } = play();
  expect(key("Digit1", meta).stance).toBe("battle");
  advance(1.2);
  expect(key("Digit9").stance).toBe("berserker");
  expect(useFrame.getState().press).toMatchObject({
    key: "9", slot: 81, result: { command: "berserker_stance", outcome: "cast" },
  });
  advance(1.2);
  expect(key("Digit9").commands.berserker_rage.cooldown.remaining).toBe(30);
  expect(useFrame.getState().press).toMatchObject({
    key: "9", slot: 105, result: { command: "berserker_rage", outcome: "cast" },
  });
  app.back();
});

for (const route of ["Shift+Cmd+1", "bar button"]) {
  it("keeps passive Rapid Regeneration out of combat attempts and coaching via " + route, () => {
    const { app, key, advance, state } = play();
    expect(app.profile.slots[37]).toMatchObject({ type: "spell", id: 1260270, name: "Rapid Regeneration" });
    expect(passiveSpell(app.profile.slots[37].name)).toMatchObject({ id: "rapid_regeneration", receipt: "Passive" });
    expect(passiveSpell("rapid_regeneration")).toBe(passiveSpell("Rapid Regeneration"));
    expect(recordUnboundUses(structuredClone(imported), [{ name: "Rapid Regeneration", count: 1 }], new Map())).toEqual([]);
    key("KeyX");
    key("Digit2");
    advance(5);
    key("Digit2", meta);
    advance(2);
    key("Digit1");
    advance(1.6);
    expect(state()).toMatchObject({ stance: "defensive", equipment: { shield: true }, gcd: { remaining: 0 } });
    expect(state().playerHealth!.current).toBeLessThan(state().playerHealth!.max);
    for (const delay of [0, 0.15]) {
      advance(delay);
      const before = structuredClone(state());
      const { press, refusal, log } = useFrame.getState();
      if (route === "bar button") app.pressSlot(37);
      else key("Digit1", { shiftKey: true, metaKey: true });
      expect(useFrame.getState().press).toBe(press);
      expect(useFrame.getState().refusal).toBe(refusal);
      expect(useFrame.getState().log).toBe(log);
      expect(state()).toEqual(before);
      expect(state().commands.rapid_regeneration).toBeUndefined();
    }
    advance(60);
    const report = app.report()!;
    const passive = /rapid[ _]regeneration/i;
    expect(report.presses.filter(p => passive.test(p.command))).toEqual([]);
    expect(report.inputLog.filter(line => passive.test(line))).toEqual([]);
    expect(report.deniedByReason.not_modeled).toBeUndefined();
    expect(report.timeline?.lanes.find(l => passive.test(l.command))).toBeUndefined();
    expect(JSON.stringify(report.findings)).not.toMatch(passive);
    const rendered = renderToStaticMarkup(createElement(Results, { app }));
    expect(rendered).not.toMatch(passive);
    app.back();
  });
}

it("casts both actual trinkets from their saved slots, independent of a second copy in bags", () => {
  const { app, key } = play();
  const insignia = app.lookup("13")!;
  const flask = app.lookup("14")!;
  expect(insignia.name).toBe("Greater Insignia of the Horde");
  expect(flask.name).toBe("Diamond Flask");
  const first = key("Digit5", meta);
  expect(first.commands[insignia.id].cooldown.remaining).toBe(300);
  expect(first.commands[flask.id].cooldown.remaining).toBe(0);
  expect(key("Digit4", meta).commands[flask.id].cooldown.remaining).toBe(360);
  expect(useFrame.getState().log.join("\n")).toContain("Greater Insignia of the Horde · cast");
  app.back();
});

it("casts Slam from Cmd+6, cancels it through Stop, and charges the cooldown only after completion", () => {
  const { app, key, advance, state } = play();
  key("Digit1", { shiftKey: true });
  key("Digit2");
  advance(4);
  app.pressKey("A");
  advance(0.01);
  key("Digit6", meta);
  expect(useFrame.getState().refusal).toMatchObject({
    command: "slam", reason: "moving", detail: "Stand still to cast Slam",
  });
  app.releaseKey("A");
  advance(0.01);
  expect(key("Digit6", meta).castRemaining).toBeCloseTo(1.5);
  expect(useFrame.getState().press).toMatchObject({
    key: "META-6", slot: 54, result: { command: "slam", outcome: "cast" },
  });
  advance(0.25);
  expect(key("Equal", { shiftKey: true }).castRemaining).toBe(0);
  expect(useFrame.getState().log.at(-1)).toContain("Stop · Slam canceled");
  expect(state().commands.slam.cooldown.remaining).toBe(0);
  advance(1.5);
  expect(key("Digit6", meta).castRemaining).toBeCloseTo(1.5);
  advance(1.5);
  expect(state().commands.slam.cooldown.remaining).toBeCloseTo(15);
  advance(60);
  expect(app.report()!.tally.sources.find((row) => row.source === "slam")?.count).toBe(1);
  app.back();
});

it("routes F through a real off-hand swap, a buffered Shield Bash, and the shared Pummel cooldown", () => {
  const { app, key, advance, state } = play();
  expect(app.profile.itemCounts).toMatchObject({ Frostbite: 0, "The Immovable Object": 1 });
  key("KeyX");
  key("Digit2");
  advance(5);
  expect(state().swing.off).not.toBeNull();
  expect(key("Digit2", meta)).toMatchObject({
    stance: "defensive", equipment: { shield: true, offHandName: "The Immovable Object" },
    swing: { off: null }, gcd: { remaining: 1.5 },
  });
  expect(app.equipped).toContain("Shields");
  expect(app.equipped).not.toContain("Axes");
  key("KeyF");
  expect(useFrame.getState().refusal).toMatchObject({ command: "shield_bash", reason: "gcd" });
  advance(1.3);
  key("KeyF");
  expect(useFrame.getState().press).toMatchObject({
    key: "F", slot: 149, result: { command: "shield_bash", outcome: "queued" },
  });
  advance(0.21);
  expect(state().commands.pummel.cooldown.remaining).toBeCloseTo(11.99);
  expect(state().commands.shield_bash.cooldown.remaining).toBeCloseTo(11.99);
  expect(key("Digit3", meta)).toMatchObject({
    stance: "berserker", equipment: { shield: false, offHandName: "Frostbite" },
  });
  expect(state().swing.off).not.toBeNull();
  expect(app.equipped).not.toContain("Shields");
  expect(app.equipped).toContain("Axes");
  advance(1.6);
  key("KeyF");
  expect(useFrame.getState().refusal).toMatchObject({ command: "pummel", reason: "cooldown" });
  advance(10.5);
  expect(key("KeyF").commands.shield_bash.cooldown.remaining).toBe(10);
  advance(60);
  const report = app.report()!;
  for (const source of ["pummel", "shield_bash"]) {
    expect(report.tally.sources.find((line) => line.source === source)?.count).toBe(1);
  }
  expect(report.inputLog.join("\n")).not.toMatch(/\/equipslot|not modeled/);
  app.back();
});

it("keeps the stance but refuses the missing off hand when the owner has no shield", () => {
  const profile = structuredClone(imported);
  profile.itemCounts!["The Immovable Object"] = 0;
  const { app, key, advance } = play(profile);
  expect(key("Digit2", meta)).toMatchObject({
    stance: "defensive", equipment: { shield: false, offHandName: "Frostbite" },
  });
  expect(useFrame.getState().refusal).toMatchObject({
    command: "equip_immovable_object", reason: "unavailable", detail: "None equipped or in bags",
  });
  advance(1.1);
  expect(key("KeyF").stance).toBe("berserker");
  app.back();
});

it("keeps shield state separate from stance across bare swaps, same-stance repairs and retries", () => {
  const { app, key, advance, state } = play();
  expect(key("Minus", meta)).toMatchObject({ stance: "defensive", equipment: { shield: false } });
  key("Digit6");
  expect(useFrame.getState().refusal).toMatchObject({
    command: "shield_block", reason: "shield_required", detail: "Equip a shield first",
  });
  advance(1.1);
  expect(key("Digit2", meta)).toMatchObject({ stance: "defensive", equipment: { shield: true } });
  expect(key("Digit1", meta)).toMatchObject({ stance: "battle", equipment: { shield: true } });
  key("KeyF");
  expect(useFrame.getState().refusal).toMatchObject({ command: "shield_bash", reason: "out_of_range" });
  advance(1.1);
  expect(key("KeyG")).toMatchObject({ stance: "berserker", equipment: { shield: true } });
  key("KeyF");
  expect(useFrame.getState().refusal).toMatchObject({ command: "pummel", reason: "out_of_range" });
  expect(key("Digit3", meta)).toMatchObject({ stance: "berserker", equipment: { shield: false } });
  expect(state().equipment?.offHandName).toBe("Frostbite");
  app.start("manual", 42);
  expect(state().equipment).toMatchObject({ shield: false, offHandName: "Frostbite" });
  app.back();
});

it("never routes through the shield with the owner's two-handed weapon", () => {
  const { app, key, advance, state } = play();
  app.back();
  const config = structuredClone(app.config);
  config.gear = config.gear.filter((entry) => !["mainHand", "offHand"].includes(entry.slot));
  config.gear.push({ id: 19323, slot: "mainHand", enchant: 0 });
  app.setup.apply(config);
  app.start("manual", 42);
  expect(key("Digit2", meta)).toMatchObject({
    stance: "defensive", equipment: { twoHanded: true, shield: false, offHandName: null },
  });
  expect(app.equipped).toContain("Two-Hand");
  advance(1.1);
  expect(key("KeyF").stance).toBe("berserker");
  expect(state().swing.off).toBeNull();
  expect(useFrame.getState().log.join("\n")).not.toMatch(/Off hand|equipslot|not modeled/);
  app.back();
});

it("independently resolves both Cmd-wheel shouts with no next-swing action", () => {
  const { app, key, wheel, advance, state } = play();
  key("KeyX");
  key("Digit2");
  advance(5);
  const initial = state().rage;
  expect(wheel(-1, true).rage).toBeCloseTo(initial - 10);
  expect(useFrame.getState().press).toMatchObject({
    key: "META-MOUSEWHEELUP", slot: 147, result: { command: "battle_shout", outcome: "cast" },
  });
  advance(1.6);
  const before = state().rage;
  expect(wheel(4, true)).toMatchObject({
    heroicStrikeQueued: false, cleaveQueued: false, rage: expect.closeTo(before - 10),
  });
  expect(useFrame.getState().press).toMatchObject({
    key: "META-MOUSEWHEELDOWN", slot: 148, result: { command: "demoralizing_shout", outcome: "cast" },
  });
  app.back();
});
