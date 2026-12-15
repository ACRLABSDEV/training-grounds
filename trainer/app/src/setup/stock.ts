import type { TrainerConfig } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";

const potions = { great: "Great Rage Potion", mighty: "Mighty Rage Potion" };

export function practiceConfig(profile: Profile, draft: TrainerConfig): TrainerConfig {
  const selected = draft.consumables.ragePotion;
  const bar = profile.ragePotion;
  if (!selected || selected === "none" || !bar || selected === bar) return draft;
  const ragePotion = bar !== "none" && profile.itemCounts?.[potions[bar]] !== 0 ? bar : "none";
  return { ...draft, consumables: { ...draft.consumables, ragePotion } };
}

export function bagStatus(profile: Profile, config: TrainerConfig) {
  const counts = profile.itemCounts;
  const { consumables } = config;
  const corrected = { ...consumables };
  const issues: string[] = [];
  const bar = profile.ragePotion && profile.ragePotion !== "none" ? potions[profile.ragePotion] : undefined;
  const selected = consumables.ragePotion;
  const potion = selected && selected !== "none" ? potions[selected] : undefined;
  const effective = practiceConfig(profile, config);
  if (effective !== config) {
    const rank = effective.consumables.ragePotion!;
    issues.push(`${potion} is hypothetical. Practice and its estimate use ${rank === "none" ? "no rage potion" : potions[rank]}.`);
    corrected.ragePotion = rank;
  } else if (potion && counts?.[potion] === 0) {
    issues.push(`${potion} uses practice stock.`);
    corrected.ragePotion = "none";
  }
  const dynamite = String(consumables.dynamiteName);
  if (consumables.dynamite && counts?.[dynamite] === 0) {
    issues.push(`${dynamite} uses practice stock.`);
    corrected.dynamite = false;
  }
  if (consumables.sapper && counts?.["Goblin Sapper Charge"] === 0) {
    issues.push("Goblin Sapper Charge uses practice stock.");
    corrected.sapper = false;
  }
  return { issues, bar, potion, dynamite, corrected };
}
