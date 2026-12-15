import type { AuraView, TrainerConfig } from "../../../contracts/engine";

const groups: Record<string, string> = {
  "Elixir of Ferocity": "Strength elixir",
  "Juju Power": "Strength elixir",
  "Elixir of the Grizzly": "Strength elixir",
  "Elixir of Greater Strength": "Strength elixir",
  "Scroll of Strength IV": "Strength elixir",
  "Elixir of the Mongoose": "Agility elixir",
  "Elixir of Greater Agility": "Agility elixir",
  "Scroll of Agility IV": "Agility elixir",
  "Winterfall Firewater": "Attack power elixir",
  "Juju Might": "Attack power elixir",
  "R.O.I.D.S.": "Zanza",
  "Ground Scorpok Assay": "Zanza",
  "Smoked Desert Dumplings": "Food",
  "Bear Bruscitti": "Food",
  "Flank au Poivre": "Food",
  "Mightfish Steak": "Food",
  "Flask of Natural Aggression": "Flask",
  "Flask of Natural Accuracy": "Flask",
  "Flask of Natural Precision": "Flask",
  "Flask of Natural Swiftness": "Flask",
};

export function effectIcon(name: string, setting?: string) {
  if (!setting) return name;
  if (setting === "buffs.raidBattleShout") return "Battle Shout";
  if (setting === "debuffs.sunderArmor") return "Sunder Armor";
  if (setting === "consumables.statItems") return groups[name.split(" (")[0]] ?? name;
  return setting;
}

export function strongerShout(config?: TrainerConfig) {
  if (!config?.rotation.ownBattleShout) return false;
  const ap = [0, 115, 139, 169][Number(config.buffs.raidBattleShout)];
  return Number(config.rotation.battleShoutAp) > ap;
}

export function activeShout(auras: AuraView[], preferOwn: boolean) {
  return auras.find((a) =>
    a.name === "Battle Shout" || (!preferOwn && a.setting === "buffs.raidBattleShout"));
}
