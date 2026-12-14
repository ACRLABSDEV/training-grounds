import type { SceneEvent } from "../../../contracts/scene";
import type { Snapshot } from "../../../contracts/engine";
import { box, layout, type Box } from "../hud/layout";

type Strike = Extract<SceneEvent, { kind: "damage" }>;

const rise = 30;
const gap = 10;
const regular = { width: 124, height: 48, life: 1.5, pitch: 60 };
const critical = { width: 220, height: 80, life: 2, pitch: 90 };
const avoided = {
  miss: "#ffb0ab",
  dodge: "#6fffea",
  parry: "#ff92cf",
  block: "#ffcb99",
};

function force(amount: number) {
  return Math.min(1, Math.max(0, amount) / 1500);
}

export function critImpact(event: SceneEvent) {
  if (event.kind !== "damage" || event.outcome !== "crit" || event.amount <= 0) return;
  return { contactTime: event.contactTime, strength: force(event.amount), hand: event.hand };
}

export function lettering(hit: Strike) {
  const { source, amount, outcome } = hit;
  const off = hit.hand === "off" || source === "oh_white" || source === "whirlwind_oh";
  const white =
    /^(mh_white|oh_white|extra_attack|main hand|off hand|white|swing|auto_attack)$/i.test(source);
  const proc = source === "item_proc" || source === "windfury" || source === "extra_attack";
  const label = String(Math.round(amount));
  const lane = off ? 1 : outcome === "tick" || proc ? -1 : 0;
  const tag = off
    ? "OH"
    : source === "windfury"
      ? "WF"
      : source === "extra_attack"
        ? "+1"
        : proc
          ? "PROC"
          : "";
  const face = (text: string, color: string, size: number, weight: number, italic = false) => ({
    text,
    color,
    size,
    weight,
    italic,
    off,
    tag,
    lane,
  });

  if (outcome === "miss" || outcome === "dodge" || outcome === "parry" || outcome === "block")
    return face(outcome.toUpperCase(), avoided[outcome], 27, 820);
  const bias = Math.round(3 * force(amount)) - 1;
  if (outcome === "tick") return face(label, "#86ffbd", 30 + bias, 640);
  if (outcome === "glance") return face(label, "#dfebfa", (off ? 29 : 32) + bias, 640, true);
  if (outcome === "crit") {
    const color = white ? (off ? "#a3ebff" : "#fff") : "#ffad40";
    return face(label + "!", color, 59 + Math.round(11 * force(amount)), 900);
  }
  if (white)
    return off ? face(label, "#a3ebff", 33 + bias, 680) : face(label, "#fff", 36 + bias, 640);
  return face(label, "#ffdf42", (proc ? 32 : off ? 35 : 38) + bias, 780);
}

export type Floater = {
  hit: Strike;
  face: ReturnType<typeof lettering>;
  start: number;
  column: number;
  row: number;
  shape: typeof regular;
};

export type TargetSpace = { x: number; bottom: number; pad?: Box };
const fallback = { x: 864, bottom: 367 };
const buffs = box(
  layout.buffs.left * 1728,
  layout.buffs.right * 1728,
  layout.buffs.top * 1117,
  layout.buffs.bottom * 1117,
);

function clear(a: Box, b: Box) {
  return (
    a.left >= b.right + gap ||
    b.left >= a.right + gap ||
    a.top >= b.bottom + gap ||
    b.top >= a.bottom + gap
  );
}

function position(word: Floater, space: TargetSpace, column: number, row: number, age: number) {
  const { width, height, pitch } = word.shape;
  const offset = word.shape === critical ? 268 * column : column * 134 + Math.sign(column) * 50;
  const x = space.x + offset;
  const bottom = space.bottom - row * pitch - (word.shape === critical ? 0 : age * rise);
  return box(x - width / 2, x + width / 2, bottom - height, bottom);
}

function arrange(active: Floater[], space: TargetSpace) {
  const occupied: Box[] = [];
  const crits = active.filter((w) => w.shape === critical);
  const normals = active.filter((w) => w.shape === regular);
  const lanes = new Map<number, Floater[]>();
  for (const word of [...crits, ...normals]) {
    const crit = word.shape === critical;
    function fits(column: number, row: number) {
      const bounds = position(word, space, column, row, 0);
      const path = crit ? bounds : { ...bounds, top: bounds.top - rise * regular.life };
      if (
        bounds.left < 0 ||
        bounds.right > 1728 ||
        path.top < 0 ||
        !clear(path, buffs) ||
        (space.pad && !clear(path, space.pad)) ||
        occupied.some((other, i) => !clear(other, i < crits.length ? path : bounds))
      )
        return false;
      word.column = column;
      word.row = row;
      occupied.push(bounds);
      if (!crit) {
        const lane = lanes.get(column) ?? [];
        lane.push(word);
        lanes.set(column, lane);
      }
      return true;
    }
    if (word.row >= 0) {
      if (crit && fits(word.column, word.row)) continue;
      if (
        !crit &&
        (!crits.length || word.column) &&
        [0, 1, 2, 3].some((row) => fits(word.column, row))
      )
        continue;
    }
    const side = word.face.lane || (crit ? 1 : -1);
    search: for (let n = crit || (!crits.length && !word.face.lane) ? 0 : 1; n <= 24; n++) {
      const column = n === 0 ? 0 : side * (n % 2 === 0 ? -n / 2 : (n + 1) / 2);
      for (let row = 0; row < 4; row++) {
        if (fits(column, row)) break search;
      }
    }
  }
  for (const lane of lanes.values()) {
    const rows = lane.map((word) => word.row).reverse();
    lane.forEach((word, i) => (word.row = rows[i]));
  }
}

function appearance(word: Floater, now: number, space: TargetSpace) {
  const age = now - word.start;
  const crit = word.shape === critical;
  const opacity = Math.min(
    1,
    crit ? 1 : 0.3 + (0.7 * age) / 0.1,
    Math.sqrt((word.shape.life - age) / 0.6),
  );
  const scale = crit ? 1 + 0.28 * Math.max(0, 1 - age / 0.16) ** 2 : 1;
  const flash = crit ? Math.max(0, 1 - age / 0.11) : 0;
  const b = position(word, space, word.column, word.row, age);
  return {
    ...word,
    opacity,
    scale,
    flash,
    bounds: box(b.left / 1728, b.right / 1728, b.top / 1117, b.bottom / 1117),
  };
}

export const fullBar = { health: 1, trail: 1, bite: 0 };

export function combatText() {
  let scheduled: Strike[] = [];
  let active: Floater[] = [];
  let health = 1;
  let start = -Infinity;
  let lost = 0;
  let bite = 0;
  const trace = (time: number) => Math.min(1, Math.max(0, (start + 0.56 - time) / 0.34));
  return (
    time: number,
    contacts: readonly SceneEvent[],
    snapshot?: Pick<Snapshot, "finished" | "targetHealthPct"> | null,
    space: TargetSpace = fallback,
  ) => {
    if (snapshot?.finished) {
      scheduled = [];
      active = [];
      return { words: [], health: 0, trail: 0, bite: 0 };
    }
    for (const event of contacts)
      if (event.kind === "damage" && Number.isFinite(event.contactTime)) scheduled.push(event);
    active = active.filter((word) => time - word.start < word.shape.life - 1e-9);
    const landed = scheduled.filter((hit) => hit.contactTime <= time);
    if (landed.length) {
      scheduled = scheduled.filter((hit) => hit.contactTime > time);
      for (const hit of landed)
        active.push({
          hit,
          face: lettering(hit),
          start: time,
          column: 0,
          row: -1,
          shape: hit.outcome === "crit" ? critical : regular,
        });
      const amount = landed.reduce((sum, event) => sum + Math.max(0, event.amount), 0);
      if (snapshot && amount > 0) {
        const next = Math.min(health, snapshot.targetHealthPct);
        lost = health + lost * trace(time) - next;
        bite = Math.max(bite * trace(time), 3 + force(amount) * 18);
        health = next;
        start = time;
      }
    }
    if (active.length) arrange(active, space);
    return {
      words: active.map((word) => appearance(word, time, space)),
      health,
      trail: health + lost * trace(time),
      bite: bite * trace(time),
    };
  };
}
