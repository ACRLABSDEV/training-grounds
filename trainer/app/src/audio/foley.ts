import type { Kind } from "./catalog";
import { chips, timber } from "./impact";
import type { Instrument } from "./instrument";
import { throat } from "./yard";

function buckle(s: Instrument, at: number, amount: number, pitch = 1) {
  const f = pitch * s.between(0.94, 1.06);
  s.brush(at, 2160 * f, amount, 0.004, 0, 1300);
  s.chime(at + 0.004, 1420 * f, amount * 0.47, 0.018, 0.09);
  s.chime(at + s.between(0.017, 0.031), 900 * f, amount * 0.58, 0.015, -0.12);
}

function boot(s: Instrument, at: number, force: number, pitch: number) {
  const f = pitch * s.pitch;
  const toe = at + s.between(0.017, 0.033);
  s.mode(at, 177 * f, 0.81 * force, 0.03, 0, 78 * f);
  s.brush(at, 252 * f, 0.98 * force, 0.019, 0, 104 * f, 0.0004, 1.83);
  s.brush(at, 702 * f, 0.57 * force, 0.011, 0, 310 * f);
  s.brush(toe, 1230 * f, 0.47 * force, 0.02, 0, 361 * f, 0.002);
  s.mode(toe, 286 * f, 0.26 * force, 0.012, 0, 167 * f);
  chips(s, toe, 9, 0.19 * force, 0.057);
  buckle(s, at + s.between(0.036, 0.063), force * 0.31);
}

export function foley(s: Instrument, id: Kind) {
  switch (id) {
    case "intercept":
    case "charge": {
      const rush = id === "intercept";
      boot(s, 0, 1, rush ? 1.1 : 0.89);
      buckle(s, 0.022, 0.67, rush ? 1.31 : 0.79);
      s.mode(0, rush ? 307 : 173, 0.72, 0.074, 0, rush ? 153 : 76);
      for (const side of [-1, 1]) {
        const base = rush ? 512 : 298;
        s.brush(0, base, 0.68, 0.488, 0, base * 2.32, 0.107, 1.78, side * 0.75);
        s.brush(0.037, 97, 0.43, 0.53, side * 0.37, 183, 0.09, 2.36, -side * 0.5);
        for (let i = 0; i < 6; i++) {
          const at = 0.053 + i * 0.144 + s.between(0, 0.036);
          s.brush(at, 1738, 0.38, 0.056, side * 0.44, 294, 0.041, 1.17, side * 0.81);
        }
      }
      if (rush) s.chime(0.044, 715, 0.56, 0.086, 0.13);
      break;
    }
    case "step":
      boot(s, 0, 1, 1);
      break;
    case "heel":
      boot(s, 0, 0.72, 1.17);
      s.brush(0.033, 621, 0.69, 0.024, 0, 214, 0.021, 1.6);
      s.mode(0.058, 133, 0.64, 0.028, 0, 72);
      break;
    case "scuff":
    case "pivot": {
      const pivot = id === "pivot";
      boot(s, 0, pivot ? 0.29 : 0.61, pivot ? 1.35 : 1.08);
      s.brush(0, pivot ? 891 : 1704, 0.74, 0.04, 0, 352, 0.022, 1.17);
      s.brush(0.026, 340, 0.42, 0.021, 0, pivot ? 1270 : 204, 0.019);
      chips(s, 0.003, 17, 0.17, 0.099);
      break;
    }
    case "jump":
      boot(s, 0, 0.79, 1.21);
      s.brush(0, 221, 0.82, 0.056, 0, 1093, 0.065, 1.91);
      s.brush(0.046, 426, 0.57, 0.046, -0.2, 950, 0.021, 1.6, 0.23);
      buckle(s, 0.059, 0.64, 1.15);
      break;
    case "arrive":
    case "land":
      boot(s, 0, 1.06, 0.83);
      s.mode(0.004, 129, 1.09, 0.076, 0, 59, 0.005);
      s.brush(0.006, 190, 1.26, 0.062, 0, 76, 0.004);
      s.brush(0.058, 497, 0.49, 0.039, 0, 161, 0.024);
      if (id === "arrive") s.brush(0, 2517, 0.96, 0.046, 0.2, 187, 0.006, 2.21, -0.24);
      else chips(s, 0.021, 27, 0.22, 0.224);
      break;
    case "buffered":
      buckle(s, 0, 0.64, 0.93);
      s.mode(0, 701, 1, 0.014, 0, 536);
      s.mode(0.042, 1071, 0.67, 0.022, 0, 1112);
      break;
    case "opening":
      s.brush(0, 453, 0.76, 0.052, -0.19, 1670, 0.032, 3.1, 0.19);
      s.chime(0.047, 884, 0.81, 0.043, -0.15);
      s.chime(0.108, 1563, 1, 0.065, 0.08);
      break;
    case "melee_lost":
    case "engaged": {
      const lost = id === "melee_lost";
      s.brush(0, lost ? 1257 : 323, 0.72, 0.024, 0, lost ? 183 : 1148, 0.006);
      s.chime(0, lost ? 720 : 358, 0.71, 0.023, 0);
      s.chime(lost ? 0.068 : 0.036, lost ? 358 : 720, 0.91, lost ? 0.039 : 0.022, 0);
      break;
    }
    case "facing_lost":
      for (const at of [0, 0.064]) {
        s.brush(at, 1834, 0.73, 0.025, 0, 267, 0.002, 1.47);
        s.mode(at, 1127 * s.pitch, 0.53, 0.027, 0, 641);
      }
      break;
    case "health_lost":
      s.mode(0, 176, 1.23, 0.062, 0, 61);
      s.brush(0, 470, 1, 0.052, 0, 93, 0.003);
      s.brush(0.037, 1134, 0.47, 0.039, 0, 132, 0.006);
      break;
    case "heal":
      s.mode(0, 357 * s.pitch, 0.81, 0.052, 0, 574);
      s.brush(0, 509, 0.47, 0.069, 0, 1421, 0.035, 3);
      s.chime(0.064, 882, 0.36, 0.062, -0.17);
      break;
    case "marker":
      s.chime(0, 579, 0.84, 0.037, 0);
      s.chime(0.092, 579, 1, 0.073, 0);
      break;
    case "casting":
      s.brush(0, 391, 1, 0.066, 0, 2612, 0.095, 4);
      s.chime(0.019, 824, 0.71, 0.08, 0);
      break;
    case "cast_stopped":
      s.mode(0, 824, 1, 0.031, 0, 195);
      s.brush(0, 2612, 0.89, 0.037, 0, 391, 0.004, 1.34);
      buckle(s, 0.044, 0.56, 0.68);
      break;
    case "interrupt":
      s.brush(0, 2612, 0.87, 0.027, 0, 397, 0.002, 1.8);
      s.chime(0.023, 824, 0.73, 0.023, -0.1);
      s.chime(0.069, 1236, 1, 0.036, 0.1);
      chips(s, 0.013, 9, 0.27, 0.107);
      break;
    case "area":
      s.mode(0, 145, 1, 0.082, 0, 183);
      s.brush(0, 178, 0.97, 0.077, 0, 557, 0.097);
      chips(s, 0.015, 12, 0.26, 0.18);
      break;
    case "equip_shield":
    case "equip_axe":
    case "guard": {
      const axe = id === "equip_axe";
      const guard = id === "guard";
      const f = axe ? 1342 : guard ? 298 : 448;
      buckle(s, 0, 0.89);
      s.brush(0, axe ? 271 : 1550, 0.73, 0.037, 0, axe ? 2263 : 276, 0.029);
      s.chime(0.073, f, 0.86, guard ? 0.134 : 0.053, -0.22);
      timber(s, 0.074, 0.76, -0.18, axe ? 1.43 : 0.74);
      if (guard) s.chime(0.147, 453, 0.54, 0.091, 0.21);
      break;
    }
    case "disarm":
      for (const [i, f] of [1506, 1058, 732, 428].entries()) s.chime(0.044 * i, f, 1 - i * 0.12, 0.06, 0.15 - i * 0.12);
      s.brush(0, 2650, 0.78, 0.058, 0, 266, 0.016);
      break;
    case "taunt":
      throat(s, "snarl");
      s.chime(0.12, 484, 0.51, 0.043, 0.14);
      break;
    case "howl":
      throat(s, "warning");
      s.mode(0.012, 580, 0.29, 0.113, 0, 931, 0.094);
      s.brush(0, 2030, 0.22, 0.17, 0, 393, 0.014, 1.73);
      break;
    default:
      throw Error("Unknown sound " + id);
  }
}
