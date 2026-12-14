import * as T from "three";
import type { Anchor, Point, SceneEvent, SceneFrame, TargetModule, TargetSetup } from "../../../contracts/scene";
import { clipPlayer } from "./mixer";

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

function wearAndDust(root: T.Group) {
  const wear = { value: 0 };
  const embers = new Map<T.MeshStandardMaterial, number>();
  root.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh)) return;
    for (const material of [mesh.material].flat()) {
      if (!(material instanceof T.MeshStandardMaterial)) continue;
      if (material.name === "Kiln") embers.set(material, material.emissiveIntensity);
      const prepare = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        prepare(shader, renderer);
        shader.uniforms.wear = wear;
        shader.vertexShader = "varying vec3 original;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\noriginal = position;");
        shader.fragmentShader = `
          uniform float wear;
          varying vec3 original;
          float fissure(vec2 p, vec2 a, vec2 b) {
            vec2 line = b-a;
            return length(p-a-line*clamp(dot(p-a,line)/dot(line,line),0.,1.));
          }
        ` + shader.fragmentShader.replace("#include <color_fragment>", `
          #include <color_fragment>
          if (wear > 0.0) {
            vec2 p = original.xy;
            if (original.z > .20 && abs(p.x) < .52 && p.y > 2.43) {
              p.x += .004*sin(160.*p.y);
              float r = min(fissure(p,vec2(.36,3.04),vec2(.12,2.90)),
                            fissure(p,vec2(.12,2.90),vec2(.19,2.83)));
              r = min(r, fissure(p,vec2(.19,2.83),vec2(-.04,2.72)));
              r = min(r, fissure(p,vec2(.01,2.74),vec2(-.24,2.82)));
              r = min(r, fissure(p,vec2(.12,2.79),vec2(.25,2.57)));
              r = min(r, fissure(p,vec2(.25,2.57),vec2(.20,2.45)));
              float split = wear*(.01+.035*clamp((p.y-2.45)*1.8,0.,1.));
              diffuseColor.rgb *= mix(vec3(1.),vec3(.58,.29,.21),wear*.76);
              if (r < split) diffuseColor.rgb = r < .66*split ? vec3(.009,.003,.001) : vec3(.88,.42,.13);
            }
            vec2 q = p-vec2(0.,1.85);
            if (original.z > .54 && length(q) < .445) {
              float cut = abs(q.y-.85*q.x+.094 + .012*sin(56.*q.x)+.009*cos(142.*q.x));
              float gap = .058*wear*smoothstep(-.29,.08,q.x)*smoothstep(-.34,-.12,-q.x);
              if (cut < gap*1.6) diffuseColor.rgb = cut < gap ? vec3(.022,.006,.002) : vec3(.64,.33,.11);
            }
            float u = abs(p.x);
            if (u > .67 && u < 1.18 && p.y < 1.77 && original.z > .10) {
              float edge = abs(u-.83-.058*(1.36-p.y)) + .013*sin(83.*p.y) + .006*sin(157.*p.y);
              float width = (1.05+wear*(p.x>0.?.62:.32)-p.y)*.22;
              if (edge < width && p.y < .92+wear*.86) discard;
              diffuseColor.rgb *= 1.-wear*(edge < width+.018 ? .82:.32);
            }
          }
        `);
      };
    }
  });
  const positions = [];
  const seeds = [];
  for (const [x, z] of [[-1.68, -1.87], [2.51, .08], [.97, -1.87]]) {
    for (let i = 0; i < 30; i++) {
      positions.push(x, .06, z);
      seeds.push(Math.sin(i * 2.4 + x), Math.cos(i * 2.4 + x), (i * 17 % 31) / 31, i / 30);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("seed", new T.Float32BufferAttribute(seeds, 4));
  const age = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { age },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float age;
      attribute vec4 seed;
      varying float opacity;
      varying float shade;
      void main() {
        float t = clamp((age-seed.w*.085)/(.56+.34*seed.z),0.,1.);
        vec3 p = position;
        p.xz += seed.xy*(.1+seed.z*1.17)*(1.-pow(1.-t,4.));
        p.y += (.15+.51*seed.w)*sin(t*2.48);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize = clamp((290.+t*630.)*(.48+seed.w)/gl_Position.w,1.,270.);
        opacity = smoothstep(0.,.085,t)*(1.-smoothstep(.12,.96,t));
        shade = seed.z;
      }
    `,
    fragmentShader: `
      varying float opacity;
      varying float shade;
      void main() {
        float r = length(gl_PointCoord-.5);
        gl_FragColor = vec4(mix(vec3(.26,.132,.067),vec3(.95,.67,.34),shade),
                            .52*opacity*(1.-smoothstep(.04,.5,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dust = new T.Points(geometry, material);
  dust.visible = false;
  root.add(dust);
  return (damage: number, fallTime: number) => {
    wear.value = damage;
    const heat = 1 - T.MathUtils.smoothstep(fallTime, .36, .57);
    for (const [material, glow] of embers) material.emissiveIntensity = glow * heat * (1 - .67 * damage);
    age.value = fallTime - 16 / 30;
    dust.visible = age.value >= 0 && age.value < 1;
  };
}

interface Layer {
  action: T.AnimationAction;
  start: number;
  strength: number;
  release: number;
}

function reactions(root: T.Group, clips: T.AnimationClip[], animation: TargetSetup["animation"]) {
  const mixer = new T.AnimationMixer(root);
  const byName = new Map(clips.map(clip => [clip.name, clip]));
  const idle = byName.get("idle")!;
  const rest = mixer.clipAction(idle).play();
  const slots = new Map<string, T.AnimationAction[]>();
  const active: Layer[] = [];
  let scheduled: SceneEvent[] = [];
  let held = false;
  const surface = wearAndDust(root);
  let fallen: number | undefined;
  let beaten: number | undefined;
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

  function clear() {
    mixer.stopAllAction();
    active.length = scheduled.length = 0;
    held = false;
    fallen = beaten = undefined;
    damage = 0;
    surface(0,0);
    rest.reset().setEffectiveWeight(1).setLoop(T.LoopRepeat, Infinity).play();
  }

  function add(name: string, start: number, strength: number) {
    const clip = byName.get(name);
    if (!clip) return;
    const pool = slots.get(name) ?? [];
    let action = pool.find(entry => !entry.isScheduled());
    if (!action) {
      action = mixer.clipAction(T.AnimationUtils.makeClipAdditive(clip.clone(), 0, idle, 30));
      pool.push(action);
      slots.set(name, pool);
    }
    action.reset().setLoop(T.LoopOnce, 1).play();
    action.paused = true;
    active.push({ action, start, strength, release: Infinity });
  }

  function sample(time: number, dt: number) {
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
    surface(Math.max(damage, 1-carryPose), ageFall);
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
    mixer.update(fallen !== undefined ? 0 : dt * (1 - .52 * damage));
  }

  function strike(time: number) {
    const due = scheduled.filter(event => event.contactTime <= time);
    if (!due.length) return;
    scheduled = scheduled.filter(event => event.contactTime > time);
    const weights = new Map<string, number>();
    for (const event of due) {
      const name = reaction(event);
      if (!name) continue;
      const outcome = event.kind === "damage" && event.outcome;
      const force = outcome === "crit" && name !== "hit_crit" ? 1.18 : 1;
      const other = weights.get(name) ?? 0;
      weights.set(name, Math.max(force, other) + 0.14 * Math.min(force, other));
    }
    if (!weights.size) return;
    for (const layer of active) layer.release = Math.min(layer.release, time);
    const sum = [...weights.values()].reduce((a, b) => a + b);
    for (const [name, weight] of weights) add(name, time, weight * Math.min(1, 1.36 / sum));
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
      surface(name === "beaten" ? T.MathUtils.smoothstep(seconds, 0, clip.duration) : name === "defeated" ? 1 : 0,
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
    pose(name: string, seconds: number) {
      if (!Number.isFinite(seconds)) throw new Error("Expected finite clip time");
      select(name, seconds);
    },
    play(name: string) {
      select(name);
    },
    update({ time, dt, events, snapshot, endingStart }: SceneFrame) {
      if (time < last) clear();
      last = time;
      const phase = (id: string) => events.some(event => event.kind === "phase" && event.phase === id);
      if (phase("start")) {
        clear();
        add("reset", time, 1);
      }
      const end = endingStart ?? (phase("end") || snapshot?.finished ? time : undefined);
      if (held) {
        if (end === undefined && !events.some(event => reaction(event))) return;
        clear();
      }
      if (fallen === undefined) {
        if (phase("execute") || snapshot?.inExecute || (snapshot?.targetHealthPct ?? 1) <= .2) beaten ??= time;
        if (beaten !== undefined) {
          const depth = 1 - T.MathUtils.clamp((snapshot?.targetHealthPct ?? .2) * 5, 0, 1);
          damage = Math.max(damage, T.MathUtils.smoothstep(time - beaten, 0, .42) * (.6 + .4 * depth));
        }
        if (end !== undefined && time >= end) {
          fallen = end;
          scheduled.length = 0;
          for (const layer of active) layer.release = Math.min(time, layer.release);
        } else {
          for (const event of animation.contacts) if (reaction(event)) scheduled.push(event);
          if (scheduled.length) strike(time);
        }
      }
      sample(time, dt);
    },
  };
}

export async function target({ scene, assets, animation, warrior }: TargetSetup): Promise<TargetModule> {
  const current = await assets.model("target");
  const model = current ?? await assets.model("dummy_boss");
  const root = model?.scene ?? assets.standins().dummy;
  root.position.set(0, 0, current ? 0 : -1.16);
  warrior.root.position.z = root.position.z + 2.32;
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
    return { ...actor, ...reactions(root, clips, animation) };

  const player = clipPlayer(root, clips, "idle");
  return {
    ...actor, pose: player.pose, play: player.play,
    update({ dt }) {
      for (const event of animation.contacts) {
        if (event.kind === "damage" && event.amount > 0)
          player.trigger(event.outcome === "crit" ? "hit_heavy" : "hit_light");
      }
      player.advance(dt);
    },
  };
}
