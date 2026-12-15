import type { AreaView, CastView, DenyReason, PressResult, Snapshot, Vec3 } from "../../../contracts/engine";
import type { Footfall, SceneEvent, SceneFrame, SceneWorld } from "../../../contracts/scene";
import { critImpact } from "../scene/combatText";
import { refusalWindow } from "../scene/feedbackRepeat";
import { catalog, impacts, type Impact, type Kind } from "./catalog";
import { random } from "./instrument";

type Origin = SceneEvent | { kind: "state" | "preview" | "control"; id: string; t: number };
type Cue = { kind: Kind; event: Origin; contactTime: number; gain: number; pan?: number; span?: number };
export type Note = Cue & { startTime: number; variant: number };
export type Started = Note & { contextTime: number; duration: number };
type Timings = Record<string, { markers?: { contact: number; trail_start: number }; command?: string }>;
type Status = Pick<Snapshot, "heroicStrikeQueued" | "cleaveQueued" | "inExecute" | "rage" | "t" | "swing" |
  "travel" | "duration" | "started" | "finished" | "autoAttacking" | "elapsed" | "inMelee" | "facingTarget">
  & Partial<Pick<Snapshot, "overpowerWindow">>;
type Timing = Pick<SceneFrame, "time" | "endingStart" | "world"> & { snapshot: Status | null };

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
  wrong_facing: "facing_lost", shield_required: "deny_stance", two_handed: "deny_stance",
};
const normal = (id: string) => id.toLowerCase().replaceAll(" ", "_");
const buff: Record<string, Kind> = {
  battle_shout: "battle_shout", shout: "battle_shout", demoralizing_shout: "demoralizing_shout",
  bloodrage: "bloodrage", berserker_rage: "berserker_rage", reckless_swings: "reckless_swings",
  recklessness: "recklessness", death_wish: "death_wish", racial: "berserking", berserking: "berserking",
  blood_fury: "berserking", "elune's_light": "berserking", enrage: "enrage", flurry: "flurry",
  holy_strength: "holy_strength", mighty_rage: "potion", great_rage: "potion", potion: "potion",
  equip_immovable_object: "equip_shield", equip_frostbite: "equip_axe", shield_wall: "guard", shield_block: "guard",
  retaliation: "guard", last_stand: "guard", taunt: "taunt", disarm: "disarm", piercing_howl: "howl",
  intimidating_shout: "demoralizing_shout", challenging_shout: "battle_shout", sweeping_strikes: "spin",
  major_healthstone: "potion", whipper_root_tuber: "potion", thorium_grenade: "fuse",
};
function effect(name: string) {
  const id = normal(name);
  return id.includes("potion") ? "potion" : Object.hasOwn(buff, id) ? buff[id] : undefined;
}

function direction(world?: SceneWorld, point?: Vec3) {
  if (!world) return 0;
  const { position, facing } = world.player;
  const { x, z } = point ?? world.target.position;
  const dx = x - position.x, dz = z - position.z;
  return (Math.cos(facing) * dx + Math.sin(facing) * dz) / Math.max(0.001, Math.hypot(dx, dz));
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
    : id === "dynamite" || id === "thorium_grenade" ? "explosive"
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
  const denied = new Map<string, { reason: DenyReason; elapsed: number }>();
  const voiced = new Map<Kind, number>();
  let lastPress = -1, lastBuffered = "", lastBufferTime = -1;
  let target = 0, lastDash = -1, lastWarning = -1, opening = 0;
  let seen = new Set<string>();
  let reach: "melee_lost" | "facing_lost" | "engaged" | undefined;
  let execute = false, dying = false, capped = false;
  let queue = "";
  const swings = { mh: 0, oh: 0 };
  const trailing = { mh: false, oh: false };

  function reset() {
    pending.length = 0;
    now = nextStep = 0;
    lastDenial = -1;
    denied.clear();
    voiced.clear();
    lastPress = lastBufferTime = -1;
    lastBuffered = "";
    target = opening = 0;
    lastDash = lastWarning = -1;
    reach = undefined;
    seen.clear();
    execute = dying = capped = trailing.mh = trailing.oh = false;
    swings.mh = swings.oh = 0;
    queue = "";
  }

  function add(kind: Kind, event: Origin, contactTime: number, gain = 1, pan?: number) {
    pending.push({ kind, event, contactTime, gain, pan });
  }

  function pressed(press: PressResult) {
    if (press.outcome === "denied") return;
    denied.delete(press.command);
    if (/^(heroic_strike|cleave|walk|start_attack)$/.test(press.command)) return;
    const kind = press.outcome === "queued" ? "buffered" : "press";
    if (kind === "buffered") {
      if (press.command === lastBuffered && now - lastBufferTime < 0.4) return;
      lastBuffered = press.command;
      lastBufferTime = now;
    } else if (now - lastPress < 0.05 || press.clearedSwing) return;
    lastPress = now;
    play({ event: { kind: "control", id: press.command, t: press.t }, kind, variant: take(kind),
      startTime: now, contactTime: now, gain: 1 });
  }

  function state(kind: Kind, at = now, t = now) {
    add(kind, { kind: "state", id: kind, t }, at);
  }

  function ground({ gait, strength, side, time }: Footfall) {
    if (!(strength > 0) || !Number.isFinite(time)) return;
    const event = { kind: "state", id: gait + ":" + side, t: time } as const;
    if (gait === "charge" || gait === "intercept") {
      if (time - lastDash > 0.25) add(gait, event, time);
      lastDash = time;
      return;
    }
    const plant = gait === "jump" || side === "l" && (gait === "land" || gait === "arrive");
    const kind = plant ? gait : gait.includes("strafe") ? "scuff" : gait.includes("back") ? "heel"
      : gait.startsWith("turn") ? "pivot" : "step";
    const pan = (gait.endsWith("_l") ? -0.38 : gait.endsWith("_r") ? 0.38 : 0)
      + (side === "l" ? -1 : 1) * (plant ? 0.045 : 0.14);
    add(kind, event, time, Math.min(1, 0.15 + strength * 0.9), pan);
  }

  function announce(effect: CastView | AreaView, start: number, world?: SceneWorld, event?: SceneEvent) {
    const cast = "actorId" in effect;
    const key = (cast ? "cast:" + effect.actorId : "area") + ":" + effect.id + ":" + Math.round(start * 1e6);
    if (!seen.has(key)) {
      const point = cast ? world?.actors.find((a) => a.id === effect.actorId)?.position : effect.position;
      const origin: Origin = event ?? { kind: "state", id: key, t: now };
      add(cast ? "casting" : "area", origin, event?.contactTime ?? now, 1, point ? direction(world, point) * 0.57 : 0);
      seen.add(key);
    }
    return key;
  }

  function surroundings(world: SceneWorld, snapshot: Status | null) {
    if (!seen.size && !world.casts.length && !world.areas.length) return;
    const origin = snapshot?.started ? (snapshot.elapsed ?? now) - snapshot.t : 0;
    const active = new Set<string>();
    for (const cast of world.casts) active.add(announce(cast, origin + cast.start, world));
    for (const area of world.areas) active.add(announce(area, origin + area.start, world));
    seen = active;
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

  function receive(events: readonly SceneEvent[], live: boolean, world?: SceneWorld) {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      const at = event.contactTime;
      if (!Number.isFinite(at)) continue;
      switch (event.kind) {
        case "castStarted":
        case "areaStarted":
          announce(event.kind === "castStarted" ? event.cast : event.area, event.elapsed ?? at, world, event);
          break;
        case "castEnded": {
          if (!event.interruptedBy) break;
          if (event.cast.actorId === "player") add("cast_stopped", event, at);
          else {
            const hit = events.find((e) => e.kind === "damage" && e.t === event.t && e.source === event.interruptedBy);
            add("interrupt", event, hit?.contactTime ?? at, 1, target * 0.45);
          }
          break;
        }
        case "marker":
          add("marker", event, at);
          break;
        case "health": {
          if (!event.amount || /^(regeneration|equip_|last_stand)/.test(event.source)) break;
          const gain = Math.min(1, 0.32 + 4 * Math.abs(event.amount) / Math.max(1, event.max));
          add(event.amount > 0 ? "heal" : "health_lost", event, at, gain);
          break;
        }
        case "phase":
          if (event.phase !== "end") phase(event.phase, at, event);
          else if (!live) phase("end", now, event);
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
        case "denied": {
          if (event.repeat) break;
          const previous = denied.get(event.command);
          const elapsed = event.elapsed ?? now;
          denied.set(event.command, { reason: event.reason, elapsed });
          if (previous?.reason === event.reason && elapsed < previous.elapsed + refusalWindow - 1e-9) break;
          const kind = refusal[event.reason] ?? "deny_other";
          if (voiced.get(kind) === now) break;
          voiced.set(kind, now);
          const spatial = kind === "facing_lost" || kind === "deny_range";
          add(kind, event, now, now - lastDenial < 0.15 || spatial && now - lastWarning < 0.13 ? 0.32 : 1,
            spatial ? target * 0.56 : 0);
          lastDenial = now;
          break;
        }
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
          if (id.endsWith("_stance") || id === "bloodthirst") break;
          const before = events[i - 1];
          const used = before?.kind === "cast" && before.t === event.t && before.command.startsWith("use_");
          const kind = effect(id) ?? (used ? "trinket" : undefined);
          if (kind !== "death_wish" && (paired(id) || kind && paired(kind))) break;
          if (kind === "potion" || kind === "berserking" || kind === "death_wish" || event.change === "gain")
            add(kind ?? "proc", event, at);
          break;
        }
        case "cast": {
          denied.delete(event.command);
          const id = normal(event.command);
          if (id === lastBuffered) lastBuffered = "";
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
            if (now - lastDash > 0.25) add(id, event, now);
            lastDash = now;
          } else if (id.startsWith("use_")) {
            const next = events[i + 1];
            if (next?.t === event.t && next.kind === "aura" && next.on === "self" && next.change !== "fade") break;
            if (next?.t === event.t && next.kind === "damage" && next.source === "explosive") add("fuse", event, now);
            else add(live ? "potion" : items.get(id) ?? "potion", event, at);
          } else {
            const kind = effect(id);
            if (kind === "death_wish" && events.some((e) => e.kind === "aura" && e.t === event.t
              && effect(e.name) === kind && e.change !== "fade")) break;
            if (events.some((e) => e.kind === "damage" && e.source === id && e.t === event.t)
              && id !== "thorium_grenade") break;
            if (kind) add(kind, event, at);
            else if (now - lastPress >= 0.05 && id !== "walk") add("press", event, now);
          }
          break;
        }
      }
    }
  }

  function follow(s: Status, events: readonly SceneEvent[], footfalls?: readonly Footfall[]) {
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
    const window = s.overpowerWindow ?? 0;
    if (window > opening + 0.001) {
      const dodge = events.find((e) => e.kind === "damage" && e.outcome === "dodge");
      state("opening", dodge?.contactTime ?? now, s.t);
    }
    opening = window;
    if (!s.started || s.travel || s.autoAttacking === false) reach = undefined;
    else if (s.inMelee !== undefined && s.facingTarget !== undefined) {
      const nextReach = !s.inMelee ? "melee_lost" : !s.facingTarget ? "facing_lost" : "engaged";
      if (reach && reach !== nextReach && now - lastWarning > 0.12 && now - lastDenial > 0.025) {
        add(nextReach, { kind: "state", id: nextReach, t: s.t }, now, 1, target * 0.56);
        lastWarning = now;
      }
      reach = nextReach;
    }
    if (!footfalls && s.travel?.kind === "walk" && now >= nextStep) {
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
      const active = (s.started || !!s.travel) && (s.travel || s.inMelee !== false && s.facingTarget !== false)
        && s.autoAttacking !== false && remaining > 0
        && remaining + s.t <= s.duration && remaining <= (leads.get(clip) ?? 0.1);
      if (active && !trailing[side]) state(`trail_${side}`, now, s.t);
      trailing[side] = active;
    }
  }

  function update(frame: Timing, contacts: readonly SceneEvent[], footfalls?: readonly Footfall[]) {
    if (frame.time < now) reset();
    now = frame.time;
    target = direction(frame.world);
    if (contacts.length) receive(contacts, !!frame.snapshot, frame.world);
    const s = frame.snapshot;
    const finished = s ? s.finished || s.started && s.t >= s.duration
      : frame.endingStart !== undefined && now >= frame.endingStart;
    if (finished) phase("end", now);
    else {
      if (frame.world) surroundings(frame.world, frame.snapshot);
      if (footfalls) for (const foot of footfalls) ground(foot);
      if (s) follow(s, contacts, footfalls);
    }
    for (let i = 0; i < pending.length;) {
      const cue = pending[i];
      if (cue.contactTime > now) i++;
      else {
        const path = frame.snapshot?.travel;
        if (path && path.kind === cue.kind)
          cue.span = Math.max(0.03, path.start + path.duration - (frame.snapshot?.elapsed ?? now));
        play({ ...cue, startTime: now, variant: take(cue.kind) });
        pending.splice(i, 1);
      }
    }
  }

  return { update, reset, pressed };
}
