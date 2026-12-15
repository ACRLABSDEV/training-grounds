import * as T from "three";
import type { AuraView, HitOutcome, Snapshot } from "../../../contracts/engine";
import type { EffectsModule, EffectsSetup, SceneEvent } from "../../../contracts/scene";
import { strikeContactDelay } from "./animation";
import { plateAnchor } from "./effectsPlate";
import { combatContacts, critImpact } from "./combatText";
import { Brush, type Point } from "./effectsBrush";
import { projectiles } from "./effectsFlight";
import { finishBurst } from "./effectsGround";
import { motionEffects } from "./effectsMotion";
import { accents, blast, cut, glint, impact, scar, sunderGrooves, wound } from "./effectsStrike";
import { trails } from "./effectsTrails";
import { buff, bursts, cast, impactLight, selection, spent, threshold, type Body } from "./effectsWarrior";

const self = new Set([
  "shout",
  "battle_shout",
  "demoralizing_shout",
  "challenging_shout",
  "intimidating_shout",
  "piercing_howl",
  "bloodrage",
  "berserker_rage",
  "death_wish",
  "reckless_swings",
  "recklessness",
  "battle_stance",
  "berserker_stance",
  "defensive_stance",
  "potion",
  "racial",
  "shield_block",
  "shield_wall",
  "heal",
  "hurt",
]);
const cuts = new Set([
  "whirlwind",
  "whirlwind_mh",
  "whirlwind_oh",
  "rend",
  "sunder_armor",
  "bloodthirst",
  "execute",
  "heroic_strike",
  "cleave",
  "pummel",
  "mocking_blow",
  "spearing_strike",
  "shield_bash",
  "slam",
  "thunder_clap",
  "overpower",
  "hamstring",
  "windfury",
]);
const previewDuration: Record<string, number> = {
  enrage: 12,
  flurry: 15,
  death_wish: 30,
  racial: 15,
  battle_shout: 180,
  berserker_rage: 10,
  bloodrage: 10,
  reckless_swings: 8,
  recklessness: 15,
  potion: 20,
  rend: 21,
  sunder_armor: 30,
  shield_block: 7,
  shield_wall: 12,
};
const auraIds = Object.keys(previewDuration);
const upperPad = new T.Vector3(0.16, 0.36, 0);

function key(name: string) {
  if (/^(berserking|blood fury|elune's light|racial)$/i.test(name)) return "racial";
  if (/^(potion|mighty rage|(?:.*[ _])?rage[ _]potion)$/i.test(name)) return "potion";
  return name.toLowerCase().replaceAll(" ", "_");
}

function auraKey(aura: Pick<AuraView, "name" | "id">) {
  return key(aura.name || aura.id);
}

function sharedPotionCooldown(id: string, snapshot: Snapshot) {
  const timer = snapshot.commands[id]?.cooldown;
  return (
    timer?.total === 120 &&
    timer.remaining > 0 &&
    Object.entries(snapshot.commands).some(
      ([other, state]) =>
        other !== id &&
        other.startsWith("use_") &&
        state.cooldown.total === timer.total &&
        state.cooldown.remaining === timer.remaining,
    )
  );
}

type Strike = {
  start: number;
  id: string;
  outcome?: HitOutcome;
  off: boolean;
  side: boolean;
  spot?: Point;
  strength?: number;
  duringSpin?: boolean;
};

function drawnContact(event: SceneEvent, pose?: SceneEvent): SceneEvent {
  if (pose && (
    (event.kind === "aura" && event.on === "target") ||
    (event.kind === "damage" && /^(windfury|extra_attack|item_proc)$/.test(event.source))
  )) return pose;
  const delay = strikeContactDelay(event);
  if (!delay) return event;
  return pose ?? { ...event, contactTime: event.contactTime + delay };
}

export function impactImpulse(event: SceneEvent) {
  if (event.kind !== "damage" || event.amount <= 0) return;
  const crit = critImpact(event);
  const execute = event.source === "execute" && event.outcome === "hit";
  if (!crit && !execute) return;
  const off = crit?.hand === "off" || /^(oh_white|whirlwind_oh)$/.test(event.source);
  const direction: [number, number, number] =
    event.source === "execute" ? [0, -0.8, -0.6] : [off ? -0.6 : 0.6, 0, -0.8];
  return {
    time: crit?.contactTime ?? event.contactTime,
    strength: crit?.strength ?? 0.55,
    direction,
  };
}

export function effects(setup: EffectsSetup): EffectsModule {
  const { scene, camera, warrior, target, animation } = setup;
  const b = new Brush(scene);
  const light = impactLight(warrior.root);
  const grooves = sunderGrooves(target.root);
  const sweep = trails(setup, b);
  const motion = motionEffects(setup, b);
  const plate = plateAnchor(setup);
  const gestures = new Map<string, number>();
  const clips = setup.assets.manifest.warriorClips?.clips as
    | Record<string, { markers: { contact: number }; length: number }>
    | undefined;
  for (const [name, take] of Object.entries(clips ?? {})) {
    if (take.length > take.markers.contact)
      gestures.set(key(name), take.length - take.markers.contact);
  }
  const scheduled: SceneEvent[] = [];
  const local = new WeakSet<SceneEvent>();
  const active: Strike[] = [];
  const casting = new Map<string, number>();
  const flights = projectiles(b);
  const states = new Map<string, { end: number; count: number }>();
  const liveAuras = new Map<string, AuraView>();
  const charges = ["flurry", "reckless_swings"].map((id) => ({
    id, start: -Infinity, main: new T.Vector3(), off: new T.Vector3(),
  }));
  const origin = new T.Vector3();
  const landing = new T.Vector3();
  let ending: number | undefined;
  let landed = false;
  let execute = false;
  let preview = false;
  let last = 0;

  function reset() {
    light.clear();
    grooves.value = 0;
    flights.reset();
    active.length = scheduled.length = 0;
    execute = preview = false;
    states.clear();
    for (const charge of charges) charge.start = -Infinity;
    casting.clear();
    liveAuras.clear();
    ending = undefined;
    landed = false;
    motion.reset();
    sweep.reset();
    plate(false);
    b.mesh.visible = false;
  }

  function ignite(
    id: string,
    start: number,
    outcome?: HitOutcome,
    off = false,
    side = false,
    strength?: number,
  ) {
    if (self.has(id)) {
      if (start - (casting.get(id) ?? -Infinity) >= 0.06) casting.set(id, start);
      return;
    }
    if (
      !outcome &&
      active.some((f) => f.id === id && !f.outcome && Math.abs(f.start - start) < 0.06)
    )
      return;
    const blade = warrior.root.visible &&
      (outcome === "hit" || outcome === "crit" || outcome === "glance") &&
      /^(mh_white|oh_white|whirlwind_[mo]h|white|swing|auto_attack|heroic_strike|cleave|slam|bloodthirst|overpower|hamstring|execute|mocking_blow|spearing_strike)$/.test(id);
    const pad = target.anchors[!side ? "impact_c" : off ? "impact_l" : "impact_r"];
    const spot = blade ? sweep.contact(off, pad) ?? (side ? undefined : upperPad) : undefined;
    active.push({ id, start, outcome, off, side, strength, spot });
  }

  function expire(id: string) {
    if (states.delete(id)) casting.delete(id);
  }

  function release(event: SceneEvent, now: number, snapshot: Snapshot | null, body: Body) {
    switch (event.kind) {
      case "health":
        if (event.amount !== 0 && !/^(regeneration|equip_|last_stand|bloodrage|reckless_swings)/.test(event.source))
          ignite(event.amount > 0 ? "heal" : "hurt", now);
        break;
      case "phase":
        if (event.phase === "execute" && !execute) {
          execute = true;
          ignite("threshold", now);
        }
        break;
      case "aura": {
        const id = auraKey(event);
        if (event.change === "fade") {
          const charge = charges.find((entry) => entry.id === id);
          if (charge && (states.get(id)?.end ?? now) - now > 0.266) {
            charge.start = now;
            charge.main.copy(sweep.metal(false) ?? body.main);
            charge.off.copy(sweep.metal(true) ?? body.off);
          }
          expire(id);
          break;
        }
        if (!snapshot && previewDuration[id]) {
          const count = event.change === "gain" ? 1 : (states.get(id)?.count ?? 0) + 1;
          states.set(id, { end: now + previewDuration[id], count: Math.min(5, count) });
        }
        if (bursts[id] || id === "potion") ignite(id, now);
        if (id === "sunder_armor" || id === "rend") {
          if (!snapshot || local.has(event)) ignite(id, now, "hit");
          else if (event.t > 0) ignite(id === "sunder_armor" ? "raid_sunder" : "rend", now, "hit");
        }
        break;
      }
      case "stance":
        ignite(event.to + "_stance", now);
        break;
      case "cast": {
        const id = key(event.command);
        if (self.has(id)) ignite(id, now);
        else if (!event.queued && id.endsWith("_potion")) ignite("potion", now);
        else if (
          snapshot &&
          !event.queued &&
          id.startsWith("use_") &&
          sharedPotionCooldown(id, snapshot) &&
          !snapshot.auras.some((a) => auraKey(a) === "potion")
        )
          ignite("potion", now);
        break;
      }
      case "damage": {
        if (flights.aimed(event)) {
          if (event.amount > 0) ignite("splash", now, event.outcome, false, false, impactImpulse(event)?.strength);
          break;
        }
        const off = event.hand === "off" || /^(oh_white|whirlwind_oh|shield_bash)$/.test(event.source);
        const side =
          !!event.hand ||
          /^(mh_white|oh_white|windfury|extra_attack|whirlwind_[mo]h|shield_bash)$/.test(event.source);
        const id = event.source === "thorium_grenade" ? "explosive" : event.source;
        ignite(id, now, event.outcome, off, side, impactImpulse(event)?.strength);
        break;
      }
    }
  }

  function groundResponse(ground: Point, time: number) {
    let light = 0;
    for (const f of active) {
      const age = time - f.start;
      if (f.strength !== undefined && age < 0.135 && f.id !== "splash")
        light = Math.max(light, (0.16 + 0.12 * f.strength) * (1 - age / 0.135));
    }
    if (light) b.poolLight(ground, 1.5 + 1.8 * light, 0xff8421, light, 1.2);
  }

  function draw(f: Strike, age: number, center: Point, ground: Point, body: Body) {
    const { id, off, side, outcome } = f;
    if (!target.root.visible) return age < 0.56;
    if (id === "threshold") {
      if (age >= 0.205) return false;
      threshold(b, ground, age / 0.205);
      return true;
    }
    if (id === "raid_sunder") {
      if (age >= 0.18) return false;
      glint(b, b.surface(target.anchors.debuff.getWorldPosition(b.point()), 0.23), age / 0.18);
      return true;
    }
    let p = center;
    if (side || f.spot) {
      const pad = target.anchors[!side ? "impact_c" : off ? "impact_l" : "impact_r"];
      const pos = f.spot ? pad.localToWorld(b.point().copy(f.spot)) : pad.getWorldPosition(b.point());
      p = b.surface(pos, 0.61);
    }
    if (!outcome || outcome === "miss" || outcome === "dodge" || outcome === "parry") return false;
    const tick = outcome === "tick";
    const spin = id.startsWith("whirlwind");
    const contactLife = outcome === "crit" ? 0.199 : outcome === "glance" || tick ? 0.133 : 0.183;
    const signatureLife = outcome === "tick" ? 0 : id === "explosive" ? 0.32 :
      id === "windfury" ? 0.124 : spin ? 0.283 : id === "bloodthirst" ? 0.25 :
      id === "rend" || id === "sunder_armor" ? 0.316 : cuts.has(id) ? 0.209 : 0;
    const markLife = tick ? 0.233 : outcome === "crit" ? 0.45 : 0.366;
    if (age >= markLife) return false;
    const seed = (Math.round(f.start * 1000) + (off ? 13 : 0)) & 31;
    const mark = b.point().lerpVectors(p, center, 0.14);
    scar(b, mark, id, outcome, off, age / markLife, seed);
    const spill = tick ? 0.167 : spin ? 0.266 : 0.233;
    if (warrior.root.visible && age < spill) {
      const power = tick ? 0.57 : outcome === "glance" ? 1.21 : outcome === "crit" ? 2.68 : 1.92;
      const intensity = power * (1 - age / spill) ** 1.45;
      if (id === "windfury")
        f.duringSpin ??= active.some(hit => hit.id.startsWith("whirlwind") && f.start - hit.start < 0.266);
      if (spin) light.whirlwind(intensity);
      else if (!f.duringSpin) {
        const color = accents[id] ?? (states.has("death_wish") ? 0xff3415 : off ? 0xffc456 : 0xff8a29);
        light.flash(body, color, intensity, off);
      }
    }
    if (age < signatureLife) {
      if (id === "explosive") blast(b, p, age / signatureLife);
      else cut(b, b.surface(p, 0.28), id, age / signatureLife, seed);
    }
    if (age < contactLife)
      impact(b, b.surface(p, 0.85), id, outcome, off, age / contactLife, seed, f.strength);
    return true;
  }

  return {
    reset,
    pressed: flights.pressed,
    update(frame) {
      const { time, snapshot, hudVisible } = frame;
      const contacts = combatContacts(frame, animation.contacts);
      const pull = contacts.some((e) => e.kind === "phase" && e.phase === "start");
      if (time < last || (!snapshot && preview && pull)) reset();
      last = time;
      const end =
        frame.endingStart ??
        (contacts.some((e) => e.kind === "phase" && e.phase === "end") ? time : ending);
      const done = end !== undefined && time >= end;
      if (
        (snapshot?.finished && frame.endingStart === undefined) ||
        (done && time - end >= (frame.endingDuration ?? 2.1))
      ) {
        reset();
        return;
      }
      if (contacts.some((e) => e.kind !== "denied")) preview = true;
      if (!snapshot && !preview && !done) return;
      plate(!!snapshot && hudVisible, frame);
      light.clear();
      grooves.value = 0;
      b.begin(camera);
      const feet = warrior.root.getWorldPosition(b.point());
      feet.y += 0.08;
      const ground = target.root.getWorldPosition(b.point());
      ground.y += 0.052;
      if (!done && snapshot && frame.world) {
        const now = snapshot.phase === "prepull" ? snapshot.elapsed ?? snapshot.t : snapshot.t;
        for (const { start, duration, position, radius } of frame.world.areas) {
          const age = now - start;
          if (!(age >= 0 && age < duration && radius > 0)) continue;
          const p = b.point().set(position.x, position.y + 0.035, position.z);
          b.area(p, radius, 1 - age / duration);
        }
      }
      if (!done && warrior.root.visible) motion.draw(frame, feet, pull);
      const head = warrior.bones.get("head")?.getWorldPosition(b.point()) ?? b.at(feet, 0, 1.77);
      const body: Body = {
        feet,
        head,
        chest: b.point().lerpVectors(feet, head, 0.81),
        main: warrior.sockets.hand_r?.getWorldPosition(b.point()) ?? b.at(feet, 0.5, 1.27),
        off: warrior.sockets.hand_l?.getWorldPosition(b.point()) ?? b.at(feet, -0.5, 1.27),
      };
      const contact = target.anchors.impact_c.getWorldPosition(b.point());
      const center = b.surface(contact, 0.24);
      if (done && ending !== end) {
        ending = end;
        landed = false;
        origin.copy(contact);
      }
      if (done && !landed && time - end >= 16 / 30) {
        landing.set(contact.x, ground.y, contact.z);
        landed = true;
      }
      for (let i = 0; i < contacts.length; i++) {
        const event = contacts === frame.events ? drawnContact(contacts[i], animation.contacts[i]) : contacts[i];
        sweep.receive(event);
        if (event.kind === "aura" && event.on === "target" && contacts.some(e =>
          e.kind === "cast" && e.t === event.t && e.command === auraKey(event)
        )) local.add(event);
        flights.receive(event, time);
        scheduled.push(event);
      }
      for (let i = 0; i < scheduled.length;) {
        const event = scheduled[i];
        if (event.contactTime > time + 1e-8) i++;
        else {
          release(event, Math.min(time, event.contactTime), snapshot, body);
          scheduled.splice(i, 1);
        }
      }
      if (snapshot) {
        if (snapshot.inExecute && !execute && !done) ignite("threshold", time);
        execute = snapshot.inExecute || active.some((f) => f.id === "threshold");
        liveAuras.clear();
        const self = snapshot.actors?.find(a => a.id === "player")?.auras ?? snapshot.auras;
        const debuffs = snapshot.actors?.find(a => a.id === "target")?.auras ?? snapshot.targetAuras;
        for (const aura of self) liveAuras.set(auraKey(aura), aura);
        for (const aura of debuffs) {
          const id = auraKey(aura);
          if (id === "sunder_armor" || id === "rend") liveAuras.set(id, aura);
        }
        for (const id of auraIds) {
          if (scheduled.some((e) => e.kind === "aura" && auraKey(e) === id)) continue;
          const aura = liveAuras.get(id);
          if (!aura) expire(id);
          else {
            const previous = states.get(id);
            const end = time + (aura.remaining ?? Infinity);
            if (previous) {
              previous.count = aura.stacks;
              previous.end = end;
            } else states.set(id, { count: aura.stacks, end });
          }
        }
      }
      if (target.root.visible) {
        groundResponse(ground, time);
        if (done) finishBurst(b, origin, ground, time - end, landing);
        else if (frame.selected !== false) selection(b, ground, execute, time, frame.world?.target.facing);
      }
      sweep.draw(done ? { ...frame, snapshot: null } : frame, feet);
      if (states.size && !done && warrior.root.visible) {
        body.rightEdge = sweep.metal(false);
        body.leftEdge = sweep.metal(true);
      }
      for (const [id, start] of casting) {
        const life = bursts[id] ? 0.35 : Math.min(0.235, gestures.get(id) ?? 0.235);
        if (time - start >= life) casting.delete(id);
        else if (warrior.root.visible) {
          const t = (time - start) / life;
          if (bursts[id]) light.flash(body, bursts[id], 1.28 * (1 - t) ** 2);
          if (id === "death_wish") light.deathWish(t);
          else cast(b, body, id, t);
        }
      }
      let flare = 0;
      if (states.has("death_wish")) {
        for (const f of active) {
          if (f.outcome === "hit" || f.outcome === "crit" || f.outcome === "glance")
            flare = Math.max(flare, 1 - (time - f.start) / 0.166);
        }
      }
      for (const id of auraIds) {
        const state = states.get(id);
        if (!state) continue;
        if (time >= state.end) {
          expire(id);
          continue;
        }
        if (id === "sunder_armor" && target.root.visible && !done)
          grooves.value = state.count;
        else if (id === "rend" && target.root.visible && !done) wound(b, center);
        else if (!done && warrior.root.visible) {
          const left = state.end - time;
          if (id === "death_wish")
            light.heat((0.7 + 0.11 * Math.sin(time * 5) + 0.83 * flare) * Math.min(1, left / 0.105));
          buff(b, body, id, time, left, state.count, flare);
        }
      }
      if (!done && warrior.root.visible) {
        for (const charge of charges) {
          const t = (time - charge.start) / 0.175;
          if (t >= 1 || states.has(charge.id)) continue;
          spent(b, charge.main, 1, charge.id, t);
          spent(b, charge.off, -1, charge.id, t);
        }
      }
      flights.draw(time, body.main, target.root.visible ? contact : undefined);
      for (let i = active.length - 1; i >= 0; i--) {
        if (!draw(active[i], time - active[i].start, center, ground, body)) active.splice(i, 1);
      }
      b.finish();
    },
  };
}
