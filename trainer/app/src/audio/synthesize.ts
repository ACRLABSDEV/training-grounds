import { catalog, impacts, isBed, kinds, type Bank, type Impact, type Kind, type Stereo } from "./catalog";
import { air, chips, glance, strike, timber } from "./impact";
import { foley } from "./foley";
import { Instrument } from "./instrument";
import { throat, wind } from "./yard";

function voice(s: Instrument, id: Kind) {
  const base = id.replace(/_crit$/, "");
  if (Object.hasOwn(impacts, base)) return strike(s, base as Impact, id !== base);
  switch (id) {
    case "yard":
    case "banners":
      return wind(s, id === "banners");
    case "trail_mh":
    case "trail_oh":
    case "spin": {
      const off = id === "trail_oh";
      const dir = off ? -1 : 1;
      s.brush(0, (off ? 496 : 213) * s.pitch, 1, 0.017, dir * 0.44, off ? 2264 : 927,
        id === "spin" ? 0.039 : 0.051, 1.19, -dir * 0.16);
      if (id === "spin") s.brush(0.019, 163, 1, 0.024, -0.55, 770, 0.031, 1.6, 0.41);
      break;
    }
    case "mh_glance":
    case "oh_glance":
      return glance(s, id === "oh_glance");
    case "mh_miss":
    case "oh_miss":
    case "mh_dodge":
    case "oh_dodge":
      return air(s, id.startsWith("oh"), id.endsWith("dodge"));
    case "block":
      timber(s, 0, 1, -0.2, 0.73);
      s.chime(0.003, 630, 0.32, 0.032, 0.29);
      break;
    case "parry":
      s.chime(0, 1513, 1, 0.07, 0.17);
      s.brush(0, 4158, 0.9, 0.024, -0.29, 914, 0.0015, 1.7, 0.21);
      break;
    case "sunder_armor":
      timber(s, 0, 0.8, 0.11, 0.91);
      s.chime(0, 669, 0.68, 0.048, 0);
      s.chime(0.042, 453, 0.53, 0.043, -0.24);
      s.brush(0.009, 3201, 0.62, 0.053, 0, 310, 0.004);
      chips(s, 0.017, 15, 0.43, 0.166);
      break;
    case "rend":
      timber(s, 0, 0.54, 0.21, 1.15);
      for (const at of [0, 0.043, 0.084]) {
        s.brush(at, 2230, 0.89, 0.024, 0.27, 276, 0.002, 1.83, -0.36);
        s.mode(at + 0.004, 514, 0.44, 0.019, 0, 135);
      }
      break;
    case "rend_tick":
    case "deep_wounds": {
      const f = id === "rend_tick" ? 437 : 305;
      s.brush(0, f * 2, 0.64, 0.017, 0.07, 181);
      s.mode(0.001, f * s.pitch, 1, 0.019, -0.08, f * 0.46);
      s.mode(0.012, f * 0.46, 0.49, 0.026, 0, f * 0.79);
      break;
    }
    case "battle_shout":
    case "demoralizing_shout":
      throat(s, id === "battle_shout" ? "rally" : "warning");
      break;
    case "berserker_rage":
    case "enrage":
    case "berserking":
      throat(s, id === "berserking" ? "rush" : "snarl");
      if (id === "berserker_rage") s.brush(0, 244, 0.71, 0.105, 0, 971, 0.014);
      if (id === "berserking") {
        for (const at of [0, 0.099, 0.176]) timber(s, at, 0.55, 0.2 - at * 2, 0.86 + at * 4);
      }
      break;
    case "bloodrage":
      for (const at of [0, 0.076, 0.182]) {
        s.mode(at, 204, 1, 0.049, 0, 82);
        s.brush(at, 1230, 0.48, 0.025, 0.14, 213, 0.005);
      }
      break;
    case "death_wish":
      s.mode(0, 128, 1, 0.126, 0, 66);
      for (const side of [-0.38, 0.38]) {
        s.brush(0, 243, 0.69, 0.108, 0, 1630, 0.085, 1.8, side);
        s.mode(0.041, 246 + side * 7, 0.39, 0.137, side, 159, 0.077);
      }
      break;
    case "recklessness":
      for (const [i, hz] of [470, 708, 941, 1412].entries())
        s.chime(i * 0.033, hz, 0.82 - i * 0.11, 0.126, i * 0.19 - 0.28);
      break;
    case "reckless_swings":
      for (let i = 0; i < 4; i++) {
        const side = i % 2 ? -0.36 : 0.36;
        s.brush(i * 0.046, 2825, 0.79, 0.021, side, 211);
        s.mode(i * 0.046, 221 + 93 * i, 0.81, 0.035, side, 143 + 32 * i);
      }
      break;
    case "potion":
      s.chime(0, 1680, 0.58, 0.055, 0.16);
      s.mode(0, 654, 0.9, 0.015, 0.11, 1024);
      for (const at of [0.065, 0.089, 0.148, 0.223, 0.266, 0.329, 0.35]) {
        const f = s.between(197, 517);
        s.mode(at, f, 0.69, 0.019, s.between(-0.16, 0.16), f * 2.43, 0.005);
        s.brush(at, 462, 0.36, 0.022);
      }
      break;
    case "fuse":
      s.brush(0, 4700, 0.67, 0.065, 0.21, 1150, 0.002, 0.84, -0.08);
      chips(s, 0, 14, 0.74, 0.13);
      break;
    case "trinket":
      s.chime(0, 1032, 0.91, 0.074, 0.13);
      s.chime(0.049, 784, 0.61, 0.066, -0.2);
      break;
    case "battle_stance":
    case "defensive_stance":
    case "berserker_stance": {
      const pair = { battle_stance: [511, 767], defensive_stance: [331, 246], berserker_stance: [761, 381] }[id];
      for (const [i, hz] of pair.entries()) {
        s.chime(i * 0.058, hz, 0.67, 0.034, -0.16 + i * 0.32);
        s.brush(i * 0.058, 771, 0.68, 0.011);
      }
      break;
    }
    case "flurry":
      for (const [i, side] of [-0.5, 0.5, -0.5].entries())
        s.brush(i * 0.135, 1844, 1, 0.023, side, 538, 0.012, 2.2, -side);
      break;
    case "holy_strength":
      s.chime(0, 496, 0.76, 0.085, -0.23);
      s.chime(0.046, 739, 0.59, 0.081, 0.21);
      s.brush(0, 197, 0.41, 0.072, 0, 988, 0.053);
      break;
    case "proc":
      s.brush(0, 751, 0.8, 0.029, 0, 1845, 0.008);
      s.chime(0, 1061, 0.47, 0.067, 0.23);
      break;
    case "pull":
    case "execute_phase": {
      const end = id === "execute_phase";
      for (const [i, f] of (end ? [197, 147, 98] : [123, 184]).entries()) {
        const t = i * 0.146;
        s.mode(t, f, 0.77, 0.132, -0.09);
        s.chime(t, 2 * f, 0.44, 0.162, -0.36);
        s.brush(t, 346, 0.39, 0.035);
      }
      break;
    }
    case "kill":
      s.brush(0, 905, 1, 0.123, 0, 105, 0.0014, 2.3);
      s.mode(0, 261, 0.7, 0.131, 0, 84);
      for (const [i, at] of [0.036, 0.069, 0.093, 0.116, 0.137, 0.152, 0.165].entries()) {
        s.brush(at, 1810 - 110 * i, 0.82, 0.008, 0.22 - 0.04 * i, 481);
        s.mode(at, 267 + 28 * i, 0.54, 0.014, -0.12, 116);
      }
      s.brush(0.169, 462, 0.54, 0.061, 0.22, 133, 0.266, 1.92, -0.32);
      s.chime(0.136, 622, 0.43, 0.084, -0.35);
      s.chime(0.258, 457, 0.57, 0.082, 0.34);
      chips(s, 0.015, 31, 0.35, 0.47);
      break;
    case "fall":
      timber(s, 0, 1.23, 0, 0.67);
      s.mode(0, 93, 1.31, 0.165, 0, 54);
      s.brush(0, 359, 1.14, 0.162, 0, 53);
      s.chime(0.036, 213, 0.83, 0.261, -0.19);
      s.chime(0.152, 515, 0.38, 0.128, 0.39);
      timber(s, 0.203, 0.42, -0.31, 0.79);
      for (const [i, at] of [0.278, 0.419, 0.511, 0.57].entries()) {
        s.brush(at, 1418, 0.37 / (i + 1), 0.016, 0.27 + i * 0.1, 418);
        s.chime(at, i ? 368 : 552, 0.33 / (i + 1), i ? 0.155 : 0.091, 0.17 + i * 0.09);
      }
      chips(s, 0, 52, 0.45, 0.57);
      break;
    case "queue":
    case "cleave_queue":
    case "cancel": {
      const release = id === "cancel";
      const f = id === "cleave_queue" ? 717 : 954;
      const latch = release ? 0.063 : 0.073;
      s.chime(0, release ? f : f / 2, 0.87, 0.024, 0.12);
      s.chime(latch, release ? f / 2 : f, 0.83, release ? 0.018 : 0.054, 0.16);
      s.brush(latch - 0.007, 1852, 0.76, 0.01);
      break;
    }
    case "cap":
      s.mode(0, 198, 1, 0.053, 0, 411);
      s.chime(0.049, 813, 0.74, 0.049, 0.19);
      s.chime(0.122, 813, 0.63, 0.035, -0.19);
      break;
    case "press":
      s.brush(0, 1203, 0.76, 0.004);
      s.mode(0, 711 * s.pitch, 0.7, 0.008, 0, 406);
      break;
    case "deny_time":
    case "deny_rage":
    case "deny_range":
    case "deny_stance":
    case "deny_queue":
    case "deny_other": {
      const f = { deny_rage: 249, deny_time: 528, deny_range: 311, deny_stance: 462, deny_queue: 714, deny_other: 379 }[id];
      s.brush(0, f * 1.7, 0.44, 0.012);
      s.mode(0, f * s.pitch, 0.78, 0.018, 0, f * 0.69);
      if (id === "deny_range") s.brush(0.001, 1331, 0.57, 0.03, 0, 218, 0.013);
      if (id === "deny_stance" || id === "deny_queue") s.mode(0.048, f * 0.66, 0.51, 0.014);
      break;
    }
    default:
      return foley(s, id);
  }
}

export function synthesize(kind: Kind, variant: number) {
  const spec = catalog[kind];
  let seed = variant + 1;
  for (const ch of kind) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const s = new Instrument(spec.seconds, seed);
  voice(s, kind);
  if (!isBed(kind)) s.space(kind.endsWith("_crit") ? 0.147 : 0.088);
  return s.finish(spec.peak, isBed(kind));
}

export function synthesizeBank() {
  const bank = {} as Bank<Stereo>;
  for (const kind of kinds)
    bank[kind] = Array.from({ length: catalog[kind].variants }, (_, i) => synthesize(kind, i));
  return bank;
}
