import type { DenyReason, Snapshot } from "../../../contracts/engine";
import type { SceneEvent, SceneFrame } from "../../../contracts/scene";
import { critImpact } from "../scene/combatText";
import { catalog, impacts, type Impact, type Kind } from "./catalog";
import { random } from "./instrument";

type Origin = SceneEvent | { kind: "state" | "preview" | "control"; id: string; t: number };
type Cue = { kind: Kind; event: Origin; contactTime: number; gain: number };
export type Note = Cue & { startTime: number; variant: number };
export type Started = Note & { contextTime: number; duration: number };
type Timings = Record<string, { markers?: { contact: number; trail_start: number }; command?: string }>;
type Status = Pick<Snapshot, "heroicStrikeQueued" | "cleaveQueued" | "inExecute" | "rage" | "t" | "swing" |
  "travel" | "duration" | "started" | "finished" | "autoAttacking" | "elapsed">;
type Timing = Pick<SceneFrame, "time" | "endingStart"> & { snapshot: Status | null };

export function variations(seed = 0x38e257ba) {
  const rng = random(seed);
  const bags = new Map<Kind, number[]>();
  const previous = new Map<Kind, number>();
  return (kind: Kind) => {
    const count = catalog[kind].variants;
    if (count === 1) return 0;
    let bag = bags.get(kind);
    if (!bag?.length) {
      bag = Array.from({ length: count }, (_, i) => i);
      for (let i = count - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag[count - 1] === previous.get(kind)) [bag[0], bag[count - 1]] = [bag[count - 1], bag[0]];
      bags.set(kind, bag);
    }
    const take = bag.pop()!;
    previous.set(kind, take);
    return take;
  };
}

const refusal: Partial<Record<DenyReason, Kind>> = {
  gcd: "deny_time", cooldown: "deny_time", rage: "deny_rage", stance: "deny_stance",
  out_of_range: "deny_range", traveling: "deny_range", swing_queued: "deny_queue",
};
const normal = (id: string) => id.toLowerCase().replaceAll(" ", "_");
const buff: Record<string, Kind> = {
  battle_shout: "battle_shout", shout: "battle_shout", demoralizing_shout: "demoralizing_shout",
  bloodrage: "bloodrage", berserker_rage: "berserker_rage", reckless_swings: "reckless_swings",
  recklessness: "recklessness", death_wish: "death_wish", racial: "berserking", berserking: "berserking",
  blood_fury: "berserking", "elune's_light": "berserking", enrage: "enrage", flurry: "flurry",
  holy_strength: "holy_strength", mighty_rage: "potion", great_rage: "potion", potion: "potion",
};
function effect(name: string) {
  const id = normal(name);
  return id.includes("potion") ? "potion" : Object.hasOwn(buff, id) ? buff[id] : undefined;
}

export function impact(event: Extract<SceneEvent, { kind: "damage" }>): Kind {
  const id = normal(event.source);
  const off = event.hand === "off" || /^(oh_white|off_hand|whirlwind_oh)$/.test(id);
  const result = event.outcome;
  if (result === "tick") {
    if (id === "item_proc") return "item_proc";
    return id === "rend" || id === "rend_tick" ? "rend_tick" : "deep_wounds";
  }
  if (result === "miss" || result === "dodge" || result === "glance")
    return `${off ? "oh" : "mh"}_${result}`;
  if (result === "parry" || result === "block") return result;
  if (id === "rend" || id === "sunder_armor") return id;
  const name = id === "whirlwind" ? (off ? "whirlwind_oh" : "whirlwind_mh")
    : id === "intercept" ? "intercept_hit"
    : id === "dynamite" ? "explosive"
    : Object.hasOwn(impacts, id) ? id as Impact : off ? "oh_hit" : "mh_hit";
  return result === "crit" ? `${name}_crit` : name;
}

export function soundtrack(play: (note: Note) => void, clips: Timings = {}) {
  const take = variations();
  const pending: Cue[] = [];
  const items = new Map<string, Kind>();
  const leads = new Map<string, number>();
  for (const [name, clip] of Object.entries(clips)) {
    const { markers, command } = clip;
    if (markers) leads.set(name, markers.contact - markers.trail_start);
    if (command?.startsWith("use_") && ["potion", "berserking", "dynamite"].includes(name))
      items.set(command, name === "dynamite" ? "fuse" : name as Kind);
  }
  let now = 0, nextStep = 0, lastDenial = -1;
  let execute = false, dying = false, capped = false;
  let queue = "";
  const swings = { mh: 0, oh: 0 };
  const trailing = { mh: false, oh: false };

  function reset() {
    pending.length = 0;
    now = nextStep = 0;
    lastDenial = -1;
    execute = dying = capped = trailing.mh = trailing.oh = false;
    swings.mh = swings.oh = 0;
    queue = "";
  }

  function add(kind: Kind, event: Origin, contactTime: number, gain = 1) {
    pending.push({ kind, event, contactTime, gain });
  }

  function state(kind: Kind, at = now, t = now) {
    add(kind, { kind: "state", id: kind, t }, at);
  }

  function phase(id: "start" | "execute" | "end", at: number, event?: SceneEvent) {
    const cue = (kind: Kind) => event ? add(kind, event, at) : state(kind, at);
    if (id === "start") {
      execute = dying = false;
      cue("pull");
    } else if (id === "execute" && !execute) {
      execute = true;
      cue("execute_phase");
    } else if (id === "end" && !dying) {
      dying = true;
      cue("kill");
      state("fall", at + 16 / 30);
    }
  }

  function receive(events: readonly SceneEvent[], live: boolean) {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      const at = event.contactTime;
      if (!Number.isFinite(at)) continue;
      switch (event.kind) {
        case "phase":
          phase(event.phase, at, event);
          break;
        case "damage": {
          const crit = critImpact(event);
          const kind = impact(event);
          const tick = kind === "item_proc" && event.outcome === "tick";
          add(kind, event, at, crit ? 0.91 + 0.09 * crit.strength : tick ? 0.55 : 1);
          if (/^(mh_white|oh_white|white|swing|auto_attack)$/.test(event.source))
            swings[event.hand === "off" || event.source === "oh_white" ? "oh" : "mh"]++;
          break;
        }
        case "denied":
          add(refusal[event.reason] ?? "deny_other", event, now, now - lastDenial < 0.15 ? 0.32 : 1);
          lastDenial = now;
          break;
        case "stance":
          add(`${event.to}_stance`, event, at);
          break;
        case "aura": {
          if (event.change === "fade") break;
          const id = normal(event.name || event.id);
          const paired = (command: string) => events.some((e) => e.kind === "cast"
            && e.t === event.t && normal(e.command) === command);
          if (event.on === "target") {
            if (id !== "rend" && id !== "sunder_armor") break;
            const active = paired(id);
            if (live && !active && event.t === 0) break;
            if (!pending.some((p) => p.kind === id && p.contactTime === at))
              add(id, event, at, live && !active ? 0.26 : 1);
            break;
          }
          if (id.endsWith("_stance")) break;
          const before = events[i - 1];
          const used = before?.kind === "cast" && before.t === event.t && before.command.startsWith("use_");
          const kind = effect(id) ?? (used ? "trinket" : undefined);
          if (kind && paired(kind) && kind !== "death_wish") break;
          if (kind === "potion" || kind === "berserking" || kind === "death_wish" || event.change === "gain")
            add(kind ?? "proc", event, at);
          break;
        }
        case "cast": {
          const id = normal(event.command);
          if (leads.has(id) && /^(whirlwind|rend|sunder_armor|bloodthirst|overpower|execute|hamstring)$/.test(id))
            state(id === "whirlwind" ? "spin" : "trail_mh", Math.max(now, at - leads.get(id)!), event.t);
          if (id === "whirlwind" || Object.hasOwn(impacts, id)) break;
          if (id === "rend" || id === "sunder_armor") {
            if (live && !events.some((e) => e.kind === "aura" && e.change !== "fade" && e.t === event.t
              && normal(e.name || e.id) === id))
              add("mh_miss", event, at);
          } else if (id.endsWith("_stance")) {
            if (!events.some((e) => e.kind === "stance" && e.t === event.t) && Object.hasOwn(catalog, id))
              add(id as Kind, event, at);
          } else if (id === "charge" || id === "intercept") {
            add(id, event, now);
          } else if (id.startsWith("use_")) {
            const next = events[i + 1];
            if (next?.t === event.t && next.kind === "aura" && next.on === "self" && next.change !== "fade") break;
            if (next?.t === event.t && next.kind === "damage" && next.source === "explosive") add("fuse", event, now);
            else add(live ? "potion" : items.get(id) ?? "potion", event, at);
          } else {
            const kind = effect(id);
            if (kind === "death_wish" && events.some((e) => e.kind === "aura" && e.t === event.t
              && effect(e.name) === kind && e.change !== "fade")) break;
            if (kind) add(kind, event, at);
            else add("press", event, now);
          }
          break;
        }
      }
    }
  }

  function follow(s: Status, events: readonly SceneEvent[]) {
    const next = s.heroicStrikeQueued ? "heroic_strike" : s.cleaveQueued ? "cleave" : "";
    const spent = queue && events.some((e) => e.kind === "damage" && e.source === queue);
    if (next !== queue || spent) {
      if (next) state(next === "cleave" ? "cleave_queue" : "queue", now, s.t);
      else if (!spent) state("cancel", now, s.t);
      queue = next;
    }
    if (!capped && s.rage >= 100) state("cap", now, s.t);
    capped = s.rage >= 100 || (capped && s.rage > 94);
    if (s.inExecute && !execute) phase("execute", now);
    if (s.travel?.kind === "walk" && now >= nextStep) {
      state("step", now, s.t);
      nextStep = now + 0.31;
    }
    for (const side of ["mh", "oh"] as const) {
      const timer = side === "mh" ? s.swing.main : s.swing.off;
      const index = swings[side] % 3;
      const clip = side === "mh" && s.heroicStrikeQueued ? "heroic_strike"
        : "attack_" + side + (index ? "_" + (index + 1) : "");
      const remaining = s.travel && side === "mh"
        ? s.travel.start + s.travel.duration - (s.elapsed ?? s.t) : timer?.remaining ?? Infinity;
      const active = (s.started || !!s.travel) && s.autoAttacking !== false && remaining > 0
        && remaining + s.t <= s.duration && remaining <= (leads.get(clip) ?? 0.1);
      if (active && !trailing[side]) state(`trail_${side}`, now, s.t);
      trailing[side] = active;
    }
  }

  function update(frame: Timing, contacts: readonly SceneEvent[]) {
    if (frame.time < now) reset();
    now = frame.time;
    if (contacts.length) receive(contacts, !!frame.snapshot);
    if (frame.snapshot && !frame.snapshot.finished) follow(frame.snapshot, contacts);
    if (frame.endingStart !== undefined || frame.snapshot?.finished)
      phase("end", frame.endingStart ?? now);
    for (let i = 0; i < pending.length;) {
      const cue = pending[i];
      if (cue.contactTime > now) i++;
      else {
        play({ ...cue, startTime: now, variant: take(cue.kind) });
        pending.splice(i, 1);
      }
    }
  }

  return { update, reset };
}
