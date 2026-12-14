import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Skeleton } from "@/components/ui/skeleton";
import type { CatalogItem, Expectation } from "../../../contracts/engine";
import { number } from "../screens/compare";

const attributes: Record<string, string> = {
  str: "Str", agi: "Agi", sta: "Sta", ap: "AP", armor: "armor", bonusArmor: "bonus armor",
  spi: "Spirit", int: "Int", rap: "ranged AP", hit: "hit rating", crit: "crit rating",
  haste: "haste rating", expertise: "expertise rating", physDmg: "physical damage", meleeCritPct: "% melee crit",
};

export function itemStats(item: CatalogItem) {
  const parts = Object.entries(item.stats ?? {}).map(([key, value]) =>
    `${value > 0 ? "+" : ""}${number(value, 2)}${key.endsWith("Pct") ? "" : " "}${attributes[key] ?? key}`,
  );
  const weapon = item.weapon;
  if (weapon) parts.unshift(`${weapon.min}–${weapon.max} damage · ${weapon.speed}s`);
  return parts.join(" · ") || "No static stats";
}

const stats = [
  ["attackPower", "Attack power"], ["crit", "Crit", "%"], ["hit", "Hit", "%"], ["haste", "Haste", "%"],
  ["expertise", "Expertise", "%"], ["strength", "Strength"], ["agility", "Agility"], ["stamina", "Stamina"],
];

const details = [
  ["mainHandCrit", "Main-hand crit", "%"], ["offHandCrit", "Off-hand crit", "%"],
  ["mainHandHit", "Main-hand hit", "%"], ["offHandHit", "Off-hand hit", "%"],
  ["hitRating", "Hit rating"], ["critRating", "Crit rating"], ["hasteRating", "Haste rating"],
  ["expertiseRating", "Expertise rating"], ["armorPenetration", "Armor penetration rating"],
  ["physicalDamage", "Bonus physical damage"],
];

export function Sheet({ values, loading, offHand }: {
  values?: Expectation["stats"]; loading: boolean; offHand: boolean;
}) {
  return (
    <Frame spacing="sm">
      <FrameHeader><FrameTitle>Character stats · Berserker Stance</FrameTitle></FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <dl className="grid grid-cols-4 gap-3 lg:grid-cols-8">
          {stats.map(([key, label, unit]) => (
            <div key={key} className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="font-medium tabular-nums">
                {loading ? <Skeleton className="h-5 w-14" /> : values ? number(values[key], 2) + (unit ?? "") : "—"}
              </dd>
            </div>
          ))}
        </dl>
        {loading ? <Skeleton className="h-4 w-full" /> : values && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
            {details.filter(([key]) => values[key] && (offHand || !key.startsWith("offHand"))).map(([key, label, unit]) => (
              <span key={key}><span className="text-muted-foreground">{label}</span> {number(values[key], 2)}{unit}</span>
            ))}
          </div>
        )}
      </FramePanel>
    </Frame>
  );
}
