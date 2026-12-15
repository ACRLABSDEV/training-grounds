import * as T from "three";
import type { Anchor, Point, SceneEvent, SceneFrame, TargetModule, TargetSetup } from "../../../contracts/scene";
import { clipPlayer } from "./mixer";
import { rocker } from "./targetRig";
import { wearAndDust } from "./targetWear";
import { METRES_PER_YARD } from "./travel";

function reaction(event: SceneEvent) {
  if (event.kind === "aura" && event.on === "target" && event.id === "sunder_armor" && event.change !== "fade")
    return "hit_heavy";
  if (event.kind !== "damage") return;
  if (event.outcome === "dodge") return "dodge";
  if (event.amount <= 0) return;
  if (event.outcome === "glance" || event.outcome === "block") return "glance";
  if (event.outcome !== "hit" && event.outcome !== "crit") return;
  if (event.source === "execute") return "execute";
  if (/^whirlwind(?:_mh|_oh)?$/.test(event.source)) return "hit_spin";
  if (event.outcome === "crit") return "hit_crit";
  if (event.source === "oh_white" || event.hand === "off") return "hit_light_l";
  if (/^(mh_white|swing|auto_attack|white|windfury|extra_attack)$/.test(event.source)) return "hit_light_r";
  return "hit_heavy";
}

interface Layer {
  action: T.AnimationAction;
  start: number;
  strength: number;
  release: number;
}

interface Impact {
  contactTime: number;
  name: string;
  force: number;
  remote: boolean;
}

function impulseClip(clip: T.AnimationClip, idle: T.AnimationClip) {
  const result = T.AnimationUtils.makeClipAdditive(clip.clone(), 0, idle, 30);
  if (clip.name === "reset" || clip.name === "dodge") return result;
  for (const track of result.tracks) {
    if (!/^(rock|yoke|mask)\.quaternion$/.test(track.name) || track.times.length < 3) continue;
    const rest = new T.Quaternion();
    const driven = new T.Quaternion().fromArray(track.values, 4);
    const times = new Float32Array(track.times.length + 1);
    const values = new Float32Array(track.values.length + 4);
    times.set(track.times, 1);
    times[1] = track.times[1] * .5;
    values.set(track.values, 4);
    rest.toArray(values);
    rest.clone().slerp(driven, .045).toArray(values, 4);
    rest.slerp(driven, .56).toArray(values, 8);
    track.times = times;
    track.values = values;
  }
  return result;
}

function reactions(root: T.Group, clips: T.AnimationClip[], animation: TargetSetup["animation"], controlled: boolean) {
  const mixer = new T.AnimationMixer(root);
  const byName = new Map(clips.map(clip => [clip.name, clip]));
  const idle = byName.get("idle")!;
  const rest = mixer.clipAction(idle).play();
  const slots = new Map<string, T.AnimationAction[]>();
  const active: Layer[] = [];
  const scheduled: Impact[] = [];
  let held = false;
  const mount = rocker(root, controlled);
  const surface = wearAndDust(root, mount.offset);
  let fallen: number | undefined;
  let beaten: number | undefined;
  const broken = [Infinity, Infinity];
  const fractures = [.38, .66];
  let threshold = .2;
  let wear = -1;
  let damage = 0;

  function sustained(name: string) {
    const clip = byName.get(name);
    if (!clip) return;
    const action = mixer.clipAction(T.AnimationUtils.makeClipAdditive(clip.clone(), 0, idle, 30));
    action.setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.paused = true;
    return action;
  }
  const slump = sustained("beaten");
  const collapse = sustained("defeated");
  let last = 0;
  let idleStart = 0;

  function clear() {
    mixer.stopAllAction();
    active.length = scheduled.length = 0;
    held = false;
    fallen = beaten = undefined;
    threshold = .2;
    broken.fill(Infinity);
    wear = -1;
    damage = 0;
    idleStart = last;
    mount.clear();
    surface(wear, 0);
    rest.reset().setEffectiveWeight(1).setLoop(T.LoopRepeat, Infinity).play();
  }

  function add(name: string, start: number, strength: number) {
    const clip = byName.get(name);
    if (!clip) return;
    const pool = slots.get(name) ?? [];
    let action = pool.find(entry => !entry.isScheduled());
    if (!action) {
      action = mixer.clipAction(impulseClip(clip, idle));
      pool.push(action);
      slots.set(name, pool);
    }
    action.reset().setLoop(T.LoopOnce, 1).play();
    action.paused = true;
    active.push({ action, start, strength, release: Infinity });
  }

  function sway(t: number) {
    t -= idleStart;
    return t - .28 * Math.cos(.618 * t) - .155 * Math.cos(1.117 * t);
  }

  function sample(time: number, dt: number, world?: SceneFrame["world"]) {
    const ageFall = fallen === undefined ? 0 : Math.max(0, time - fallen);
    const carryPose = 1 - T.MathUtils.smoothstep(ageFall, 0, .22);
    rest.setEffectiveWeight(carryPose);
    if (slump && damage > 0) {
      slump.play().setEffectiveWeight(damage * carryPose);
      slump.paused = true;
      slump.time = slump.getClip().duration;
    }
    if (collapse && fallen !== undefined) {
      collapse.play();
      collapse.paused = true;
      collapse.time = Math.min(ageFall, collapse.getClip().duration);
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const { action, start, release, strength } = active[i];
      const age = time - start;
      const carry = 1 - T.MathUtils.smoothstep(time - release, 0, 0.105);
      if (age >= action.getClip().duration || carry <= 0) {
        action.stop();
        active.splice(i, 1);
      } else {
        action.time = Math.max(0, age);
        action.setEffectiveWeight(carry * strength);
      }
    }
    let remaining = 1.4;
    for (const { action } of active) {
      action.setEffectiveWeight(Math.min(remaining, action.weight));
      remaining -= action.weight;
    }
    mixer.update(fallen !== undefined ? 0 : (sway(time) - sway(time - dt)) * (1 - .52 * damage));
    const yaw = mount.sample(world, dt, fallen === undefined ? -1 : ageFall, broken.map(t => time - t));
    surface(ageFall > 0 ? Math.max(wear, 1 - carryPose) : wear, ageFall, yaw, time);
  }

  function strike(time: number) {
    for (const event of animation.contacts) {
      const name = reaction(event);
      if (!name) continue;
      const remote = event.kind === "aura" && !animation.contacts.some(cast =>
        cast.kind === "cast" && cast.t === event.t && cast.command === event.id);
      if (remote && event.t === 0) continue;
      const crit = event.kind === "damage" && event.outcome === "crit";
      scheduled.push({ contactTime: event.contactTime, name, force: crit && name !== "hit_crit" ? 1.18 : 1, remote });
    }
    if (!scheduled.length) return;
    scheduled.sort((a, b) => a.contactTime - b.contactTime);
    while (scheduled.length && scheduled[0].contactTime <= time + 1e-8) {
      const contact = scheduled[0].contactTime;
      let end = 1;
      while (end < scheduled.length && scheduled[end].contactTime <= contact + 1e-8) end++;
      const group = scheduled.splice(0, end);
      if (time - contact < .6) impulse(contact, group);
    }
  }

  function impulse(time: number, due: Impact[]) {
    const weights = new Map<string, number>();
    for (const { name, force, remote } of due) {
      if (remote) continue;
      const other = weights.get(name) ?? 0;
      weights.set(name, Math.max(force, other) + 0.14 * Math.min(force, other));
    }
    if (!weights.size) return add("glance", time, .4);
    for (const layer of active) layer.release = Math.min(layer.release, time);
    const sum = [...weights.values()].reduce((a, b) => a + b);
    for (const [name, weight] of weights) add(name, time, weight * Math.min(1, 1.36 / sum));
  }

  function recover({ time, snapshot }: SceneFrame) {
    if (!active.length) return;
    let next = scheduled.find(hit => !hit.remote)?.contactTime ?? Infinity;
    if (snapshot?.started && snapshot.swing && snapshot.autoAttacking !== false &&
        snapshot.inMelee !== false && snapshot.facingTarget !== false && !snapshot.travel) {
      for (const hand of [snapshot.swing.main, snapshot.swing.off]) {
        if (hand && hand.remaining > 0 && hand.remaining <= .25) next = Math.min(next, time + hand.remaining);
      }
    }
    if (!Number.isFinite(next)) return;
    for (const layer of active) layer.release = Math.min(layer.release, next - .09);
  }

  function injury(frame: SceneFrame) {
    const { events, snapshot, time } = frame;
    const crossed = events.find(event => event.kind === "phase" && event.phase === "execute");
    const actor = snapshot?.actors?.find(actor => actor.id === "target");
    const health = actor && actor.maxHealth > 0 ? actor.health / actor.maxHealth : snapshot?.targetHealthPct;
    const duration = snapshot?.duration ?? 0;
    if (beaten === undefined) {
      if (!crossed && !(snapshot?.inExecute ?? (health !== undefined && health <= .2))) return;
      beaten = crossed?.contactTime ?? time;
      if (crossed && duration > 0) threshold = Math.max(.00001, 1 - crossed.t / duration);
      else if (health !== undefined) threshold = Math.max(threshold, health);
    }
    const progress = health === undefined
      ? T.MathUtils.smoothstep(time - beaten, 0, .5)
      : 1 - T.MathUtils.clamp(health / threshold, 0, 1);
    wear = Math.max(wear, progress);
    for (let i = 0; i < fractures.length; i++) {
      if (wear >= fractures[i] && broken[i] === Infinity)
        broken[i] = time - (wear - fractures[i]) * duration * threshold;
    }
    damage = Math.max(damage, T.MathUtils.smoothstep(time - beaten, 0, .33) * (.42 + .58 * wear));
  }

  function select(name: string, seconds?: number) {
    const clip = byName.get(name);
    if (!clip) throw new Error(`Unknown target clip "${name}"`);
    clear();
    if (seconds !== undefined) {
      held = true;
      rest.stop();
      const action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1).play();
      action.paused = action.clampWhenFinished = true;
      surface(name === "beaten" ? T.MathUtils.smoothstep(seconds, 0, clip.duration) : name === "defeated" ? 1 : -1,
        name === "defeated" ? seconds : 0);
      action.time = T.MathUtils.clamp(seconds, 0, clip.duration);
      mixer.update(0);
    } else {
      if (name === "defeated") fallen = last;
      else if (name === "beaten") beaten = last;
      else if (clip !== idle) add(name, last, 1);
      sample(last, 0);
    }
  }

  return {
    reset() {
      last = 0;
      clear();
      mixer.update(0);
    },
    pose(name: string, seconds: number) {
      if (!Number.isFinite(seconds)) throw new Error("Expected finite clip time");
      select(name, seconds);
    },
    play(name: string) {
      select(name);
    },
    update(frame: SceneFrame) {
      const { time, dt, events, snapshot, endingStart } = frame;
      const rewind = time < last;
      last = time;
      if (rewind) clear();
      const phase = (id: string) => events.find(event => event.kind === "phase" && event.phase === id);
      const start = phase("start");
      if (start) {
        clear();
        if (!snapshot) add("reset", start.contactTime, 1);
      }
      const end = endingStart ?? (phase("end") || snapshot?.finished ? time : undefined);
      if (held) {
        if (end === undefined && !events.some(event => reaction(event))) return;
        clear();
      }
      if (fallen === undefined) {
        injury(frame);
        if (end !== undefined && time >= end) {
          fallen = end;
          scheduled.length = 0;
          for (const layer of active) layer.release = Math.min(end, layer.release);
        } else {
          strike(time);
          recover(frame);
        }
      }
      sample(time, dt, controlled || snapshot ? frame.world : undefined);
    },
  };
}

export async function target({ scene, assets, animation, warrior, controlled = false }: TargetSetup): Promise<TargetModule> {
  const current = await assets.model("target");
  const model = current ?? await assets.model("dummy_boss");
  const root = model?.scene ?? assets.standins().dummy;
  root.position.set(0, 0, current ? 0 : -1.16);
  if (!warrior.root.position.lengthSq()) warrior.root.position.z = root.position.z + (controlled ? 4.5 * METRES_PER_YARD : 2.32);
  scene.add(root);

  function anchor(name: Anchor, position: Point) {
    const existing = root.getObjectByName(name);
    if (existing) return existing;
    const node = new T.Object3D();
    node.name = name;
    node.position.fromArray(position);
    root.add(node);
    return node;
  }

  const anchors = {
    numbers: anchor("numbers", [0, 2.6, 0]),
    nameplate: anchor("nameplate", [0, 3.25, 0]),
    impact_l: anchor("impact_l", [-0.5, 1.9, 0.5]),
    impact_r: anchor("impact_r", [0.5, 1.9, 0.5]),
    impact_c: anchor("impact_c", [0, 1.9, 0.6]),
    debuff: anchor("debuff", [0, 2.4, 0.5]),
  };
  const clips = model?.animations ?? [];
  const actor = { root, anchors, clips, standIn: !model };
  if (current && clips.some(clip => clip.name === "idle"))
    return { ...actor, ...reactions(root, clips, animation, controlled) };

  const player = clipPlayer(root, clips, "idle");
  return {
    ...actor, pose: player.pose, play: player.play,
    reset() {
      if (clips.some(clip => clip.name === "idle")) player.play("idle");
    },
    update({ dt }) {
      for (const event of animation.contacts) {
        if (event.kind === "damage" && event.amount > 0)
          player.trigger(event.outcome === "crit" ? "hit_heavy" : "hit_light");
      }
      player.advance(dt);
    },
  };
}
