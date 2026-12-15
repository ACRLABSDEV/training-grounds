import { columns, rows, tiles } from "./painted.json";

export const emblems = new Map(
  Object.entries(tiles).map(([name, tile]) => {
    const x = (tile % columns) * 100 / (columns - 1);
    const y = Math.floor(tile / columns) * 100 / (rows - 1);
    return [name, { backgroundPosition: `${x}% ${y}%` }] as const;
  }),
);

export function illustration(name: string) {
  if (emblems.has(name)) return name;
  if (/dynamite|sapper/i.test(name)) return "SAF-T Clever Dynamite";
  if (/grenade/i.test(name)) return "Thorium Grenade";
  if (/rage potion|^Mighty Rage$/i.test(name)) return "Great Rage Potion";
  if (/healthstone/i.test(name)) return "Major Healthstone";
  if (/potion/i.test(name)) return "Major Healing Potion";
  if (/bandage/i.test(name)) return "Heavy Runecloth Bandage";
  if (/insignia/i.test(name)) return "Greater Insignia of the Horde";
  if (/flask/i.test(name)) return "Flask";
  if (/shout|howl/i.test(name)) return "Battle Shout";
  return "Jewel";
}
