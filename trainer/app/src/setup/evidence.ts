import type { Profile } from "../../../contracts/profile";

export const earlierFuryCapture = "2026-12-14 18:47:38";
export const furyCapture = "2026-12-14 20:04:23";
export const worldBuffs = "Warchief’s Blessing and Rallying Cry were active on the sheet. Loading gear does not add these buffs.";
export const passThrough = "You confirmed you can run through the stationary dummy in combat.";

export function confirmedContact(profile: Profile) {
  return profile.capturedAt === earlierFuryCapture ||
    profile.assumptions.some((note) => note.id === "melee-contact" && note.text.includes(passThrough));
}
