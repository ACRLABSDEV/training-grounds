export const rate = 48000;
export const defaultVolume = 75;

export const impacts = {
  mh_hit: "Main hand · mace",
  oh_hit: "Off hand · axe",
  bloodthirst: "Bloodthirst",
  whirlwind_mh: "Whirlwind · mace",
  whirlwind_oh: "Whirlwind · axe",
  heroic_strike: "Heroic Strike",
  cleave: "Cleave",
  execute: "Execute",
  overpower: "Overpower",
  hamstring: "Hamstring",
  windfury: "Windfury",
  extra_attack: "Extra attack",
  intercept_hit: "Intercept · contact",
  item_proc: "Trinket proc",
  explosive: "Dynamite · blast",
};

export type Impact = keyof typeof impacts;

function voice(label: string, peak: number, seconds: number, variants = 2) {
  return { label, peak, seconds, variants };
}

function strikes() {
  const list = {} as Record<Impact | `${Impact}_crit`, ReturnType<typeof voice>>;
  for (const key of Object.keys(impacts) as Impact[]) {
    const white = key === "mh_hit" || key === "oh_hit";
    const level = {
      mh_hit: -15.8, oh_hit: -16.7, bloodthirst: -14, execute: -12.6,
      whirlwind_mh: -15.4, whirlwind_oh: -16.1, heroic_strike: -14.5, cleave: -15,
      overpower: -14.8, hamstring: -17.2, windfury: -17, extra_attack: -17.8,
      intercept_hit: -16, item_proc: -22.5, explosive: -14.4,
    }[key];
    const duration = key === "explosive" ? 0.96 : white ? 0.34 : 0.52;
    const variants = white ? 8 : 3;
    list[key] = voice(impacts[key] + " · hit", level, duration, variants);
    list[`${key}_crit`] = voice(impacts[key] + " · crit", level + 8.4, duration + 0.19, variants);
  }
  return list;
}

const blows = {
  trail_mh: voice("Mace · wind-up", -30, 0.144, 5),
  trail_oh: voice("Axe · wind-up", -31, 0.132, 5),
  spin: voice("Whirlwind · sweep", -25, 0.18, 3),
  mh_glance: voice("Main hand · glance", -21, 0.21, 7),
  oh_glance: voice("Off hand · glance", -22, 0.19, 7),
  mh_miss: voice("Main hand · miss", -22, 0.26, 5),
  oh_miss: voice("Off hand · miss", -23, 0.22, 5),
  mh_dodge: voice("Main hand · dodge", -20, 0.25, 5),
  oh_dodge: voice("Off hand · dodge", -21, 0.22, 5),
  parry: voice("Parry", -18, 0.35, 4),
  block: voice("Block", -19, 0.24, 4),
};

const abilities = {
  rend: voice("Rend · cut", -16.5, 0.36, 3),
  rend_tick: voice("Rend · tick", -27, 0.19, 4),
  deep_wounds: voice("Deep Wounds · tick", -29, 0.18, 4),
  sunder_armor: voice("Sunder Armor", -16.2, 0.4, 4),
  battle_shout: voice("Battle Shout", -15.5, 0.86, 3),
  demoralizing_shout: voice("Demoralizing Shout", -16, 0.81),
  bloodrage: voice("Bloodrage", -19, 0.45),
  berserker_rage: voice("Berserker Rage", -18, 0.52),
  reckless_swings: voice("Reckless Swings", -19, 0.45),
  recklessness: voice("Recklessness", -17, 0.65),
  death_wish: voice("Death Wish", -17, 0.69),
  berserking: voice("Berserking", -18, 0.58),
  potion: voice("Rage potion", -19, 0.58),
  fuse: voice("Dynamite · fuse", -24, 0.19),
  charge: voice("Charge", -18, 0.58),
  intercept: voice("Intercept · dash", -18, 0.52),
  trinket: voice("On-use trinket", -20, 0.42),
  battle_stance: voice("Battle Stance", -21, 0.27),
  defensive_stance: voice("Defensive Stance", -21, 0.3),
  berserker_stance: voice("Berserker Stance", -21, 0.27),
  flurry: voice("Flurry", -25, 0.42, 3),
  enrage: voice("Enrage", -20, 0.42),
  holy_strength: voice("Holy Strength", -24, 0.44),
  proc: voice("Other proc", -26, 0.31),
};

const states = {
  pull: voice("Pull", -18, 0.82),
  execute_phase: voice("Execute range", -17.5, 1.03),
  kill: voice("Kill · bindings break", -17.5, 0.68),
  fall: voice("Kill · ground impact", -12.5, 1.35),
  queue: voice("Heroic Strike queued", -23, 0.33),
  cleave_queue: voice("Cleave queued", -23, 0.32),
  cancel: voice("Queue cleared", -25, 0.21),
  cap: voice("Rage capped", -21.5, 0.4),
  press: voice("Button press", -32, 0.073, 4),
  deny_rage: voice("Refused · rage", -26, 0.135, 3),
  deny_time: voice("Refused · cooldown", -28, 0.14, 3),
  deny_range: voice("Refused · range", -26, 0.18, 3),
  deny_stance: voice("Refused · stance", -27, 0.16, 3),
  deny_queue: voice("Refused · already queued", -27, 0.15, 3),
  deny_other: voice("Refused · unavailable", -28, 0.13, 3),
  step: voice("Boot on clay", -26, 0.23, 5),
  yard: voice("Wind in the pines", -36, 13.91, 1),
  banners: voice("Banners, leaves and swifts", -40, 23.71, 1),
};

export const catalog = { ...strikes(), ...blows, ...abilities, ...states };
export type Kind = keyof typeof catalog;
export const kinds = Object.keys(catalog) as Kind[];
export const isBed = (kind: Kind) => kind === "yard" || kind === "banners";
export const groups = [
  { label: "Hands and strikes", keys: kinds.filter((id) => !(id in abilities || id in states)) },
  { label: "Abilities and procs", keys: Object.keys(abilities) as Kind[] },
  { label: "Fight, controls and yard", keys: Object.keys(states) as Kind[] },
];

export type Stereo = [Float32Array, Float32Array];
export type Bank<T> = Record<Kind, T[]>;
