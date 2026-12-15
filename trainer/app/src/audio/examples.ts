import { catalog, isBed, kinds, type Kind } from "./catalog";
import { variations, type Note } from "./score";

type Beat = [number, Kind, number?, number?];
export type Example = "mix" | "isolated" | "stress" | "variants" | "recognition";
const buffs: Kind[] = ["death_wish", "recklessness", "berserking", "berserker_rage",
  "bloodrage", "reckless_swings", "potion", "battle_shout", "flurry"];

export const bed: Beat[] = [[0, "yard"], [0, "banners"]];
const demo: Beat[] = [
  ...bed, [0.03, "scuff", -0.4], [0.12, "battle_shout"], [0.38, "scuff", -0.23],
  [0.69, "intercept", 0, 0.53], [0.69, "pull"], [1.22, "arrive"],
  [1.22, "mh_hit"], [1.64, "oh_glance"], [1.91, "queue"], [2.21, "bloodthirst"],
  [2.8, "oh_dodge"], [2.8, "opening"], [3.09, "battle_stance"], [3.36, "overpower"], [3.89, "berserker_stance"],
  [4.09, "heroic_strike_crit"], [4.09, "flurry"], [4.19, "windfury"], [4.62, "deep_wounds"],
  [4.88, "death_wish"], [5.12, "oh_hit"], [5.73, "spin"], [5.8, "whirlwind_mh"],
  [5.8, "whirlwind_oh_crit"], [6.18, "cap"], [6.54, "mh_miss"], [6.89, "execute_phase"],
  [7.46, "oh_hit"], [7.85, "trail_mh"], [7.95, "execute_crit"], [7.95, "kill"], [7.95 + 16 / 30, "fall"],
];

function solos(variants: boolean) {
  const sequence: Beat[] = [];
  let t = 0.1;
  for (const kind of kinds) {
    if (isBed(kind)) continue;
    const { seconds, variants: count } = catalog[kind];
    for (let i = 0; i < (variants ? count : 1); i++) {
      sequence.push([t, kind]);
      t += Math.max(0.18, seconds) + 0.08;
    }
  }
  return sequence;
}

function recognition() {
  const rounds: (Kind | [Kind, Kind])[] = [
    "oh_hit", "mh_miss", "mh_hit_crit", "oh_hit_crit", "oh_miss",
    "mh_hit", "mh_hit_crit", "oh_hit", "oh_hit_crit", "mh_miss",
    "execute", ["whirlwind_mh", "whirlwind_oh"], "bloodthirst_crit", "bloodthirst",
    ["whirlwind_mh_crit", "whirlwind_oh"], "execute_crit", ["whirlwind_mh", "whirlwind_oh_crit"],
    "execute", "execute_crit", "bloodthirst",
  ];
  const beats: Beat[] = [];
  rounds.forEach((kind, i) => {
    const t = 1 + 2 * i;
    if (Array.isArray(kind)) beats.push([t - 1 / 15, "spin"], [t, kind[0]], [t, kind[1]]);
    else beats.push([t, kind]);
  });
  return sequence(beats);
}

export function sequence(beats: Beat[], origin: "state" | "preview" = "preview"): Note[] {
  const take = variations();
  return beats.map(([at, kind, pan, span]) => ({
    event: { kind: origin, id: kind, t: at },
    kind, startTime: at, contactTime: at, variant: take(kind), gain: 1, pan, span,
  }));
}

export function example(id: Example | Kind) {
  if (id === "mix") return sequence(demo);
  if (id === "recognition") return recognition();
  if (id === "isolated" || id === "variants") return sequence(solos(id === "variants"));
  if (id === "stress") {
    return sequence([
      ...bed,
      ...buffs.map((kind): Beat => [0.51, kind]),
      [0.51, "whirlwind_mh_crit"], [0.51, "whirlwind_oh_crit"], [0.51, "item_proc"],
      [0.51, "windfury_crit"], [0.51, "mh_glance"], [1.38, "oh_hit"],
    ]);
  }
  return sequence([[0, id]]);
}

export function duration(notes: readonly Note[]) {
  return notes.reduce((end, { kind, startTime, span }) => Math.max(end,
    startTime + (isBed(kind) ? 0 : Math.min(catalog[kind].seconds, span ?? Infinity)) + 0.07), 0);
}
