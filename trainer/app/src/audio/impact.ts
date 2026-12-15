import type { Impact } from "./catalog";
import type { Instrument } from "./instrument";

export function chips(s: Instrument, at: number, count: number, amp: number, span: number) {
  for (let i = 0; i < count; i++) {
    const t = at + s.rng() ** 1.7 * span;
    const f = s.between(780, 4200);
    const pan = s.between(-0.54, 0.54);
    const gain = amp * s.between(0.24, 1);
    s.brush(t, f, gain, s.between(0.002, 0.007), pan);
    s.mode(t, f * 0.46, gain * 0.58, s.between(0.005, 0.016), pan);
  }
}

export function timber(s: Instrument, at: number, amp: number, pan: number, pitch: number) {
  const f = pitch * s.pitch;
  s.mode(at, 182 * f, amp * 0.65, 0.055, pan * 0.5, 117 * f);
  s.mode(at, 246 * f, amp * 0.51, 0.036, pan);
  s.mode(at, 388 * f, amp * 0.38, 0.019, pan);
  s.mode(at, 538 * f, amp * s.between(0.18, 0.37), 0.022, pan);
  s.brush(at, 314 * f, amp * 0.48, 0.026, pan, 189 * f, 0.0013);
  s.brush(at, 825 * f, amp * 0.58, 0.012, pan, 492 * f);
}

function mace(s: Instrument, pan: number) {
  timber(s, 0, 1, pan, 1);
  s.brush(0, 2400, 0.61, 0.0042, pan, 1270);
  s.chime(0.001, 763, 0.26, 0.05, pan);
  s.mode(0.004, 1182 * s.pitch, 0.11, 0.07, -pan);
  s.brush(s.between(0.011, 0.023), 566, 0.21, 0.016, -pan);
  chips(s, 0.005, 4, 0.15, 0.049);
}

function axe(s: Instrument, pan: number) {
  timber(s, 0, 0.59, pan, 1.46);
  s.brush(0, 4160, 0.85, 0.006, pan, 1620, 0.00021);
  s.brush(0.0017, 2597, 0.49, 0.019, pan, 836, 0.002, 1.4);
  s.chime(0, 1433, 0.41, 0.062, pan);
  s.mode(0.003, 3189 * s.pitch, 0.1, 0.039, pan);
  s.mode(s.between(0.006, 0.01), 657 * s.pitch, 0.21, 0.033, -pan);
  chips(s, 0.003, 6, 0.18, 0.052);
}

function fracture(s: Instrument, pan: number) {
  const knot = s.between(0.0036, 0.0074);
  s.brush(0, 3100, 0.69, 0.008, pan, 740);
  const off = pan < 0;
  s.mode(knot, off ? 171 : 143, off ? 0.88 : 1.13, 0.093, 0, off ? 86 : 68, 0.003);
  s.mode(knot, 226 * s.pitch, 0.48, 0.087, pan, 139, 0.004);
  s.brush(knot, 186, off ? 0.57 : 0.74, 0.064, 0, 78, 0.002);
  s.brush(0.013, 684, 0.42, 0.035, -pan, 213);
  s.chime(0.022, off ? 1208 : 512, off ? 0.33 : 0.19, 0.094, -pan);
  if (off) s.brush(0.041, 2984, 0.4, 0.031, -0.21, 804, 0.0018, 2.5);
  chips(s, 0.009, 13, 0.34, 0.114);
}

export function air(s: Instrument, off: boolean, dodge: boolean) {
  const pan = off ? -0.38 : 0.38;
  const f = (off ? 1430 : 771) * s.pitch;
  s.brush(0, f, 0.73, 0.036, pan, 167, 0.019, 0.87, -pan);
  s.brush(0, f * 2, 0.31, 0.031, pan, f * 0.48, 0.008, 1.4, -pan);
  if (dodge) {
    s.brush(0.053, 370, 0.97, 0.023, -pan, f * 2.6, 0.017, 2.6, pan);
    s.brush(0.068, 1834, 0.34, 0.033, -pan, 570, 0.004);
  }
}

export function glance(s: Instrument, off: boolean) {
  const pan = off ? -0.19 : 0.17;
  const f = (off ? 369 : 214) * s.pitch;
  s.brush(0, f * 1.16, 0.62, 0.015, pan, f * 0.48, 0.001, 1.5);
  s.mode(0, f, 0.92, 0.021, pan, f * 0.69);
  s.mode(0, f * 1.53, 0.29, 0.014, pan);
  s.brush(0.009, 1.81 * f, 0.23, 0.017, -pan, 206, 0.003, 1.26);
}

export function strike(s: Instrument, id: Impact, crit: boolean) {
  const off = id === "oh_hit" || id === "whirlwind_oh";
  const pan = (off ? -1 : 1) * s.between(0.135, 0.215);
  if (id !== "explosive" && id !== "item_proc" && id !== "pummel" && id !== "shield_bash" && id !== "thunder_clap") {
    if (off || id === "hamstring") axe(s, pan);
    else mace(s, pan);
  }
  if (crit) fracture(s, pan);
  switch (id) {
    case "bloodthirst":
      for (const at of [0, 0.132]) {
        const a = at ? 1.04 : 1;
        s.mode(at, 161, a, 0.061, 0, 74, 0.004);
        s.brush(at, 630, 0.64 * a, 0.043, -0.09, 107, 0.008, 2.35);
        s.mode(at + 0.012, 331, 0.33 * a, 0.034, -0.08, 141);
      }
      s.brush(0.081, 228, 0.68, 0.032, 0.17, 856, 0.037, 3.77, -0.15);
      s.mode(0.137, 392 * s.pitch, 0.71, 0.042, 0.05, 131, 0.002);
      s.brush(0.136, 1237, 0.44, 0.032, 0.05, 327, 0.004, 2.75);
      break;
    case "whirlwind_mh":
    case "whirlwind_oh": {
      const dir = off ? -1 : 1;
      s.brush(0, off ? 2650 : 880, 0.69, 0.06, dir * 0.46, off ? 680 : 161, 0.019, 1.38, -dir * 0.54);
      s.brush(off ? 0.082 : 0.045, off ? 564 : 203, 0.41, 0.042, -dir * 0.5, off ? 2240 : 951,
        0.036, 2, dir * 0.47);
      s.brush(off ? 0.13 : 0.106, off ? 2616 : 1163, 0.42, 0.053, dir * 0.68, off ? 987 : 425,
        0.052, 3.4, -dir * 0.78);
      if (off) s.chime(0.046, 1647, 0.39, 0.049, -0.31);
      else timber(s, 0.008, 0.61, 0.2, 0.77);
      break;
    }
    case "heroic_strike":
    case "cleave":
      s.chime(0, 954, 0.57, 0.077, 0.18);
      s.chime(0.021, 1422, 0.32, 0.075, 0);
      s.brush(0.008, 3260, 0.48, 0.031, 0.31, 316, 0.004, 1.12, -0.38);
      if (id === "cleave") timber(s, 0.084, 0.62, -0.36, 1.24);
      break;
    case "execute":
      s.mode(0, 226, 1.4, 0.103, 0, 55, 0.0014);
      s.brush(0, 2030, 0.93, 0.043, 0, 145, 0.0003, 2.1);
      timber(s, 0.039, 1, 0, 0.71);
      s.brush(0.04, 145, 1.1, 0.082, 0, 62, 0.007);
      s.chime(0.058, 365, 0.46, 0.102, -0.12);
      s.mode(0.041, 738 * s.pitch, 0.57, 0.068, 0.12, 134, 0.004);
      s.brush(0.064, 3024, 0.56, 0.049, 0.26, 370, 0.01, 3.72, -0.19);
      s.brush(0.164, 145, 0.49, 0.081, 0, 62, 0.016);
      chips(s, 0.032, 17, 0.34, 0.154);
      break;
    case "overpower":
      s.brush(0, 467, 0.8, 0.038, -0.26, 2870, 0.018, 2.9, 0.28);
      s.chime(0.011, 884, 0.46, 0.04, -0.24);
      s.chime(0.053, 1563, 0.5, 0.079, 0.2);
      break;
    case "hamstring":
      for (const at of [0.017, 0.043, 0.078, 0.117]) {
        s.chime(at, s.between(1120, 1960), 0.4 - 2 * at, 0.023, 0.19 - 4 * at);
      }
      break;
    case "intercept_hit":
      s.brush(0, 107, 1.25, 0.062, 0, 265);
      s.chime(0.009, 534, 0.46, 0.045, -0.25);
      break;
    case "pummel":
      timber(s, 0, 1.34, 0.12, 0.93);
      s.brush(0, 2431, 0.87, 0.011, 0.06, 219, 0.0005, 1.93);
      s.mode(0.002, 246, 0.94, 0.028, 0, 92);
      s.brush(0.031, 430, 0.54, 0.037, 0, 103);
      break;
    case "shield_bash":
      timber(s, 0, 1.12, -0.28, 0.72);
      s.chime(0, 448, 0.97, 0.092, -0.25);
      s.chime(0.007, 251, 0.76, 0.061, -0.12);
      s.brush(0.017, 2446, 0.61, 0.031, -0.22, 610, 0.002, 1.32, 0.12);
      break;
    case "thunder_clap":
      s.mode(0, 171, 1.43, 0.127, 0, 64);
      s.brush(0, 4560, 0.78, 0.015, 0, 1302);
      for (const side of [-0.53, 0.53]) {
        s.brush(0, 486, 0.9, 0.093, 0, 119, 0.015, 1.38, side);
        timber(s, s.between(0.053, 0.103), 0.77, side, 0.72);
      }
      break;
    case "windfury":
    case "extra_attack":
      s.brush(0, 2007, 0.78, 0.033, -0.49, 420, 0.006, 2.4, 0.42);
      if (id === "windfury") {
        s.brush(0.086, 1920, 0.65, 0.044, 0.4, 331, 0.006, 3.15, -0.39);
        s.mode(0.025, 1276, 0.26, 0.039, -0.16, 658);
      }
      break;
    case "item_proc":
      for (const at of [0, 0.018, 0.165]) {
        const side = s.between(-0.34, 0.34);
        s.brush(at, 2874, 0.7, 0.008, side, 540);
        s.mode(at, s.between(1230, 1820), 0.36, 0.023, side, 318);
      }
      break;
    case "explosive":
      s.brush(0, 3600, 0.98, 0.009, 0, 420);
      s.mode(0, 148, 0.9, 0.095, 0, 48);
      for (const side of [-0.4, 0.4]) {
        s.brush(0.002, 230, 1.02, 0.112, side, 53, 0.005, 0.69);
        s.brush(0.004, 1208, 0.61, 0.066, side, 171, 0.004);
        chips(s, 0.061, 24, 0.27, 0.39);
      }
      break;
  }
}
