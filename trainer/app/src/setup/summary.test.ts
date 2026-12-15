import { expect, it } from "vitest";
import { createSetup, editGear, withGear } from "./config";
import { setupSummary } from "./summary";
import { engine, profile } from "./testEngine";

it("lists the raid and supplies recorded for this pull even after a different setup loads", () => {
  const setup = createSetup(engine, profile, "");
  const { defaults } = setup;
  setup.apply({
    ...defaults,
    buffs: { ...defaults.buffs, raidBattleShout: 2 },
    consumables: { ...defaults.consumables, ragePotion: "mighty" },
  });
  const recorded = setup.current.config;
  expect(setup.current.draft.consumables.ragePotion).toBe("mighty");
  setup.apply(withGear(defaults, profile.gear.planned!));
  const { buffs, debuffs, consumables, gearLabel, gearChanges } = setupSummary(setup, recorded);
  expect(buffs).toHaveLength(9);
  expect(debuffs).toHaveLength(5);
  expect(new Set(buffs)).toEqual(new Set([
    "Blessing of Kings", "Blessing of Might (+112 AP)", "Mark of the Wild", "Power Word: Fortitude",
    "Strength of Earth (+42 strength)", "Grace of Air (+77 agility)", "Windfury Totem",
    "Leader of the Pack", "Raid Battle Shout (+139 AP)",
  ]));
  expect(new Set(debuffs)).toEqual(new Set([
    "Raid Sunder Armor", "Expose Armor (−2250 armor, shared)", "Faerie Fire (−505 armor, shared)",
    "Curse of Recklessness (−505 armor, shared)", "Gift of Arthas (+8 physical damage)",
  ]));
  expect(consumables).toEqual([
    "Elixir of Ferocity", "Elixir of the Mongoose", "Winterfall Firewater", "Smoked Desert Dumplings",
    "Main-hand stone (+8 damage)", "Off-hand stone (+8 damage)", "Great Rage Potion",
  ]);
  expect(gearLabel).toBe("Worn Fury gear · " + profile.capturedAt);
  expect(gearChanges).toEqual([]);
  const plan = setupSummary(setup, setup.current.config);
  expect(plan.gearLabel).toBe("Earlier Fury plan");
  expect(plan.gearChanges).toHaveLength(profile.gear.previous ? 4 : 5);
  expect(plan.gearChanges.find(item => item.startsWith("Trinket 2"))).toContain("Diamond Flask →");
  expect(plan.buffs.join(" ")).not.toContain("Raid Battle Shout");
});

it.runIf(profile.gear.previous)("names earlier gear and single enchant differences", () => {
  const setup = createSetup(engine, profile, "");
  const { defaults } = setup;
  const previous = setupSummary(setup, withGear(defaults, profile.gear.previous!.worn));
  expect(previous.gearLabel).toContain(profile.gear.previous!.capturedAt);
  expect(previous.gearChanges).toEqual(["Head · Lionheart Helm (Arcanum of Rapidity) → Helm of Valor"]);
  const changed = setupSummary(setup, editGear(defaults, { slot: "head", id: 12640, enchant: 0 }));
  expect(changed.gearLabel).toBe("Custom gear");
  expect(changed.gearChanges).toEqual(["Head · Lionheart Helm (Arcanum of Rapidity) → Lionheart Helm"]);
});

it("distinguishes disabled and borrowed supplies and ignores inactive effects", () => {
  const setup = createSetup(engine, profile, "");
  const { defaults } = setup;
  const unarmed = editGear(defaults, { slot: "offHand", id: 0, enchant: 0 });
  const config = {
    ...unarmed, debuffs: { ...defaults.debuffs, sunderArmor: false, curseOfRecklessness: false },
    consumables: {
      ...defaults.consumables, ragePotion: "none" as const, sapper: true, dynamite: true,
      statItems: JSON.stringify(["Juju Power", "Elixir of Ferocity"]),
    },
  };
  const summary = setupSummary(setup, config);
  expect(summary.consumables).toEqual([
    "Juju Power", "Main-hand stone (+8 damage)", "SAF-T Clever Dynamite (practice stock)",
    "Goblin Sapper Charge (practice stock)",
  ]);
  expect(new Set(summary.debuffs)).toEqual(new Set([
    "Expose Armor (−2250 armor)", "Faerie Fire (−505 armor)", "Gift of Arthas (+8 physical damage)",
  ]));
  expect(summary.gearChanges[0]).toContain("Off hand · Frostbite");
  expect(summary.gearChanges[0]).toContain("→ Empty");
});
