import type { Finding, NamedCount, TrainerConfig } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { offHandSwap, type BarProfile } from "./macros";

const rapidRegeneration = {
  id: "rapid_regeneration",
  name: "Rapid Regeneration",
  receipt: "Passive",
  detail: "No button press required.",
} as const;

export function passiveSpell(name: string) {
  if (name === rapidRegeneration.id || name === rapidRegeneration.name) return rapidRegeneration;
}

export function supplies(profile: Profile) {
  const initial = profile.itemCounts;
  let counts = initial;
  return {
    get counts() { return counts; },
    reset() { counts = initial; },
    restore(snapshot: Profile["itemCounts"]) { counts = snapshot; },
    cast(name: string | undefined) {
      if (!name || !counts?.[name] || offHandSwap(name) || name === "Hearthstone") return;
      counts = { ...counts, [name]: counts[name] - 1 };
    },
  };
}

export function unavailableUse(name: string, config: TrainerConfig, profile: BarProfile) {
  const supply = config.consumables;
  const captured = profile.itemCounts?.[name];
  const swap = captured === 0 && offHandSwap(name);
  if (swap) {
    const worn = profile.gear.worn.some((piece) => piece.id === swap.id && piece.origin !== "missing");
    const configured = config.gear.some((piece) => piece.id === swap.id && piece.slot === "offHand");
    return worn || configured ? undefined : "None equipped or in bags";
  }
  if (captured && profile.remainingItems?.[name] === 0) return "None left in bags";
  const rank = name === "Great Rage Potion" ? "great" : name === "Mighty Rage Potion" ? "mighty" : null;
  const enabled = rank ? supply.ragePotion === rank || (supply.ragePotion !== "none" && captured !== 0)
    : name === "Goblin Sapper Charge" ? supply.sapper === true
    : /\bdynamite\b/i.test(name) ? supply.dynamite === true && supply.dynamiteName === name
    : undefined;
  if (enabled === true) return;
  if (captured === 0) return enabled === false ? "None in bags · choose in Setup" : "None in bags";
  if (enabled === false) return "Disabled in Setup";
}

export function recordUnboundUses(profile: Profile, uses: NamedCount[], keys: Map<string, string>) {
  const findings: Finding[] = uses
    .filter(({ name, count }) => count > 0 && !passiveSpell(name) && !keys.has(name))
    .map(({ name, count }) => ({
      id: "unbound-" + name,
      severity: "info",
      title: name + " has no key bind",
      detail: `The expectation includes ${name}, but you cannot press it with the current bindings.`,
      dpsGap: null,
      evidence: { ability: name, expectedCasts: count },
    }));
  profile.gaps = [
    ...profile.gaps.filter((gap) => !gap.id.startsWith("unbound-")),
    ...findings.map(({ id, detail }) => ({
      id,
      text: detail,
      usedInstead: "Leave it unbound.",
      howToConfirm: "Check the in-game bindings and refresh the profile.",
    })),
  ];
  return findings;
}
