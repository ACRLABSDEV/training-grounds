import type { Catalog, CatalogItem, GearEntry, TrainerEngine } from "../../../contracts/engine";
import type { ProfileGearItem } from "../../../contracts/profile";

export type GearCatalog = Catalog & { hands: Record<string, Set<number>> };

export function loadCatalog(engine: TrainerEngine, race: string): GearCatalog {
  const catalog = engine.catalog();
  const base = engine.defaultConfig(race);
  const hands: GearCatalog["hands"] = { mainHand: new Set(), offHand: new Set() };
  for (const item of catalog.items) {
    if (item.slot !== "weapon") continue;
    for (const slot of Object.keys(hands)) {
      try {
        engine.commands({ ...base, gear: [{ slot, id: item.id, enchant: 0 }] });
        hands[slot].add(item.id);
      } catch {
        continue;
      }
    }
  }
  return { ...catalog, hands };
}

function category(slot: string) {
  if (slot === "mainHand" || slot === "offHand") return "weapon";
  return slot.replace(/[12]$/, "");
}

export function itemsFor(catalog: GearCatalog, slot: string): CatalogItem[] {
  const type = category(slot);
  return catalog.items.filter((item) =>
    item.slot === type && (!catalog.hands[slot] || catalog.hands[slot].has(item.id)),
  );
}

export function enchantsFor(catalog: Catalog, slot: string, item: CatalogItem | undefined) {
  const options = new Map<number, { value: number; label: string; effect: string }>();
  if (!item || category(slot) !== item.slot) return [];
  for (const enchant of catalog.enchants) {
    if (enchant.slot !== item.slot || !enchant.forWarrior || !enchant.type || !enchant.effect) continue;
    if (!item.enchantTypes?.includes(enchant.type)) continue;
    if (options.has(enchant.id) && enchant.type === "normal") continue;
    options.set(enchant.id, { value: enchant.id, label: enchant.name, effect: enchant.effect });
  }
  return Array.from(options.values()).sort((a, b) =>
    a.label.localeCompare(b.label) || a.effect.localeCompare(b.effect));
}

export function enchantFits(catalog: Catalog, slot: string, id: number, enchant: number) {
  if (!enchant) return true;
  const item = catalog.items.find((item) => item.id === id);
  return enchantsFor(catalog, slot, item).some((choice) => choice.value === enchant);
}

const origins = {
  "planned-and-owned": "Planned and owned",
  "off-hand-macro": "Off-hand macro",
  worn: "Worn",
  missing: "Missing",
};

export function originFor(profile: ProfileGearItem[], slot: string, id: number) {
  const original = profile.find((g) => g.slot === slot && g.id === id);
  if (!original) return "Catalog";
  const source = original.source;
  if (source === "equipment") return "Worn at capture";
  return origins[original.origin] + (source === "inventory" ? " in bags" : source === "bank" ? " in bank" : "");
}

export function changedSlots(worn: GearEntry[], gear: GearEntry[], slots: string[]) {
  return slots.filter((slot) => {
    const before = worn.find((piece) => piece.slot === slot);
    const after = gear.find((piece) => piece.slot === slot);
    return before?.id !== after?.id || before?.enchant !== after?.enchant;
  });
}
