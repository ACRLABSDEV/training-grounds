import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Snapshot } from "../../../contracts/engine";
import type { SceneEvent, SceneFrame, TargetModule, TargetSetup } from "../../../contracts/scene";
import { target } from "./target";
import { sceneWorld } from "./travel";

const file = process.env.TARGET_GLB ?? "../art/out/target.glb";

describe.skipIf(!existsSync(file))("the skinned practice dummy", () => {
  let boss: TargetModule;
  const animation = { contacts: [] as SceneEvent[] };
  const hero = new T.Group();
  hero.position.set(4, 0, 2);
  let clock = 0;

  beforeAll(async () => {
    const loader = new GLTFLoader().register(() => ({
      name: "SkipTextures",
      loadTexture: async () => null as unknown as T.Texture,
    }));
    const gltf = await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer, "");
    boss = await target({
      assets: { model: async () => gltf },
      animation,
      scene: new T.Scene(),
      warrior: { root: hero },
    } as unknown as TargetSetup);
  });

  function point(name: string) {
    return boss.root.getObjectByName(name)!.getWorldPosition(new T.Vector3());
  }

  function at(time: number, angle: number, health = .8, hits: SceneEvent[] = [], extra: Partial<SceneFrame> = {}) {
    const world = sceneWorld(null);
    const offset = new T.Vector3(2.7, 0, -1.5);
    world.target.position = offset;
    world.player.position = new T.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(2.32).add(offset);
    boss.root.position.copy(world.target.position);
    animation.contacts = hits;
    const snapshot = { duration: 60, targetHealthPct: health, inExecute: health <= .2 } as Snapshot;
    boss.update({ dt: Math.max(0, time - clock), time, events: hits, snapshot, world, frozen: true, hudVisible: false, ...extra });
    boss.root.updateMatrixWorld(true);
    clock = time;
    return point("impact_c").sub(offset);
  }

  function restart() {
    boss.play("idle");
    at(0, 0);
  }

  const crit = (contactTime: number): SceneEvent => ({
    kind: "damage", source: "mh_white", label: "Swing", hand: "main", t: contactTime, contactTime,
    amount: 812, outcome: "crit",
  });

  it("keeps the front on the engine heading as the pad and recoil turn through a full orbit", () => {
    for (let i = 0; i < 16; i++) {
      restart();
      const angle = i * Math.PI / 8;
      const outward = new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const pad = at(0, angle);
      const front = new T.Vector3(0, -1, 0).transformDirection(boss.root.getObjectByName("mask")!.matrixWorld);
      expect(front.z).toBeLessThan(-.95);
      expect(pad.dot(outward)).toBeCloseTo(.664, 2);
      expect(point("impact_r").sub(point("impact_l")).dot(new T.Vector3(outward.z, 0, -outward.x))).toBeGreaterThan(.6);
      const peak = at(.08, angle, .8, [crit(0)]);
      expect(pad.sub(peak).dot(outward)).toBeGreaterThan(.35);
      expect(point("nameplate").distanceTo(new T.Vector3(2.7, 4.55, -1.5))).toBeLessThan(.0001);
      expect(point("plinth").distanceTo(boss.root.position)).toBeLessThan(.0001);
    }
    expect(hero.position.toArray()).toEqual([4, 0, 2]);
  });

  it("preserves the first visible frame of a delayed crit and its age under uneven stepping", () => {
    restart();
    const start = at(0, 0, .8, [crit(.12)]);
    expect(start.distanceTo(at(.1, 0))).toBeLessThan(.024);
    const before = at(.11999, 0);
    expect(at(.12, 0).distanceTo(before)).toBeGreaterThan(.04);
    const exact = at(.19, 0);
    expect(at(.19, 0).distanceTo(exact)).toBeLessThan(.00001);
    restart();
    expect(at(.19, 0, .8, [crit(.12)]).distanceTo(exact)).toBeLessThan(.00001);
    restart();
    const late = at(2.1, 0, .8, [crit(.12)]);
    restart();
    expect(at(2.1, 0).distanceTo(late)).toBeLessThan(.00001);
  });

  it("returns the plate to striking distance for a forecast swing or a scheduled second hit", () => {
    restart();
    const start = at(0, 0);
    at(0, 0, .8, [crit(0)]);
    expect(at(.10, 0).distanceTo(start)).toBeGreaterThan(.3);
    restart();
    at(0, 0, .8, [crit(0), crit(.10)]);
    expect(at(.05, 0).distanceTo(start)).toBeGreaterThan(.12);
    const second = at(.10, 0);
    expect(second.distanceTo(start)).toBeLessThan(.14);
    expect(at(.17, 0).distanceTo(start)).toBeGreaterThan(.3);
    restart();
    at(0, 0, .8, [crit(0)]);
    const swing = { main: { remaining: .075, total: 1.5 }, off: null };
    at(.025, 0, .8, [], { snapshot: { started: true, swing, inExecute: false } as Snapshot });
    expect(at(.10, 0, .8, [crit(.10)]).distanceTo(second)).toBeLessThan(.001);
    restart();
    at(0, 0, .8, [crit(0), crit(.12)]);
    expect(at(.12, 0).distanceTo(start)).toBeLessThan(.14);
  });

  it("separates the preset, raid refresh and player strike for Sunder Armor", () => {
    const preset = { kind: "aura", on: "target", change: "gain", id: "sunder_armor", name: "Sunder Armor",
      t: 0, contactTime: 0 } as const;
    const raid = { ...preset, change: "refresh", t: 3 } as const;
    const cast = { kind: "cast", command: "sunder_armor", t: 3, contactTime: 0, queued: false } as const;
    function after(events: SceneEvent[]) {
      restart();
      at(0, 0, .8, events);
      return at(4/60, 0);
    }
    const rest = after([]);
    expect(after([preset]).distanceTo(rest)).toBeLessThan(.00001);
    const shiver = after([raid]).distanceTo(rest);
    expect(shiver).toBeGreaterThan(.0001);
    expect(shiver).toBeLessThan(.06);
    expect(after([raid, cast]).distanceTo(rest)).toBeGreaterThan(.3);
  });

  it("keeps the pad available at the same depth throughout a live approach", () => {
    restart();
    const start = at(0, 0, 1, [{ kind: "phase", phase: "start", contactTime: 0, t: 0 }]);
    for (const time of [.166, .5, .976]) {
      const pad = at(time, 0, 1);
      expect(Math.abs(pad.z - start.z)).toBeLessThan(.1);
      expect(Math.abs(pad.y - start.y)).toBeLessThan(.08);
    }
  });

  it("turns the bearing through a centre crossing without moving the actor or flipping its mask", () => {
    restart();
    const world = sceneWorld(null);
    world.target.position = new T.Vector3(2.7, 0, -1.5);
    const speed = 7 * 2.32 / 4.5;
    world.player.velocity.z = -speed;
    let previous: T.Vector3 | undefined;
    for (let f = -24; f <= 24; f++) {
      world.player.position = new T.Vector3(2.7, 0, -1.5 - f * speed/60);
      const pivot = at((f+24)/60, 0, .8, [], { world });
      expect(point("plinth").distanceTo(new T.Vector3(2.7, 0, -1.5))).toBeLessThan(.00001);
      const mask = new T.Vector3(0, -1, 0).transformDirection(boss.root.getObjectByName("mask")!.matrixWorld);
      expect(mask.z).toBeLessThan(-.94);
      if (previous) expect(pivot.distanceTo(previous)).toBeLessThan(.19);
      if (f === 0) expect(pivot.z).toBeGreaterThan(.5);
      if (f >= 17) expect(pivot.z).toBeLessThan(-.5);
      previous = pivot;
    }
  });

  function surface() {
    const mesh = boss.root.getObjectsByProperty("isSkinnedMesh", true)[0] as T.SkinnedMesh;
    const material = mesh.material as T.MeshStandardMaterial;
    const uniforms: Record<string, T.IUniform> = {};
    material.onBeforeCompile({ uniforms, vertexShader: "", fragmentShader: "" } as Parameters<typeof material.onBeforeCompile>[0],
      {} as T.WebGLRenderer);
    return uniforms;
  }

  it("keeps the execute split every frame, including rapid crits, and reassembles both horns on reset", () => {
    restart();
    const { wear } = surface();
    const tips = ["shard_l", "shard_r"].filter(name => boss.root.getObjectByName(name));
    const mounted = tips.map(point);
    at(48 - 1/60, 0, .200278);
    expect(wear.value).toBeLessThan(0);
    for (let i = 0; i <= 720; i++) {
      const t = 48 + i/60;
      at(t, i/60, (720-i)/3600, i % 73 < 2 ? [crit(t)] : []);
      expect(wear.value).toBeCloseTo(i/720, 6);
    }
    for (const name of tips) expect(point(name).y).toBeLessThan(.2);
    boss.reset?.();
    at(0, 0);
    expect(wear.value).toBeLessThan(0);
    tips.forEach((name, i) => expect(point(name).distanceTo(mounted[i])).toBeLessThan(.001));
  });

  it("takes execute from the engine and keeps the damage through later crits and the collapse", () => {
    restart();
    const uniforms = surface();
    at(1, 0, .16, [], { snapshot: { inExecute: false, targetHealthPct: .16 } as Snapshot });
    expect(uniforms.wear.value).toBeLessThan(0);
    at(3, 0, .1, [{ kind: "phase", phase: "execute", t: 54, contactTime: 3 }]);
    expect(uniforms.wear.value).toBeCloseTo(0);
    at(6, 0, .05, [crit(6)]);
    expect(uniforms.wear.value).toBeCloseTo(.5);
    at(7, 0, .03);
    expect(uniforms.wear.value).toBeCloseTo(.7);
    const fallen = at(10, 0, 0, [], { endingStart: 8 });
    expect(fallen.z).toBeLessThan(-.3);
    expect(uniforms.kiln.value).toBe(0);
    expect(at(11, Math.PI, 0, [], { endingStart: 8 }).distanceTo(fallen)).toBeLessThan(.00001);
    at(0, 0);
    expect(uniforms.wear.value).toBeLessThan(0);
  });

  it("releases a held pose and clears future contacts on a same-time restart", () => {
    restart();
    const rest = at(0, 0);
    boss.pose("defeated", 1);
    expect(at(0, 0).distanceTo(rest)).toBeGreaterThan(.75);
    boss.reset?.();
    expect(at(0, 0).distanceTo(rest)).toBeLessThan(.001);
    at(0, 0, .8, [crit(.1)]);
    boss.reset?.();
    expect(at(.167, 0).distanceTo(rest)).toBeLessThan(.06);
  });
});
