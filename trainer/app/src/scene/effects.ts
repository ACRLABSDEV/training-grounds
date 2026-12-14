import * as T from "three";
import type { AuraView, HitOutcome, Snapshot } from "../../../contracts/engine";
import type { EffectsModule, EffectsSetup, SceneEvent } from "../../../contracts/scene";
import { layout } from "../hud/layout";
import { critImpact } from "./combatText";
import { Brush, type Point } from "./effectsBrush";
import { closing, concussion, finishBurst, footfall, rupture } from "./effectsGround";
import { blast, cut, impact, stacks, wound } from "./effectsStrike";
import { trails } from "./effectsTrails";
import { buff, buffEnd, cast, projectile, selection, threshold, type Body } from "./effectsWarrior";

const self = new Set([
  "shout",
  "battle_shout",
  "demoralizing_shout",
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
]);
const cuts = new Set([
  "rend",
  "sunder_armor",
  "bloodthirst",
  "execute",
  "heroic_strike",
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
};
const auraIds = Object.keys(previewDuration);

function key(name: string) {
  if (/^(berserking|blood fury|elune's light|racial)$/i.test(name)) return "racial";
  if (/potion|^mighty rage$/i.test(name)) return "potion";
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

function anchor({ container, target, camera }: EffectsSetup) {
  const pos = new T.Vector3();
  const plate = layout.nameplate;
  let style: HTMLStyleElement | undefined;
  let last = "";
  return (visible: boolean) => {
    if (!container.ownerDocument) return;
    if (!visible) {
      style?.remove();
      style = undefined;
      last = "";
      return;
    }
    target.anchors.nameplate.getWorldPosition(pos).project(camera);
    const x = (1 + pos.x) / 2;
    const y = (1 - pos.y) / 2;
    const dx = T.MathUtils.clamp(x - (plate.left + plate.right) / 2, -0.32, 0.32);
    const banner = container.ownerDocument.querySelector<HTMLElement>(".hud .windows");
    const top = banner?.style.top;
    const limit = top?.endsWith("%") ? parseFloat(top) / 100 - 0.007 : 1;
    const dy = T.MathUtils.clamp(Math.min(y - 0.012, limit) - plate.bottom, -0.079, 0);
    const css = `.hud .nameplate,.hud .plateDebuffs{translate:${(dx * 100).toFixed(3)}vw ${(dy * 100).toFixed(3)}vh}`;
    if (last === css) return;
    if (!style) {
      style = container.ownerDocument.createElement("style");
      container.append(style);
    }
    style.textContent = last = css;
  };
}

type Strike = {
  start: number;
  id: string;
  outcome?: HitOutcome;
  off: boolean;
  side: boolean;
  strength?: number;
};
type Flight = { start: number; end: number; from: Point };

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
  const sweep = trails(setup, b);
  const plate = anchor(setup);
  const gestures = new Map<string, number>();
  const clips = setup.assets.manifest.warriorClips?.clips as
    | Record<string, { markers: { contact: number }; length: number }>
    | undefined;
  for (const [name, take] of Object.entries(clips ?? {})) {
    if (take.length > take.markers.contact)
      gestures.set(key(name), take.length - take.markers.contact);
  }
  const scheduled: SceneEvent[] = [];
  const active: Strike[] = [];
  const casting = new Map<string, number>();
  const flights: Flight[] = [];
  const states = new Map<string, { end: number; count: number }>();
  const liveAuras = new Map<string, AuraView>();
  const fading = new Map<string, number>();
  const origin = new T.Vector3();
  const heel = new T.Vector3();
  let ending: number | undefined;
  let stepTime = -Infinity;
  let travelling = false;
  let execute = false;
  let preview = false;
  let last = 0;

  function reset() {
    flights.length = active.length = scheduled.length = 0;
    execute = preview = false;
    states.clear();
    casting.clear();
    liveAuras.clear();
    fading.clear();
    ending = undefined;
    travelling = false;
    stepTime = -Infinity;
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
    active.push({ id, start, outcome, off, side, strength });
  }

  function expire(id: string, now: number) {
    if (states.delete(id) && id !== "rend" && id !== "sunder_armor") fading.set(id, now);
  }

  function release(event: SceneEvent, now: number, snapshot: Snapshot | null) {
    switch (event.kind) {
      case "phase":
        if (event.phase === "execute" && !execute) {
          execute = true;
          ignite("threshold", now);
        }
        break;
      case "aura": {
        const id = auraKey(event);
        if (event.change === "fade") {
          expire(id, now);
          break;
        }
        if (!snapshot && previewDuration[id]) {
          const count = event.change === "gain" ? 1 : (states.get(id)?.count ?? 0) + 1;
          states.set(id, { end: now + previewDuration[id], count: Math.min(5, count) });
        }
        if (id === "racial" || id === "potion") ignite(id, now);
        if (
          (id === "sunder_armor" || id === "rend") &&
          (!snapshot ||
            event.t > 0 ||
            animation.contacts.some((e) => e.kind === "cast" && e.command === id))
        )
          ignite(id, now, "hit");
        break;
      }
      case "stance":
        ignite(event.to + "_stance", now);
        break;
      case "cast": {
        const id = key(event.command);
        if (self.has(id)) ignite(id, now);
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
        const off = event.hand === "off" || /^(oh_white|whirlwind_oh)$/.test(event.source);
        const side =
          !!event.hand ||
          /^(mh_white|oh_white|windfury|extra_attack|whirlwind_[mo]h)$/.test(event.source);
        ignite(event.source, now, event.outcome, off, side, impactImpulse(event)?.strength);
        break;
      }
    }
  }

  function groundResponse(ground: Point, time: number) {
    let peak: Strike | undefined;
    let force = 0;
    let light = 0;
    for (const f of active) {
      const age = time - f.start;
      if (f.outcome === "hit" || f.outcome === "crit")
        light += T.MathUtils.smoothstep(0.26 - age, 0, 0.14);
      if (f.id === "execute" && f.strength !== undefined && age < 0.37)
        rupture(b, ground, age / 0.37);
      else if (f.outcome === "crit" && f.strength !== undefined && age < 0.3) {
        const pressure = (0.4 + f.strength * 0.6) * (1 - age / 0.3);
        if (pressure > force) {
          force = pressure;
          peak = f;
        }
      }
    }
    if (peak) concussion(b, ground, (time - peak.start) / 0.3, peak.off, peak.strength!);
    return 1 - 0.3 * T.MathUtils.smoothstep(light, 1, 2);
  }

  function draw(f: Strike, age: number, center: Point, ground: Point, focus: number) {
    const { id, off, side, outcome } = f;
    if (!target.root.visible) return age < 0.56;
    if (id === "threshold") {
      if (age >= 0.56) return false;
      threshold(b, center, age / 0.56);
      closing(b, ground, age / 0.56);
      return true;
    }
    const p = side
      ? b.at(
          target.anchors[off ? "impact_l" : "impact_r"].getWorldPosition(b.point()),
          0,
          0,
          off ? 1.73 : 0.42,
        )
      : center;
    const landed = outcome && !["miss", "dodge", "parry", "tick"].includes(outcome);
    const contactLife =
      outcome === "crit" ? 0.305 : outcome === "glance" ? 0.165 : landed ? 0.28 : 0.31;
    const signatureLife = landed ? (id === "explosive" ? 0.43 : cuts.has(id) ? 0.285 : 0) : 0;
    if (age >= Math.max(contactLife, signatureLife))
      return id === "execute" && f.strength !== undefined && age < 0.37;
    if (age < signatureLife) {
      if (id === "explosive") blast(b, p, age / signatureLife);
      else cut(b, b.at(p, 0, 0, 0.28), id, age / signatureLife, focus);
    }
    if (outcome && age < contactLife)
      impact(
        b,
        landed ? p : b.at(p, 0, 0, 0.42),
        outcome,
        off,
        age / contactLife,
        f.strength,
        focus,
      );
    return true;
  }

  return {
    reset,
    update(frame) {
      const { time, snapshot, hudVisible } = frame;
      const contacts = animation.contacts;
      const pull = contacts.some((e) => e.kind === "phase" && e.phase === "start");
      if (time < last || (preview && pull)) reset();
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
      plate(!!snapshot?.started && hudVisible && target.root.visible);
      b.begin(camera);
      const feet = warrior.root.getWorldPosition(b.point());
      feet.y += 0.08;
      const ground = target.root.getWorldPosition(b.point());
      ground.y += 0.052;
      if (pull || travelling !== !!snapshot?.travel) {
        stepTime = time;
        heel.copy(feet);
      }
      travelling = !!snapshot?.travel;
      if (!done && warrior.root.visible && time - stepTime < 0.38)
        footfall(b, heel, (time - stepTime) / 0.38);
      const head = warrior.bones.get("head")?.getWorldPosition(b.point()) ?? b.at(feet, 0, 1.77);
      const body: Body = {
        feet,
        head,
        chest: b.point().lerpVectors(feet, head, 0.81),
        main: warrior.sockets.hand_r?.getWorldPosition(b.point()) ?? b.at(feet, 0.5, 1.27),
        off: warrior.sockets.hand_l?.getWorldPosition(b.point()) ?? b.at(feet, -0.5, 1.27),
      };
      const contact = target.anchors.impact_c.getWorldPosition(b.point());
      const center = b.at(contact, 0, 0, 0.24);
      if (done && ending !== end) {
        ending = end;
        origin.copy(center);
      }
      for (const event of contacts) {
        sweep.receive(event);
        if (event.kind === "damage" && event.source === "explosive" && event.contactTime > time)
          flights.push({ start: time, end: event.contactTime, from: body.main.clone() });
        scheduled.push(event);
      }
      for (let i = 0; i < scheduled.length;) {
        const event = scheduled[i];
        if (event.contactTime > time) i++;
        else {
          release(event, event.contactTime, snapshot);
          scheduled.splice(i, 1);
        }
      }
      if (snapshot) {
        if (snapshot.inExecute && !execute && !done) ignite("threshold", time);
        execute = snapshot.inExecute || active.some((f) => f.id === "threshold");
        liveAuras.clear();
        for (const aura of snapshot.auras) liveAuras.set(auraKey(aura), aura);
        for (const aura of snapshot.targetAuras) {
          const id = auraKey(aura);
          if (id === "sunder_armor" || id === "rend") liveAuras.set(id, aura);
        }
        for (const id of auraIds) {
          if (scheduled.some((e) => e.kind === "aura" && auraKey(e) === id)) continue;
          const aura = liveAuras.get(id);
          if (!aura) expire(id, time);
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
      const focus = target.root.visible ? groundResponse(ground, time) : 1;
      if (target.root.visible) {
        if (!done) selection(b, ground, execute, time);
        else finishBurst(b, origin, ground, time - end);
      }
      sweep.draw(done ? { ...frame, snapshot: null } : frame, feet, contact, body.main);
      for (const [id, start] of casting) {
        const life = Math.min(0.48, gestures.get(id) ?? 0.48);
        if (time - start >= life) casting.delete(id);
        else if (warrior.root.visible) cast(b, body, id, (time - start) / life);
      }
      for (const id of auraIds) {
        const state = states.get(id);
        if (!state) continue;
        if (time >= state.end) {
          expire(id, state.end);
          continue;
        }
        fading.delete(id);
        if (id === "sunder_armor" && target.root.visible && !done)
          stacks(
            b,
            b.at(target.anchors.debuff.getWorldPosition(b.point()), 0, 0, 0.23),
            state.count,
          );
        else if (id === "rend" && target.root.visible && !done) wound(b, center, time);
        else if (warrior.root.visible) buff(b, body, id, time, state.end - time);
      }
      for (const [id, start] of fading) {
        if (time - start >= 0.18) fading.delete(id);
        else if (warrior.root.visible) buffEnd(b, body, id, (time - start) / 0.18);
      }
      for (let i = flights.length - 1; i >= 0; i--) {
        const { from, start, end } = flights[i];
        if (time >= end) flights.splice(i, 1);
        else if (warrior.root.visible && target.root.visible)
          projectile(b, from, center, (time - start) / (end - start));
      }
      for (let i = active.length - 1; i >= 0; i--) {
        if (!draw(active[i], time - active[i].start, center, ground, focus)) active.splice(i, 1);
      }
      b.finish();
    },
  };
}
