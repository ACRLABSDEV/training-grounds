import type { SceneEvent, SceneFrame } from "../../../contracts/scene";
import type { Snapshot } from "../../../contracts/engine";
import { box, layout, type Box } from "../hud/layout";

type Strike = Extract<SceneEvent, { kind: "damage" }>;

const rise = 60;
const gap = 10;
const regular = { width: 92, height: 36, life: 1.5 };
const critical = { width: 178, height: 74, life: 2 };
const row = critical.height + gap;
const handStep = (critical.width + gap) / 2;
const retreat = row / 0.25;
const extraRoom = 2 * row - regular.height - regular.life * rise - gap;
const rangeNotice = box(800, 928, 141, 166);
const approachingRange = { ...rangeNotice, bottom: rangeNotice.bottom + regular.height };
const avoided = {
  miss: "#fff9ee",
  dodge: "#b5f6ee",
  parry: "#ffd6ca",
  block: "#ffdeac",
};

function force(amount: number) {
  return Math.min(1, Math.max(0, amount) / 1500);
}

export function combatContacts(frame: SceneFrame, playback: readonly SceneEvent[]) {
  return frame.snapshot?.elapsed !== undefined && frame.events.length ? frame.events : playback;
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
    return face(outcome[0].toUpperCase() + outcome.slice(1), avoided[outcome], 29, 590);
  const bias = Math.round(3 * force(amount)) - 1;
  if (outcome === "tick")
    return {
      ...face(label, "#ffda87", 29 + bias, 520),
      tag: source === "rend" || source === "deep_wounds" ? "BLEED" : "TICK",
    };
  if (outcome === "glance") return face(label, "#e6e3df", (off ? 31 : 33) + bias, 520, true);
  const color = white ? (off ? "#edf5ff" : "#fffdf7") : "#ffe64c";
  if (outcome === "crit") return face(label, color, 54 + Math.round(4 * force(amount)), 640);
  return face(label, color, (proc ? 32 : off ? 35 : 36) + bias, 540);
}

export type Floater = {
  hit: Strike;
  face: ReturnType<typeof lettering>;
  start: number;
  column: number;
  lift: number;
  shape: typeof regular;
  strike?: number;
  liftAt?: number;
};

export type TargetSpace = {
  x: number;
  bottom: number;
  pad?: Box;
  zoom?: number;
  plate?: Box;
  buffs?: Box;
  spread?: number;
  range?: boolean;
};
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

function travel(word: Floater, age: number) {
  if (word.strike !== undefined && word.shape === critical)
    return Math.max(0, Math.min(row, (age - 1.25) * retreat));
  const lift = word.liftAt === undefined ? 0 :
    Math.max(0, Math.min(extraRoom, (word.start + age - word.liftAt) * retreat));
  return lift + (word.shape === regular ? age * rise : 0);
}

function position(word: Floater, space: TargetSpace, age: number) {
  const { column, shape } = word;
  const offset = word.strike ?? (space.spread !== undefined
    ? column * (regular.width + gap) / 2
    : column * (shape.width + gap) + Math.sign(column) * (critical.width - shape.width) / 2);
  const x = space.x + offset + (space.spread ?? 0);
  const bottom = space.bottom - word.lift - travel(word, age);
  return box(x - shape.width / 2, x + shape.width / 2, bottom - shape.height, bottom);
}

function path(word: Floater, space: TargetSpace) {
  const bounds = position(word, space, 0);
  bounds.top -= word.liftAt === undefined
    ? travel(word, word.shape.life)
    : extraRoom + (word.shape === regular ? regular.life * rise : 0);
  return bounds;
}

function nearBar(projection: TargetSpace, range: boolean): TargetSpace {
  const { plate, zoom = 0 } = projection;
  if (!plate) return { ...projection, range };
  if (plate.top < 270 && !zoom) return { ...projection, range };
  const x = plate.right - (layout.nameplate.right - layout.nameplate.left) * 1728 * 0.55;
  const side = plate.right + 410 <= 1728 ? 206 : -255;
  return {
    ...projection,
    x,
    bottom: Math.max(242, Math.min(448, plate.top - gap - 2 - (row + gap) * zoom)),
    spread: side * zoom,
    range,
  };
}

function strikeOffset(hit: Strike, events: readonly SceneEvent[]) {
  const command = hit.source.replace(/^whirlwind_(mh|oh)$/, "whirlwind");
  if (!/^(whirlwind|bloodthirst|execute|overpower|mortal_strike|slam)$/.test(command)) return;
  if (!events.some((e) => e.kind === "cast" && e.t === hit.t && e.command === command)) return;
  if (command !== "whirlwind") return 0;
  const other = events.find((e): e is Strike =>
    e.kind === "damage" && e.t === hit.t && e !== hit && /^whirlwind(_mh|_oh)?$/.test(e.source),
  );
  if (!other) return 0;
  const width = (e: Strike) => (e.outcome === "crit" ? critical : regular).width;
  const distance = (width(hit) + width(other) + 2 * gap) / 4;
  return hit.hand === "off" || hit.source === "whirlwind_oh" ? distance : -distance;
}

function reserve(word: Floater, others: Floater[], space: TargetSpace) {
  const crit = word.shape === critical;
  const side = word.face.lane || (crit ? 1 : -1);
  const center = crit || (!word.face.lane && !others.some((other) => other.shape === critical));
  const obstacles = [space.buffs ?? buffs];
  if (space.range) obstacles.push(rangeNotice);
  if (space.pad) obstacles.push(space.pad);
  if (space.plate) obstacles.push(space.plate);
  if (word.hit.outcome in avoided && word.strike === undefined && space.spread === 0) {
    const paired = side * (regular.width + critical.width + 2 * gap) / (2 * (regular.width + gap));
    for (const column of [0, side, -side, paired, -paired, 2 * side, -2 * side, 3 * side, -3 * side]) {
      word.column = column;
      const entry = position(word, space, 0);
      const swept = path(word, space);
      if (swept.top < 0 || swept.left < 0 || swept.right > 1728 ||
          obstacles.some((b) => !clear(swept, b)) || !clear(swept, rangeNotice)) continue;
      if (others.every((other) => {
        const age = word.start - other.start;
        if (age >= other.shape.life) return true;
        if (age >= 0 && other.shape === regular && other.liftAt === undefined)
          return clear(entry, position(other, space, age));
        return clear(swept, path(other, space));
      })) return true;
    }
  }
  if (word.strike !== undefined) {
    if (space.plate && space.plate.top >= row * 2 + gap)
      word.lift = Math.max(0, Math.ceil(space.bottom - space.plate.top + gap + 2));
    const entry = position(word, space, 0);
    const swept = path(word, space);
    if (
      swept.left >= 0 && swept.right <= 1728 && swept.top >= 0 &&
      obstacles.every((b) => clear(swept, b)) &&
      others.every((other) => {
        const age = word.start - other.start;
        return age >= other.shape.life - 1e-9 ||
          (other.strike !== undefined && age >= regular.life - 1e-9) ||
          clear(entry, path(other, space));
      })
    ) {
      if (crit)
        for (const other of others)
          if (other.liftAt === Infinity) other.liftAt = word.start + 1.25;
      return true;
    }
    word.strike = undefined;
  }
  const hud = obstacles.slice();
  const hasStrike = others.some((o) => o.strike !== undefined && word.start - o.start < regular.life);
  if (space.spread !== undefined) {
    const half = handStep + critical.width / 2;
    const height = critical.height + (hasStrike || !crit && space.spread === 0 ? 0 : row);
    const center = space.x + space.spread;
    obstacles.push(box(center - half, center + half, space.bottom - height, space.bottom));
  }
  const peers: Box[] = [];
  for (const other of others) {
    if (!crit && other.shape === regular && other.liftAt === undefined)
      peers.push(position(other, space, word.start - other.start));
    else obstacles.push(path(other, space));
  }
  const ceiling = space.spread === 0 ? Math.min(80, space.bottom * 0.22) : 0;
  const beside = space.spread !== undefined && others.some(o => o.strike !== undefined && o.shape === critical);
  for (let n = center ? 0 : beside ? 9 : 1; n <= 48; n++) {
    word.column = n === 0 ? 0 : side * (n % 2 === 0 ? -n / 2 : (n + 1) / 2);
    word.lift = 0;
    while (word.lift < space.bottom) {
      const swept = path(word, space);
      if (swept.left < 0 || swept.right > 1728 || swept.top < ceiling) break;
      const bounds = position(word, space, 0);
      const block = obstacles.find((b) => !clear(swept, b)) ?? peers.find((b) => !clear(bounds, b));
      if (!block) {
        if (space.spread === 0 && word.lift === 2 * row &&
            !others.some((o) => o.strike !== undefined && o.shape === critical)) {
          word.lift -= extraRoom;
          word.liftAt = Infinity;
          const closer = path(word, space);
          if (others.some((o) => !clear(closer, path(o, space))) || hud.some((b) => !clear(closer, b))) {
            word.lift += extraRoom;
            word.liftAt = undefined;
          }
        }
        if (space.spread === 0 && !hasStrike && !space.range && word.liftAt === undefined &&
            !clear(swept, approachingRange)) break;
        return true;
      }
      word.lift += Math.max(1, Math.ceil(swept.bottom - block.top + gap));
    }
  }
  return false;
}

function follow(
  previous: TargetSpace | undefined,
  current: TargetSpace,
  dt: number,
  reserved: Floater[],
  now: number,
): TargetSpace {
  if (!previous || !reserved.length || (previous.x === current.x && previous.bottom === current.bottom &&
      previous.spread === current.spread))
    return current;
  const { plate, x } = current;
  const tight = plate && current.spread === undefined ? Math.max(0, Math.min(1, (406 - plate.top) / 132)) : 0;
  const side = plate ? (plate.right + 410 <= 1728 ? plate.right + 156 : plate.left - 156) : x;
  const dx = x + (side - x) * tight - previous.x;
  const topRow = (current.buffs ?? buffs).bottom + gap + regular.height + regular.life * rise;
  const dy = Math.min(current.bottom, current.bottom + (topRow - current.bottom) * tight) - previous.bottom;
  const ds = (current.spread ?? 0) - (previous.spread ?? 0);
  const moving = reserved.some((w) => {
    const t = w.liftAt ?? (w.strike !== undefined && w.shape === critical ? w.start + 1.25 : Infinity);
    return now > t && now - dt < t + 0.25;
  });
  const distance = Math.hypot(Math.abs(dx) + Math.abs(ds), dy) || 1;
  const lift = rise + (moving ? retreat : 0);
  const vertical = lift * dy / distance;
  const speed = Math.min(474, vertical + Math.sqrt(474 ** 2 - lift ** 2 + vertical ** 2));
  const scale = Math.min(1, Math.max(0, dt) * speed / distance);
  const next = { ...current, x: previous.x + dx * scale, bottom: previous.bottom + dy * scale };
  if (ds) next.spread = (previous.spread ?? 0) + ds * scale;
  for (const word of reserved) {
    const bounds = path(word, next);
    if (bounds.left < 0 || bounds.right > 1728 || !clear(bounds, next.buffs ?? buffs)) {
      next.x = previous.x;
      next.spread = previous.spread;
    }
    if (bounds.top < 0 || !clear(path(word, next), next.buffs ?? buffs)) next.bottom = previous.bottom;
  }
  return next;
}

function appearance(word: Floater, now: number, space: TargetSpace) {
  const age = now - word.start;
  const crit = word.shape === critical;
  const opacity = Math.min(
    1,
    crit ? 0.62 + age * 5 : 0.38 + (0.62 * age) / 0.1,
    Math.sqrt((word.shape.life - age) / (crit && word.strike !== undefined ? 0.75 : 0.6)),
  );
  const pop = Math.max(0, 1 - Math.abs(age - 0.1) / 0.1);
  const flash = crit ? pop * pop * (3 - 2 * pop) : 0;
  const scale = crit ? 1 + 0.66 * flash - 0.28 * Math.max(0, 1 - age / 0.1) ** 2 : 1;
  const b = position(word, space, age);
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
  let reserved: Floater[] = [];
  let previous: TargetSpace | undefined;
  let lastTime = -Infinity;
  let health = 1;
  let inExecute = false;
  let start = -Infinity;
  let lost = 0;
  let bite = 0;
  const trace = (time: number) => Math.min(1, Math.max(0, (start + 0.56 - time) / 0.34));
  return (
    time: number,
    contacts: readonly SceneEvent[],
    snapshot?: (Pick<Snapshot, "finished" | "targetHealthPct"> &
      Partial<Pick<Snapshot, "actors" | "inExecute" | "inMelee" | "autoAttacking" | "t">>) | null,
    projection: TargetSpace = previous ?? fallback,
  ) => {
    if (snapshot?.finished) {
      reserved = [];
      return { words: [], health: 0, trail: 0, bite: 0 };
    }
    const live = (word: Floater) => time - word.start < word.shape.life - 1e-9;
    const pending = reserved.filter((word) => word.start > lastTime);
    reserved = reserved.filter(live);
    const focus = snapshot?.actors ? nearBar(projection, snapshot.inMelee === false) : projection;
    const space = follow(previous, focus, time - lastTime, reserved, time);
    previous = space;
    const incoming: Floater[] = [];
    for (const hit of contacts) {
      if (hit.kind !== "damage" || !Number.isFinite(hit.contactTime)) continue;
      incoming.push({
        hit,
        face: lettering(hit),
        start: hit.elapsed === undefined ? Math.max(time, hit.contactTime) : hit.contactTime,
        column: 0,
        lift: 0,
        strike: focus.spread !== undefined ? strikeOffset(hit, contacts) : undefined,
        shape: hit.outcome === "crit" ? critical : regular,
      });
    }
    let amount = 0;
    let impact = -Infinity;
    for (const word of [...pending, ...incoming]) {
      if (word.start > time || word.hit.amount <= 0) continue;
      if (time - word.start < 0.56) amount += word.hit.amount;
      impact = Math.max(impact, word.start);
    }
    if (snapshot) {
      const target = snapshot.actors?.find((actor) => actor.id === "target");
      const fraction = target && target.maxHealth > 0 ? target.health / target.maxHealth : snapshot.targetHealthPct;
      const next = Math.max(0, Math.min(health, fraction));
      const idle = snapshot.inMelee === false || snapshot.autoAttacking === false;
      const gapInAttacks = idle && Math.min(time - start, snapshot.t ?? 0) > regular.life;
      if (Number.isFinite(impact)) {
        const skipped = snapshot.t !== undefined && Number.isFinite(lastTime) && time - lastTime > 0.56;
        lost = skipped ? 0 : health + lost * trace(impact) - next;
        bite = Math.max(bite * trace(impact), 3 + force(amount) * 18);
        health = next;
        start = impact;
      } else if (next === 0 || (snapshot.inExecute && !inExecute) || gapInAttacks) {
        health = next;
      }
      inExecute = !!snapshot.inExecute;
    }
    if (space.spread === 0 && incoming.some((word) => word.shape === critical && word.start <= time))
      reserved = reserved.filter((word) => word.shape !== critical || word.start + critical.life - time > 1 / 60);
    for (const shape of [critical, regular])
      for (const word of incoming)
        if (word.shape === shape && live(word) && reserve(word, reserved, space)) reserved.push(word);
    if (incoming.length) reserved.sort((a, b) => a.start - b.start);
    const visible = reserved.filter((word) => word.start <= time);
    lastTime = time;
    return {
      words: visible.map((word) => appearance(word, time, space)),
      health,
      trail: health + lost * trace(time),
      bite: bite * trace(time),
    };
  };
}
