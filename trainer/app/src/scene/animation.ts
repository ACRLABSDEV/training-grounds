import * as T from "three";
import type { CombatEvent, Snapshot } from "../../../contracts/engine";
import type { AnimationModule, AnimationSetup, SceneEvent } from "../../../contracts/scene";

type Hand = "main" | "off";
type Part = Hand | "body" | "root";
type Lane = Hand | "ability" | "gesture" | "preview";
type Damage = Extract<CombatEvent, { kind: "damage" }>;
type Metadata = {
  loop?: boolean;
  markers?: { contact?: number; contact_oh?: number };
  command?: string;
  group?: string;
  sources?: string[];
  prop?: { hideWeapon?: [number, number] };
};

const parts: Part[] = ["body", "root", "main", "off"];
const hands: Hand[] = ["main", "off"];
const priority: Lane[] = ["preview", "ability", "main", "off", "gesture"];
const white = { main: "attack_mh", off: "attack_oh" };
const heavy = new Set(["bloodthirst", "execute", "overpower", "heroic_strike", "sunder_armor"]);
const melee = new Set([...heavy, "hamstring", "rend", "whirlwind"]);
const procs = new Set(["windfury", "extra_attack", "item_proc"]);
const normalize = (name: string) => name.toLowerCase().replaceAll(" ", "_");
const smooth = T.MathUtils.smoothstep;

function swinging(hit: Damage): Hand | undefined {
  switch (normalize(hit.source)) {
    case "mh_white":
    case "main_hand":
    case "heroic_strike":
      return "main";
    case "oh_white":
    case "off_hand":
      return "off";
    case "white":
    case "swing":
    case "auto_attack":
      return hit.hand;
  }
}

function fallback(id: string) {
  if (id === "walk") return "idle_combat_2";
  if (id === "charge") return "battle_stance";
  if (id === "intercept") return "berserker_stance";
  if (heavy.has(id)) return "strike_heavy";
  if (id === "rend" || id === "hamstring") return "attack_mh";
  if (id === "whirlwind" || id.startsWith("attack_")) return id;
  return "shout";
}

export function motion(event: CombatEvent) {
  if (event.kind === "cast") return fallback(normalize(event.command));
  if (event.kind === "stance") return event.to + "_stance";
  if (event.kind === "damage" && normalize(event.source) !== "heroic_strike") {
    const hand = swinging(event);
    if (hand) return white[hand];
  }
}

function region(track: T.KeyframeTrack): Part {
  const name = track.name.split(".")[0];
  if (name === "pivot" || name === "root" || name === "hips") return "root";
  if (/^(clavicle|pauldron|upper_arm|arm|forearm|hand|weapon|index|middle|ring|thumb)/.test(name))
    return name.endsWith("_r") ? "main" : "off";
  return "body";
}

const legacyMarkers: Record<string, number> = {
  attack_mh: 0.262,
  attack_oh: 0.279,
  strike_heavy: 0.42,
  whirlwind: 0.288,
  shout: 0.4,
};

const padEntryMs: Record<string, number> = {
  attack_mh: 27,
  attack_mh_2: 29,
  attack_mh_3: 32,
  attack_oh: 29,
  attack_oh_2: 26,
  attack_oh_3: 23,
  heroic_strike: 24,
  bloodthirst: 21,
  execute: 26,
  overpower: 19,
  hamstring: 26,
  rend: 26,
  sunder_armor: 23,
  whirlwind: 18,
};

function entryOffset({ warrior, assets }: AnimationSetup, name: string) {
  if (!warrior.rig || !assets.manifest.target || !padEntryMs[name]) return 0;
  const { hand_r, hand_l } = warrior.sockets;
  const off = name.startsWith("attack_oh");
  if (!off && !hand_r?.getObjectByName("mace")) return 0;
  if ((off || name === "whirlwind") && !hand_l?.getObjectByName("axe")) return 0;
  return padEntryMs[name] / 1000;
}

function legacyTrack(clip: string, track: T.KeyframeTrack, advance: number) {
  if (track.name === "pivot.position") {
    const shifted = track.clone();
    for (let i = 2; i < shifted.values.length; i += 3) shifted.values[i] += advance;
    return shifted;
  }
  if (clip !== "strike_heavy" || !/^arm_[rl]\.quaternion$/.test(track.name)) return track;
  const raised = track.clone();
  const side = track.name.startsWith("arm_r") ? 1 : -1;
  const rotation = new T.Quaternion();
  const lift = new T.Quaternion();
  raised.times.forEach((t, i) => {
    const weight = smooth(t, 0.3, 0.425) * (1 - smooth(t, 0.47, 0.63));
    lift.setFromEuler(new T.Euler(-0.29 * weight, 0, side * 0.18 * weight));
    rotation
      .fromArray(track.values, i * 4)
      .premultiply(lift)
      .toArray(raised.values, i * 4);
  });
  return raised;
}

function library({ warrior, assets }: AnimationSetup) {
  const mixer = new T.AnimationMixer(warrior.root);
  const legacy = warrior.bones.has("pivot") && !warrior.rig;
  const modernWeapons = legacy && assets.manifest.weapons?.forward === "+Z";
  const markers = modernWeapons
    ? { ...legacyMarkers, attack_oh: 0.263, whirlwind: 0.285 }
    : legacyMarkers;
  const metadata = (legacy ? {} : (assets.manifest.warriorClips?.clips ?? {})) as Record<
    string,
    Metadata
  >;
  const byName = new Map<string, Take>();
  const groups = new Map<string, Take[]>();
  const sources = new Map<string, string>();
  for (const clip of warrior.clips) {
    const meta = metadata[clip.name];
    const contact = meta?.markers?.contact ?? (legacy ? markers[clip.name] : 0) ?? 0;
    const off =
      meta?.markers?.contact_oh ?? (legacy && clip.name === "whirlwind" ? 0.619 : contact);
    const channels = new Map<Part, T.KeyframeTrack[]>();
    for (const track of clip.tracks) {
      const part = region(track);
      if (!channels.has(part)) channels.set(part, []);
      channels
        .get(part)!
        .push(legacy ? legacyTrack(clip.name, track, modernWeapons ? 0.23 : 0.35) : track);
    }
    const take: Take = {
      name: clip.name,
      hideWeapon: meta?.prop?.hideWeapon,
      duration: clip.duration,
      loop: meta?.loop ?? clip.name === "idle_combat",
      contact,
      off,
      channels,
      pool: [],
    };
    byName.set(clip.name, take);
    if (meta?.command) byName.set(meta.command, take);
    for (const source of meta?.sources ?? []) sources.set(source, clip.name);
    const group = meta?.group ?? clip.name.replace(/_\d+$/, "");
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(take);
  }
  for (const group of groups.values()) group.sort((a, b) => a.name.localeCompare(b.name));

  function acquire(take: Take) {
    let actions = take.pool.find((set) => !set[0]?.action.isScheduled());
    if (!actions) {
      actions = Array.from(take.channels, ([part, tracks]) => {
        const clip = new T.AnimationClip(take.name, take.duration, tracks);
        return { part, action: mixer.clipAction(clip) };
      });
      take.pool.push(actions);
    }
    for (const { action } of actions) {
      action.reset().setLoop(T.LoopOnce, 1).play();
      action.paused = true;
    }
    return actions;
  }

  function alignGrip() {
    if (!modernWeapons) return;
    for (const hand of [warrior.sockets.hand_r, warrior.sockets.hand_l]) {
      const weapon = hand?.children.find((node) => !("isBone" in node));
      if (weapon && weapon.quaternion.w === 1)
        weapon.rotation.set(-Math.PI / 2, 0, weapon.name === "axe" ? Math.PI / 2 : 0);
    }
  }
  return { mixer, byName, groups, sources, acquire, alignGrip };
}

type Actions = { part: Part; action: T.AnimationAction }[];
type Take = {
  name: string;
  hideWeapon?: [number, number];
  duration: number;
  loop: boolean;
  contact: number;
  off: number;
  channels: Map<Part, T.KeyframeTrack[]>;
  pool: Actions[];
};

interface Layer {
  take: Take;
  actions: Actions;
  lane: Lane;
  id: string;
  origin: number;
  start: number;
  due: number;
  fade: number;
  release: number;
  stop: number;
  weight: number;
  inset: number;
}

function item(events: readonly SceneEvent[], cast: SceneEvent) {
  for (let i = events.indexOf(cast) + 1; i < events.length; i++) {
    const event = events[i];
    if (event.t !== cast.t || event.kind === "cast") break;
    if (event.kind === "damage" && event.source === "explosive") return "dynamite";
    if (event.kind !== "aura" || event.change === "fade") continue;
    if (/mighty rage|potion/i.test(event.name)) return "potion";
    if (/berserking|blood fury|elune's light/i.test(event.name)) return "berserking";
    return "item";
  }
}

function influence(peak: number, other: number) {
  if (peak === 1 && other === 1) return 0.5;
  return (1 - other) / (1 - peak * other);
}

export function animation(setup: AnimationSetup): AnimationModule {
  const { mixer, byName, groups, sources, acquire, alignGrip } = library(setup);
  const active: Layer[] = [];
  const pending: Partial<Record<Hand, Layer>> = {};
  const count = { main: 0, off: 0 };
  const idle = byName.get("idle_combat");
  let base: Actions = [];
  let held = false;
  let now = 0;
  let epoch = 0;
  let hidden: T.Object3D | undefined;

  function showWeapon(hide: boolean) {
    const hand = hide ? setup.warrior.sockets?.hand_r : undefined;
    const weapon = hand?.children.find((node) => node.name === "mace" || node.name === "mace_2h");
    if (weapon === hidden) return;
    if (hidden) hidden.visible = true;
    hidden = weapon?.visible ? weapon : undefined;
    if (hidden) hidden.visible = false;
  }

  function reset() {
    showWeapon(false);
    alignGrip();
    mixer.stopAllAction();
    active.length = 0;
    pending.main = pending.off = undefined;
    count.main = count.off = 0;
    epoch = now;
    held = false;
    base = idle ? acquire(idle) : [];
  }

  function begin(take: Take, lane: Lane, id: string, origin: number, due: number, fade: number) {
    const layer: Layer = {
      take,
      actions: acquire(take),
      lane,
      id,
      origin,
      start: now,
      due,
      fade,
      release: Infinity,
      stop: Infinity,
      weight: 0,
      inset: lane === "preview" ? 0 : entryOffset(setup, take.name),
    };
    active.push(layer);
    return layer;
  }

  function release(layer: Layer, seconds: number) {
    layer.release = now;
    layer.stop = now + seconds;
  }

  function choose(hand: Hand, heroic: boolean) {
    if (heroic) return byName.get("heroic_strike") ?? byName.get("strike_heavy");
    const variants = groups.get(white[hand]);
    return variants?.[count[hand] % variants.length] ?? byName.get(white[hand]);
  }

  function forecast(snapshot: Snapshot, hand: Hand) {
    const timer = snapshot.swing[hand];
    let remaining = timer?.remaining ?? Infinity;
    if (snapshot.autoAttacking === false) remaining = Infinity;
    else if (snapshot.travel) {
      const { start, duration } = snapshot.travel;
      remaining = hand === "main" ? start + duration - (snapshot.elapsed ?? snapshot.t) : Infinity;
    } else if (!snapshot.started) {
      remaining = snapshot.phase === "prepull" ? Infinity : remaining + Math.max(0, 3 - now);
    }
    const heroic = hand === "main" && snapshot.heroicStrikeQueued;
    const take = choose(hand, heroic);
    const old = pending[hand];
    if (!take || remaining > take.contact + 1e-6 || remaining + snapshot.t > snapshot.duration) {
      if (old) release(old, 0.07);
      pending[hand] = undefined;
      return;
    }
    const due = now + remaining;
    if (old && old.take === take && Math.abs(old.due - due) < 0.002) return;
    const fade = Math.min(0.055, remaining);
    if (old) release(old, fade);
    const id = heroic ? "heroic_strike" : white[hand];
    pending[hand] = begin(take, hand, id, snapshot.t, due, fade);
  }

  function land(hand: Hand, hit: Damage) {
    const heroic = normalize(hit.source) === "heroic_strike";
    const take = choose(hand, heroic);
    const swing = pending[hand];
    pending[hand] = undefined;
    if (!heroic) count[hand]++;
    if (!take) return;
    if (swing?.take === take) {
      swing.due = now;
      swing.fade = 0;
    } else {
      if (swing) release(swing, 0.055);
      begin(take, hand, heroic ? "heroic_strike" : white[hand], hit.t, now, 0);
    }
  }

  function perform(id: string, origin: number) {
    const existing = active.find((layer) => layer.id === id && layer.origin === origin);
    if (existing) return existing;
    const take = byName.get(id) ?? byName.get(fallback(id)) ?? byName.get("battle_shout");
    if (!take) return;
    const ability = melee.has(id);
    const lead = Math.min(ability ? 0.12 : 0.16, Math.max(0, take.contact - 1 / 60));
    const layer = begin(take, ability ? "ability" : "gesture", id, origin, now + lead, 0.055);
    layer.start -= 1 / 60;
    return layer;
  }

  function schedule(events: readonly SceneEvent[]) {
    const times = new Map<SceneEvent, number>();
    const triggers = new Map<number, number>();
    for (const event of events) {
      if (event.kind === "damage") {
        const hand = swinging(event);
        if (hand) {
          land(hand, event);
          triggers.set(event.t, now);
          continue;
        }
      }
      let id: string;
      if (event.kind === "cast") {
        id = normalize(event.command);
        if (id === "heroic_strike") continue;
        if (id.startsWith("use_")) id = item(events, event) ?? byName.get(id)?.name ?? "item";
      } else if (event.kind === "stance") {
        id = event.to + "_stance";
      } else if (event.kind === "damage" && event.outcome !== "tick") {
        const src = normalize(event.source);
        if (procs.has(src)) continue;
        id = sources.get(src) ?? src.replace(/^whirlwind_(mh|oh)$/, "whirlwind");
        if (id === "explosive") id = "dynamite";
        if (!melee.has(id) && id !== "dynamite") continue;
      } else continue;
      const layer = perform(id, event.t);
      if (!layer) continue;
      const second =
        event.kind === "damage" &&
        id === "whirlwind" &&
        (event.hand === "off" || event.source === "whirlwind_oh");
      const due = layer.due + (second ? layer.take.off - layer.take.contact : 0);
      times.set(event, due);
      if (layer.lane === "ability" || id === "dynamite") triggers.set(event.t, due);
    }
    return events.map((event) => {
      let contactTime = times.get(event) ?? now;
      if (
        (event.kind === "aura" && event.on === "target" && event.change !== "fade") ||
        (event.kind === "damage" && procs.has(event.source))
      )
        contactTime = triggers.get(event.t) ?? now;
      return { ...event, contactTime };
    });
  }

  function sample() {
    for (let i = active.length - 1; i >= 0; i--) {
      const layer = active[i];
      const { take, lane, due, fade, start, release, stop } = layer;
      const t = now - due + take.contact;
      const recovery = lane === "gesture" ? 0.14 : 0.29;
      const end =
        lane === "preview" || !take.off
          ? take.duration
          : Math.min(take.duration, take.off + recovery);
      if (t >= end || now >= stop) {
        for (const { action } of layer.actions) action.stop();
        active.splice(i, 1);
        continue;
      }
      const attack = fade ? smooth(now - start, 0, fade) : 1;
      const carry = now <= release ? 1 : 1 - smooth(now, release, stop);
      const fadeOut = layer.id === "whirlwind" ? 0.085 : 0.18;
      layer.weight = attack * carry * (1 - smooth(t, Math.max(take.off, end - fadeOut), end));
      const offset = layer.inset * smooth(t, 0, take.contact * 0.55);
      for (const { action } of layer.actions) action.time = Math.max(0, t - offset);
    }
    const strike = { main: 0, off: 0 };
    for (const layer of active) {
      const lane = layer.lane;
      if (lane !== "main" && lane !== "off") continue;
      const force = layer.weight * (1 - smooth(Math.abs(now - layer.due), 0, 0.09));
      strike[lane] = Math.max(strike[lane], force);
    }
    let hide = false;
    for (const part of parts) {
      let rest = 1;
      const shared = part === "body" || part === "root";
      const guard = shared ? Math.max(strike.main, strike.off) : strike[part];
      for (const lane of priority) {
        for (let i = active.length - 1; i >= 0; i--) {
          const layer = active[i];
          if (layer.lane !== lane) continue;
          const channel = layer.actions.find((entry) => entry.part === part);
          if (!channel) continue;
          let alpha = layer.weight;
          if (lane === "main" || lane === "off") {
            if (!shared && part !== lane) alpha = 0;
            if (shared && lane === "main") alpha *= influence(strike.main, strike.off);
          }
          if (lane === "ability" && !(part === "root" && layer.id === "whirlwind")) {
            const gap = now - layer.due;
            const peak =
              part === "off" && layer.id !== "whirlwind" ? 0 : 1 - smooth(Math.abs(gap), 0, 0.09);
            alpha *= influence(peak, guard);
          }
          channel.action.setEffectiveWeight(rest * alpha);
          const window = layer.take.hideWeapon;
          if (window && part === "main" && rest * alpha > 0.5) {
            const time = channel.action.time;
            hide = time >= window[0] && time < window[1];
          }
          rest *= 1 - alpha;
        }
      }
      for (const { part: region, action } of base) {
        if (region !== part) continue;
        action.time = (now - epoch) % action.getClip().duration;
        action.setEffectiveWeight(rest);
      }
    }
    showWeapon(hide);
    mixer.update(0);
  }

  function select(name: string) {
    const take = byName.get(name);
    if (!take)
      throw new Error(`Unknown clip "${name}". Available: ${[...byName.keys()].join(", ")}`);
    reset();
    return take;
  }

  reset();
  return {
    contacts: [],
    pose(name, seconds) {
      if (!Number.isFinite(seconds)) throw new Error("Expected finite clip time");
      const take = select(name);
      held = true;
      const window = take.hideWeapon;
      if (window) showWeapon(seconds >= window[0] && seconds < window[1]);
      for (const { action } of base) action.stop();
      for (const { action } of acquire(take)) {
        action.time = T.MathUtils.clamp(seconds, 0, take.duration);
        action.setEffectiveWeight(1);
      }
      mixer.update(0);
    },
    play(name) {
      const take = select(name);
      if (take.loop) {
        for (const { action } of base) action.stop();
        base = acquire(take);
      } else begin(take, "preview", name, now, now + take.contact, 0);
      sample();
    },
    update({ time, snapshot, events }) {
      const rewind = time < now;
      now = time;
      const pull = events.some((event) => event.kind === "phase" && event.phase === "start");
      if (rewind || (pull && !pending.main)) reset();
      this.contacts = events;
      if (held) return;
      if (events.length) this.contacts = schedule(events);
      if (snapshot && !snapshot.finished) {
        for (const hand of hands) forecast(snapshot, hand);
      }
      sample();
    },
  };
}
