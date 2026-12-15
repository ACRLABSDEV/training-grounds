import type { ConfigField, GearEntry, TrainerConfig } from "../../../contracts/engine";
import type { App } from "../controller";
import { enchantsFor } from "./catalog";
import { slots } from "./config";
import { gearStatus } from "./profileStatus";
import { bagStatus } from "./stock";

const levels: Record<string, string[]> = {
  might: ["", "+112 AP", "+133 AP"],
  strengthOfEarth: ["", "+42 strength", "+53 strength"],
  graceOfAir: ["", "+77 agility", "+89 agility"],
  raidBattleShout: ["", "+115 AP", "+139 AP", "+169 AP"],
};

function statItems(value: unknown, field?: ConfigField): string[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const names: unknown = JSON.parse(value);
    if (!Array.isArray(names)) return [];
    const groups = new Set<string>();
    return names.flatMap((name: unknown) => {
      if (typeof name !== "string") return [];
      const item = field?.choices?.find(entry => entry.label.toLowerCase() === name.toLowerCase());
      const category = item?.category;
      if (field && !category) return [];
      if (category && groups.has(category)) return [];
      if (category) groups.add(category);
      return [item?.label ?? name];
    });
  } catch {
    return [];
  }
}

export function setupSummary(setup: App["setup"], config: TrainerConfig) {
  const { source, fields } = setup;
  const { differences, label, worn } = gearStatus(source, config);
  const descriptions = (group: "buffs" | "debuffs") => fields.flatMap((field) => {
    if (field.group !== group) return [];
    const key = field.path.split(".")[1];
    const value = config[group][key];
    if (!value) return [];
    const amount = levels[key]?.[Number(value)];
    if (key === "fortitude") return ["Power Word: Fortitude"];
    if (key === "windfury") return ["Windfury Totem"];
    if (key === "exposeArmor") return [field.label + (config.debuffs.sunderArmor ? " (−2250 armor, shared)" : " (−2250 armor)")];
    if (key === "faerieFire" || key === "curseOfRecklessness") {
      const shared = config.debuffs.faerieFire && config.debuffs.curseOfRecklessness;
      return [field.label + (shared ? " (−505 armor, shared)" : " (−505 armor)")];
    }
    if (key === "giftOfArthas") return [field.label + " (+8 physical damage)"];
    return [amount ? `${field.label} (${amount})` : field.label];
  });
  const catalog = fields.length ? setup.gearCatalog() : undefined;
  function piece(entry?: GearEntry) {
    if (!entry?.id) return "Empty";
    const item = catalog?.items.find(i => i.id === entry.id);
    const known = source.gear.worn.find(i => i.id === entry.id);
    const name = item?.name ?? known?.name ?? `Item ${entry.id}`;
    if (!entry.enchant) return name;
    const enchant = catalog && enchantsFor(catalog, entry.slot, item).find(e => e.value === entry.enchant);
    return `${name} (${enchant?.label ?? "enchant " + entry.enchant})`;
  }
  const gearChanges = differences.map((slot) => {
    const from = piece(source.gear.worn.find(item => item.slot === slot));
    const to = piece(config.gear.find(item => item.slot === slot));
    return `${slots[slot]} · ${from} → ${to}`;
  });
  const { potion, dynamite } = bagStatus(source, config);
  const c = config.consumables;
  const consumables = statItems(c.statItems, fields.find(f => f.path === "consumables.statItems"));
  for (const hand of ["mainHand", "offHand"]) {
    const id = config.gear.find(g => g.slot === hand)?.id;
    if (c[hand + "Stone"] && id && catalog?.items.find(item => item.id === id)?.weapon)
      consumables.push((hand === "mainHand" ? "Main-hand" : "Off-hand") + " stone (+8 damage)");
  }
  const items = [potion, c.dynamite && dynamite, c.sapper && "Goblin Sapper Charge"];
  for (const item of items) {
    if (typeof item === "string" && item) consumables.push(item + (source.itemCounts?.[item] === 0 ? " (practice stock)" : ""));
  }
  const gearLabel = (label ?? "Custom gear") + (worn ? " · " + source.capturedAt : "");
  return { buffs: descriptions("buffs"), debuffs: descriptions("debuffs"), consumables, gearLabel, gearChanges };
}
