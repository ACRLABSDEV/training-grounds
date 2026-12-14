import type { Finding, NamedCount } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";

export function recordUnboundUses(profile: Profile, uses: NamedCount[], keys: Map<string, string>) {
  const findings: Finding[] = uses
    .filter(({ name, count }) => count > 0 && !keys.has(name))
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
