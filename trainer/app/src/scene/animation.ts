import * as T from "three";
import type { CombatEvent, Snapshot } from "../../../contracts/engine";
import type { AnimationModule, AnimationSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { motionPlayer, type Gait } from "./animationMotion";
import { contactPose, type Reach } from "./animationPose";
import { METRES_PER_YARD } from "./travel";
import { handItems } from "./warriorProps";

type Hand = "main" | "off";
type Part = Hand | "body" | "root";
type Lane = Hand | "ability" | "coil" | "gesture" | "preview";
type Damage = Extract<CombatEvent, { kind: "damage" }>;
type Metadata = {
  loop?: boolean;
  readyLoop?: [number, number];
  instant?: boolean;
  markers?: { contact?: number; contact_oh?: number };
  command?: string;
  group?: string;
  sources?: string[];
  prop?: { hideWeapon?: [number, number]; attach?: [number, number] };
};

const parts: Part[] = ["body", "root", "main", "off"];
const hands: Hand[] = ["main", "off"];
const priority: Lane[] = ["preview", "ability", "coil", "main", "off", "gesture"];
const white = { main: "attack_mh", off: "attack_oh" };
const heavy = new Set(["bloodthirst", "execute", "overpower", "heroic_strike", "sunder_armor"]);
const melee = new Set([...heavy, "hamstring", "rend", "whirlwind", "pummel", "shield_bash",
  "mocking_blow", "spearing_strike", "thunder_clap", "disarm", "slam"]);
const offSkills = new Set(["shield_bash", "disarm"]);
const quiet = new Set(["heroic_strike", "cleave", "slam", "start_attack", "stop_attack", "stop_casting",
  "equip_immovable_object", "equip_frostbite"]);
const approach = new Set(["walk", "charge", "intercept"]);
const procs = new Set(["windfury", "extra_attack", "item_proc"]);
const normalize = (name: string) => name.toLowerCase().replaceAll(" ", "_");
const smooth = T.MathUtils.smoothstep;

export function strikeContactDelay(strike: string | CombatEvent, queued = false): number {
  if (queued) return 0;
  let name: string;
  if (typeof strike === "string") name = strike;
  else if (strike.kind === "cast" && !strike.queued) name = strike.command;
  else if (strike.kind === "damage" && strike.outcome !== "tick") name = strike.source;
  else return 0;
  const id = normalize(name).replace(/^whirlwind_(mh|oh)$/, "whirlwind");
  if (!melee.has(id) || id === "heroic_strike" || id === "slam") return 0;
  return id === "pummel" || id === "shield_bash" || id === "hamstring" ? 7 / 60 : 0.132;
}

function swingTime(age: number, part: Part) {
  const lead = part === "root" ? 0.019 : part === "body" ? 0.009 : 0;
  const sweep = 1 - smooth(Math.abs(age), 0.05, age < 0 ? 0.155 : 0.125);
  const drive = smooth(-age, 0, 0.055);
  return age * (1 - (age < 0 ? 0.51 : 0.34) * sweep) + lead * sweep * drive;
}

function coilSeconds(id: string) {
  return strikeContactDelay(id) || 5 / 60;
}

function pressedTime(contact: number, until: number, part: Part, duration: number) {
  const delay = part === "root" ? 0.012 : part === "body" ? 0.025 : 0.041;
  const release = T.MathUtils.clamp(until / (duration - delay), 0, 1);
  const arc = release * (0.76 + 0.24 * release);
  return contact - Math.min(contact - 1 / 30, 0.1) * arc;
}

function swinging(hit: Damage): Hand | undefined {
  switch (normalize(hit.source)) {
    case "mh_white":
    case "main_hand":
    case "heroic_strike":
    case "cleave":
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
  if (id === "defensive_stance") return "battle_stance";
  if (id === "cleave") return "heroic_strike";
  if (offSkills.has(id)) return "attack_oh";
  if (id === "pummel" || id === "mocking_blow" || id === "spearing_strike" || id === "slam")
    return "sunder_armor";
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
  if (/^(pivot$|root$|hips$|thigh_|shin_|foot_|toe|tabard_)/.test(name)) return "root";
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
  const locomotion = assets.manifest.warriorLocomotion?.clips as Record<string, Gait> | undefined;
  const gaits: Record<string, Gait> = {};
  for (const clip of warrior.clips) {
    const gait = locomotion?.[clip.name];
    if (gait) gaits[clip.name] = { ...gait, duration: gait.duration ?? clip.duration };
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
      readyLoop: meta?.readyLoop,
      instant: meta?.instant ?? false,
      hideWeapon: meta?.prop?.hideWeapon,
      attach: meta?.prop?.attach,
      duration: clip.duration,
      loop: gait?.loop ?? meta?.loop ?? clip.name === "idle_combat",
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
  return { mixer, byName, groups, sources, acquire, alignGrip, gaits };
}

type Actions = { part: Part; action: T.AnimationAction }[];
type Take = {
  name: string;
  readyLoop?: [number, number];
  instant: boolean;
  hideWeapon?: [number, number];
  attach?: [number, number];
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
  preparing?: boolean;
  anticipate?: number;
  waiting?: boolean;
  paired?: boolean;
  contactFrame?: number;
  sweepRate?: number;
}

function item(events: readonly SceneEvent[], cast: SceneEvent) {
  for (let i = events.indexOf(cast) + 1; i < events.length; i++) {
    const event = events[i];
    if (event.t !== cast.t || event.kind === "cast") break;
    if (event.kind === "damage" && /^(explosive|thorium_grenade)$/.test(event.source)) return "dynamite";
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

function untilMelee(world: SceneFrame["world"]) {
  if (!world) return Infinity;
  const { target, player } = world;
  const x = target.position.x - player.position.x;
  const z = target.position.z - player.position.z;
  const vx = player.velocity.x - target.velocity.x;
  const vz = player.velocity.z - target.velocity.z;
  const closing = x * vx + z * vz;
  const outside = x * x + z * z - (5 * METRES_PER_YARD) ** 2;
  if (closing <= 0 || outside <= 0) return Infinity;
  const discriminant = closing ** 2 - (vx * vx + vz * vz) * outside;
  return discriminant > 0 ? outside / (closing + Math.sqrt(discriminant)) : Infinity;
}

export function animation(setup: AnimationSetup): AnimationModule {
  const { mixer, byName, groups, sources, acquire, alignGrip, gaits } = library(setup);
  const readyLoop = byName.get("idle_combat")?.readyLoop;
  const pose = contactPose(setup.warrior, !!readyLoop);
  const stride = motionPlayer(gaits, pose?.align);
  const hips = setup.warrior.bones.get("hips");
  let unlifted: number | undefined;
  function groundHips() {
    if (hips && unlifted !== undefined) hips.position.y = unlifted;
    unlifted = undefined;
  }
  const walking = new Map<string, Actions>();
  const showWeapon = handItems(setup.warrior.sockets?.hand_r);
  const braced = setup.warrior.bones.has("spine_04");
  const active: Layer[] = [];
  const pending: Partial<Record<Hand, Layer>> = {};
  const count = { main: 0, off: 0 };
  const idle = byName.get("idle_combat");
  let base: Actions = [];
  let held = false;
  let now = 0;
  let epoch = 0;
  let session = false;
  let queued: string | undefined;

  function reset() {
    pose?.reset();
    groundHips();
    showWeapon(false);
    alignGrip();
    mixer.stopAllAction();
    walking.clear();
    stride.reset();
    active.length = 0;
    pending.main = pending.off = undefined;
    queued = undefined;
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
    };
    active.push(layer);
    return layer;
  }

  function release(layer: Layer, seconds: number) {
    layer.release = now;
    layer.stop = now + seconds;
  }

  function choose(hand: Hand, replacement?: string) {
    if (replacement) return byName.get(replacement) ?? byName.get("heroic_strike") ?? byName.get("strike_heavy");
    const variants = groups.get(white[hand]);
    return variants?.[count[hand] % variants.length] ?? byName.get(white[hand]);
  }

  function prepare(snapshot: Snapshot) {
    const slam = snapshot.casts?.find((cast) => cast.actorId === "player" && cast.id === "slam");
    const id = slam ? "slam" : queued;
    queued = undefined;
    for (const layer of active) {
      if (!layer.preparing || layer.release <= now) continue;
      if (id === layer.id) return;
      if (id || layer.id === "slam" ||
          (layer.id === "heroic_strike" && !snapshot.heroicStrikeQueued) ||
          (layer.id === "cleave" && !snapshot.cleaveQueued)) release(layer, 0.08);
    }
    if (!id || !(melee.has(id) || id === "cleave")) return;
    const take = byName.get(id) ?? byName.get(fallback(id));
    if (!take) return;
    if (active.some(layer => layer.id === id && layer.lane === "ability" && layer.start >= now - 1 / 30)) return;
    const layer = begin(take, "gesture", id, snapshot.t, Infinity, slam ? 0.085 : 0.06);
    layer.preparing = true;
    layer.start = now - 1 / 60;
    if (take.instant && id !== "heroic_strike" && id !== "cleave") {
      layer.lane = "coil";
      const remaining = slam
        ? snapshot.castRemaining ?? (slam.start + slam.duration - (snapshot.elapsed ?? snapshot.t))
        : Math.max(snapshot.gcd?.remaining ?? 0, snapshot.commands?.[id]?.cooldown.remaining ?? 0, snapshot.castRemaining ?? 0);
      layer.anticipate = now + Math.max(0, remaining);
      layer.release = layer.anticipate;
      layer.stop = layer.release + 0.075;
      layer.fade = Math.min(layer.fade, coilSeconds(id));
    } else if (!slam) {
      layer.release = now + 0.085;
      layer.stop = now + 0.245;
    }
  }

  function forecast(snapshot: Snapshot, hand: Hand, world: SceneFrame["world"]) {
    const timer = snapshot.swing[hand];
    let remaining = timer?.remaining ?? Infinity;
    let waiting = braced && snapshot.started && snapshot.autoAttacking === true &&
      snapshot.inMelee === true && snapshot.facingTarget === false && !snapshot.travel;
    if (snapshot.autoAttacking === false) remaining = Infinity;
    else if (snapshot.travel) {
      const { start, duration } = snapshot.travel;
      remaining = hand === "main" ? start + duration - (snapshot.elapsed ?? snapshot.t) : Infinity;
    } else if (snapshot.facingTarget === false) {
      let crossing = Infinity;
      if (waiting && world && readyLoop) {
        const { player, target } = world;
        const x = Math.sin(player.facing), z = -Math.cos(player.facing);
        const behind = (player.position.x - target.position.x) * x + (player.position.z - target.position.z) * z;
        const retreat = (target.velocity.x - player.velocity.x) * x + (target.velocity.z - player.velocity.z) * z;
        if (behind > 0 && retreat > 0) crossing = behind / retreat;
      }
      if (crossing < 0.106 && remaining < 0.106) {
        waiting = false;
        remaining = Math.max(remaining, crossing);
      } else remaining = waiting ? Math.max(remaining, 0.06) : Infinity;
    } else if (snapshot.inMelee === false) {
      const closing = untilMelee(world);
      remaining = snapshot.started ? Math.max(remaining, closing) : hand === "main" ? closing : Infinity;
    } else if (!snapshot.started) {
      remaining = snapshot.phase === "prepull" ? Infinity : remaining + Math.max(0, 3 - now);
    }
    const replacement = hand === "main" ? snapshot.heroicStrikeQueued ? "heroic_strike" :
      snapshot.cleaveQueued ? "cleave" : undefined : undefined;
    const take = choose(hand, replacement);
    const old = pending[hand];
    if (!take || remaining > take.contact + 1e-6 || remaining + snapshot.t > snapshot.duration) {
      if (old) release(old, 0.07);
      pending[hand] = undefined;
      return;
    }
    const due = now + remaining;
    if (old && old.take === take && (waiting || old.waiting || Math.abs(old.due - due) < 0.002)) {
      old.waiting = waiting;
      old.due = due;
      return;
    }
    const fade = Math.min(0.055, remaining);
    if (old) release(old, fade);
    pending[hand] = begin(take, hand, replacement ?? white[hand], snapshot.t, due, fade);
    pending[hand].waiting = waiting;
  }

  function land(hand: Hand, hit: Damage & SceneEvent) {
    const source = normalize(hit.source);
    const replacement = source === "heroic_strike" || source === "cleave" ? source : undefined;
    const swing = pending[hand];
    const reverse = readyLoop && !replacement && swing?.id === "heroic_strike";
    const take = (reverse && byName.get("attack_mh_3")) || choose(hand, replacement);
    pending[hand] = undefined;
    if (!replacement) count[hand]++;
    if (!take) return;
    if (swing?.take === take) {
      swing.due = hit.contactTime;
      swing.waiting = false;
      swing.contactFrame = undefined;
      swing.fade = 0;
    } else {
      if (swing) release(swing, 0.055);
      begin(take, hand, replacement ?? white[hand], hit.t, hit.contactTime, 0);
    }
  }

  function perform(id: string, origin: number, stamp: number, immediate: boolean, queued: boolean) {
    const existing = active.find((layer) => !layer.preparing && layer.id === id && layer.origin === origin);
    if (existing) return existing;
    const take = byName.get(id) ?? byName.get(fallback(id)) ?? byName.get("battle_shout");
    if (!take) return;
    const ability = melee.has(id);
    const strike = immediate && take.instant && ability;
    if (strike) {
      for (const layer of active) if (layer.preparing && layer.id === id) layer.stop = now;
    }
    const lead = strike ? strikeContactDelay(id, queued) : Math.min(ability ? 0.12 : 0.16, Math.max(0, take.contact - 1 / 60));
    const layer = begin(take, ability ? "ability" : "gesture", id, origin, stamp + lead, strike ? lead * 0.65 : 0.055);
    layer.start = stamp - (strike ? 0.004 : 1 / 60);
    return layer;
  }

  function schedule(events: readonly SceneEvent[], live: boolean) {
    const times = new Map<SceneEvent, number>();
    const triggers = new Map<number, number>();
    for (const event of events) {
      if (event.kind === "damage") {
        const hand = swinging(event);
        if (hand) {
          land(hand, event);
          triggers.set(event.t, event.contactTime);
          continue;
        }
      }
      let id: string;
      if (event.kind === "cast") {
        id = normalize(event.command);
        if (quiet.has(id) || (approach.has(id) && gaits[id])) continue;
        if (id.startsWith("use_")) id = item(events, event) ?? byName.get(id)?.name ?? "item";
        if (id.endsWith("_potion") || id === "major_healthstone" || id === "whipper_root_tuber") id = "potion";
        if (id === "thorium_grenade") id = "dynamite";
      } else if (event.kind === "stance") {
        id = event.to + "_stance";
      } else if (event.kind === "damage" && event.outcome !== "tick") {
        const src = normalize(event.source);
        if (procs.has(src)) continue;
        id = sources.get(src) ?? src.replace(/^whirlwind_(mh|oh)$/, "whirlwind");
        if (id === "explosive" || id === "thorium_grenade") id = "dynamite";
        if (!melee.has(id) && id !== "dynamite") continue;
      } else continue;
      const layer = perform(id, event.t, event.contactTime, live && event.contactTime === event.elapsed,
        event.kind === "cast" && event.queued);
      if (!layer) continue;
      const second =
        event.kind === "damage" &&
        id === "whirlwind" &&
        (event.hand === "off" || event.source === "whirlwind_oh");
      const flight = id === "dynamite" && event.kind === "damage" ? 0.14 : 0;
      const due = layer.due + flight + (second ? layer.take.off - layer.take.contact : 0);
      times.set(event, due);
      if (layer.lane === "ability" || id === "dynamite") triggers.set(event.t, due);
    }
    return events.map((event) => {
      let contactTime = times.get(event) ?? event.contactTime;
      if (
        (event.kind === "aura" && event.on === "target" && event.change !== "fade") ||
        (event.kind === "damage" && procs.has(event.source))
      )
        contactTime = triggers.get(event.t) ?? event.contactTime;
      return { ...event, contactTime };
    });
  }

  function sample(frame?: SceneFrame) {
    pose?.restore();
    groundHips();
    if (frame) stride.update(frame);
    for (const [name, actions] of walking) {
      if (stride.poses.has(name)) continue;
      for (const { action } of actions) action.stop();
      walking.delete(name);
    }
    let lower = 0;
    let locomotion = 0;
    const travel = frame?.snapshot?.travel;
    const arrival = travel ? travel.start + travel.duration - (frame?.snapshot?.elapsed ?? now) : 0;
    for (const { name, weight } of stride.poses.values()) {
      if (!walking.has(name)) walking.set(name, acquire(byName.get(name)!));
      locomotion += weight;
      if (name === "prepull_idle" || name === "arrive") continue;
      lower += weight * (name === "charge" || name === "intercept" ? smooth(arrival, 0, 0.033) : 1);
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const layer = active[i];
      const { take, lane, due, fade, start, release, stop } = layer;
      if (lane !== "preview" && now + 1e-8 >= due && layer.contactFrame === undefined) {
        layer.contactFrame = Math.min(now, due + 1 / 30);
        if (braced && !readyLoop && layer.id === "whirlwind") {
          for (const hand of hands) {
            const swing = pending[hand];
            if (!swing || swing.waiting) continue;
            const gap = swing.due - now;
            if (gap > 0.055 && gap < 0.35)
              layer.sweepRate = Math.max(layer.sweepRate ?? 1, Math.min(1.55, 0.35 / gap));
          }
        }
      }
      let age = now - (layer.contactFrame ?? due);
      if (frame?.world && (lane === "main" || lane === "off") && pending[lane] === layer && !layer.waiting && age < 0) {
        if (readyLoop) age -= Math.min(1 / 120, frame.dt * 0.5) * (1 - smooth(-age, 0.045, 0.135));
        else age = -Math.hypot(age, (1 - smooth(-age, 0, 0.085)) / 45);
      }
      if (braced && lane === "ability" && layer.id !== "thunder_clap") {
        const arm = offSkills.has(layer.id) ? "off" : "main";
        const swing = active.find((other) =>
          (other.lane === arm || (layer.id === "whirlwind" && other.lane === "off")) &&
          !other.waiting && other.stop === Infinity && Math.abs(other.due - due) <= 0.055);
        layer.paired = !!swing;
        if (swing) {
          const strike = swing.contactFrame ?? T.MathUtils.clamp(now, swing.due, swing.due + 1 / 30);
          const gap = now - strike;
          age = age * gap <= 0 ? 0 : Math.abs(gap) < Math.abs(age) ? gap : age;
        }
      }
      const anticipation = layer.anticipate === undefined ? 0 :
        smooth(now - layer.anticipate, -coilSeconds(layer.id), 0);
      const turning = layer.id === "whirlwind" && readyLoop;
      const follow = readyLoop && lane === "ability" && layer.id === "bloodthirst" && age > 0 &&
        !active.some(other => other.lane === "main" && !other.waiting && other.due > due && other.due - due < 0.45);
      const t = layer.preparing
        ? take.contact * (0.22 + 0.24 * smooth(now - start, 0, 0.14) + 0.29 * anticipation)
        : follow ? take.contact + age - 0.135 * smooth(age, 0.096, 0.443)
        : turning && age > 0 ? take.contact + age * 1.17
        : take.contact + age * (layer.sweepRate ?? 1)
          + (layer.sweepRate ? 0.023 * smooth(age, 0, 0.136) : 0);
      const recovery = lane === "gesture" ? 0.14 : turning ? 0.46 : 0.29;
      const end =
        lane === "preview" || take.attach || !take.off
          ? take.duration
          : Math.min(take.duration, take.off + recovery);
      if (t >= end || now >= stop) {
        for (const { action } of layer.actions) action.stop();
        active.splice(i, 1);
        continue;
      }
      const attack = fade ? smooth(now - start, 0, fade) : 1;
      const carry = now <= release ? 1 : 1 - smooth(now, release, stop);
      const fadeOut = turning ? 0.148 : layer.id === "whirlwind" ? 0.085 : 0.18;
      layer.weight = attack * carry * (1 - smooth(t, Math.max(take.off, end - fadeOut), end));
      if (braced && (lane === "main" || lane === "off") && !layer.waiting) {
        const gather = layer.id === "heroic_strike" ? 0.415 : 0.275;
        layer.weight *= smooth(age, -gather, -0.123);
      }
      if (layer.anticipate !== undefined) {
        const drive = smooth(now - layer.anticipate, -coilSeconds(layer.id) - 0.04, -coilSeconds(layer.id) * 0.35);
        layer.weight *= layer.id === "slam" ? 0.84 + 0.16 * drive : 0.24 + 0.76 * drive;
      } else if (layer.preparing && layer.id !== "slam") layer.weight *= 0.7;
      if (travel && travel.kind !== "walk" && (lane === "main" || lane === "off") && gaits[travel.kind])
        layer.weight *= 1 - smooth(arrival, 0.085, 0.25);
      const sweep = readyLoop && !layer.waiting && !layer.paired && !(layer.id === "whirlwind" && age > 0) &&
        (lane === "main" || lane === "off" || lane === "ability" || lane === "coil");
      const offset = layer.anticipate === undefined ? t - take.contact : Math.min(0, now - layer.anticipate);
      const pressed = take.instant && ((lane === "ability" && fade > 0) || lane === "coil") && offset < 0;
      for (const { action, part } of layer.actions) {
        const clock = !sweep ? t : pressed
          ? pressedTime(take.contact, -offset, part, coilSeconds(layer.id))
          : take.contact + swingTime(offset, part);
        action.time = Math.max(0, clock);
      }
    }
    const strike = { main: 0, off: 0 };
    const swinging = { main: 0, off: 0 };
    let spin = 0;
    let lift = 0;
    for (const layer of active) {
      const lane = layer.lane;
      if (lane === "ability" && layer.id === "whirlwind") {
        const age = layer.actions[0].action.time - layer.take.contact;
        const turn = lower > 0 ? smooth(age, 0, 0.064) * (1 - smooth(age, 0.266, 0.391)) : 1;
        spin = Math.max(spin, layer.weight * turn);
        if (age > 0 && age < 0.29 && frame && !frame.snapshot?.airborne) {
          const rise = Math.sin(Math.PI * age / 0.29);
          lift = Math.max(lift, lower * 0.074 * rise * rise);
        }
      }
      if (layer.waiting || (lane !== "main" && lane !== "off")) continue;
      swinging[lane] = Math.max(swinging[lane], layer.weight);
      const force = layer.weight * (1 - smooth(Math.abs(now - (layer.contactFrame ?? layer.due)), 0, 0.09));
      strike[lane] = Math.max(strike[lane], force);
    }
    const blood = readyLoop && active.find(layer => layer.lane === "ability" && layer.id === "bloodthirst" && layer.due <= now);
    const counter = blood && active.find(layer => layer.lane === "off" && !layer.waiting && layer.due > blood.due &&
      layer.due - blood.due < 0.32 && layer.stop === Infinity);
    const cross = counter && blood ? smooth(now, blood.due, counter.due) : 0;
    let recoilStep = 0;
    let hide = false;
    let prop: string | undefined;
    const reaches: Partial<Record<"l" | "r", Reach>> = {};
    for (const part of parts) {
      const reserve = part === "root" ? lower * (1 - spin) : 0;
      let rest = 1 - reserve;
      const shared = part === "body" || part === "root";
      const guard = shared ? Math.max(strike.main, strike.off) : strike[part];
      for (const lane of priority) {
        for (let i = active.length - 1; i >= 0; i--) {
          const layer = active[i];
          if (layer.lane !== lane) continue;
          const channel = layer.actions.find((entry) => entry.part === part);
          if (!channel) continue;
          let alpha = layer.weight;
          if (lane === "ability" && layer.take.instant && layer.fade && now < layer.due && readyLoop && now <= layer.release) {
            const onset = layer.fade * (layer.id === "bloodthirst" ? 0.77 : 1) * (part === "root" ? 0.65 : shared ? 0.83 : 1);
            alpha = smooth(now - layer.start, shared ? 0 : 0.008, onset);
          }
          if (lane === "coil") alpha *= 1 - guard;
          if (lane === "gesture" && !layer.take.attach && braced) alpha *= 1 - lower * (shared ? 0.6 : 0.92);
          if (lane === "main" || lane === "off") {
            if (part === "body" && frame?.snapshot?.airborne) alpha *= 0.48;
            if (layer.waiting) alpha *= part === lane ? 0.85 : part === "body" ? 0.32 : 0;
            if (!shared && part !== lane) alpha *= braced ? 1 - swinging[part] : 0;
            if (shared && lane === "main") alpha *= influence(strike.main, strike.off);
          }
          const gap = layer.paired ? channel.action.time - layer.take.contact :
            now - (layer.contactFrame ?? layer.anticipate ?? layer.due);
          const approaching = !layer.waiting && (!layer.preparing || (lane === "coil" && gap < 0));
          const activeArm = lane === "off" || offSkills.has(layer.id) ? "off" : "main";
          if (lane === "ability") {
            if (braced && !shared && part !== activeArm && layer.id !== "whirlwind") alpha *= 1 - swinging[part];
            const peak = shared || part === activeArm || layer.id === "whirlwind" ?
              1 - smooth(Math.abs(gap), 0, 0.09) : 0;
            const turn = shared && layer.id === "whirlwind" ? smooth(gap, 0.02, 0.1) : 0;
            if (counter && layer === blood && shared)
              alpha *= 1 - cross;
            else if (!layer.paired)
              alpha *= braced && shared ? 1 - guard * (1 - peak * 0.5) * (1 - turn) : influence(peak, guard);
          }
          if (layer === counter && shared && gap < 0) channel.action.time = layer.take.contact;
          channel.action.setEffectiveWeight(rest * alpha);
          if (readyLoop && part === "root" && approaching &&
              (lane === "main" || lane === "off" || lane === "ability" || lane === "coil") &&
              layer.id !== "whirlwind" && layer.id !== "thunder_clap") {
            const load = smooth(gap, -0.122, 0);
            const returnStep = smooth(gap, 0.097, 0.285);
            const height = 0.17 * Math.sin(Math.PI * load) + 0.19 * Math.sin(Math.PI * returnStep);
            recoilStep += height * Math.sqrt(Math.max(0, rest * alpha));
          }
          if (pose && !shared && approaching && lane !== "preview" && lane !== "gesture" && layer.id !== "thunder_clap" &&
            (part === activeArm || layer.id === "whirlwind")) {
            const side = part === "main" ? "r" : "l";
            const aim = lane === "ability" && gap < 0 ? smooth(-gap, 0.049, 0.155) : smooth(Math.abs(gap), 0, 0.125);
            const weight = rest * alpha * (1 - aim);
            if (weight > (reaches[side]?.weight ?? 0)) {
              const windup = readyLoop && lane === "ability" && layer.take.instant && layer.fade && gap < 0 &&
                layer.id !== "whirlwind" ? 1 + gap / coilSeconds(layer.id) : undefined;
              reaches[side] = { name: layer.take.name, weight, time: channel.action.time, until: -gap, pressed: lane === "ability", windup };
            }
          }
          const window = layer.take.hideWeapon;
          if (window && part === "main" && rest * alpha > 0.5) {
            const time = channel.action.time;
            hide = time >= window[0] && time < window[1];
            const span = layer.take.attach;
            if (span && time >= span[0] && time < span[1]) prop = layer.take.name;
          }
          rest *= 1 - alpha;
        }
      }
      let carry = 0;
      for (const [name, actions] of walking) {
        const pose = stride.poses.get(name)!;
        const drive = name === "run" || name === "backpedal" ? stride.strideWeight : 0;
        const ready = readyLoop && frame?.snapshot?.started && gaits[name].loop && name !== "prepull_idle" && part !== "root"
          ? shared ? 0.24 - 0.15 * drive : 0.54 - 0.22 * drive : 0;
        carry += ready * pose.weight;
        for (const channel of actions) {
          if (channel.part !== part) continue;
          channel.action.time = pose.time;
          channel.action.setEffectiveWeight(pose.weight * (rest * (1 - ready) + (locomotion ? reserve / locomotion : 0)));
        }
      }
      for (const { part: region, action } of base) {
        if (region !== part) continue;
        action.time = readyLoop && action.getClip().name === "idle_combat"
          ? readyLoop[0] + (now - epoch) % (readyLoop[1] - readyLoop[0])
          : (now - epoch) % action.getClip().duration;
        action.setEffectiveWeight(rest * Math.max(0, 1 - locomotion + carry));
      }
    }
    showWeapon(hide, prop);
    mixer.update(0);
    if (pose && hips && lift > 0) {
      unlifted = hips.position.y;
      hips.position.y += lift;
    }
    if (frame && (travel || stride.plant || stride.compression || stride.pitch || stride.bound || stride.bank ||
      stride.strafe || stride.swing || (lower > 0 && (frame.snapshot?.distance ?? Infinity) < 4.8) ||
      active.some((layer) => layer.lane !== "preview"))) {
      const swing = pending.main;
      const lead = swing?.id === "heroic_strike" && !swing.waiting ? swing.due - now : 0;
      const gather = smooth(lead, 0.14, 0.2) * (1 - smooth(lead, 0.257, 0.335));
      pose?.place(frame, lower, spin, reaches, stride, gather, recoilStep, cross);
    }
    if (frame) pose?.settle(frame, lower, spin, reaches, stride.brake, cross);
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
    footfalls: stride.footfalls,
    pressed(press) {
      if (press.outcome === "queued") queued = normalize(press.command);
    },
    reset() {
      now = 0;
      session = false;
      this.contacts = [];
      reset();
    },
    pose(name, seconds) {
      if (!Number.isFinite(seconds)) throw new Error("Expected finite clip time");
      const take = select(name);
      held = true;
      const window = take.hideWeapon;
      const span = take.attach;
      if (window) showWeapon(seconds >= window[0] && seconds < window[1],
        span && seconds >= span[0] && seconds < span[1] ? name : undefined);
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
    update(frame) {
      const { time, snapshot, events } = frame;
      const rewind = time < now;
      now = time;
      if (rewind || (session && !snapshot && !time)) reset();
      session = !!snapshot;
      this.contacts = events;
      if (held) return;
      if (events.length) this.contacts = schedule(events, snapshot?.elapsed !== undefined);
      if (snapshot && !snapshot.finished) {
        prepare(snapshot);
        for (const hand of hands) forecast(snapshot, hand, frame.world);
      }
      sample(frame);
    },
  };
}
