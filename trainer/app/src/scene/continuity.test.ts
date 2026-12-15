import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import type { AnimationSetup, SceneEvent, SceneFrame } from "../../../contracts/scene";
import { animation } from "./animation";

const path = (process.env.TRAINER_TEST_ART ?? "../art/next") + "/";
const clips = path + "manifest.d/clips.json";

async function rig() {
  const manifest = JSON.parse(readFileSync(clips, "utf8")).assets;
  const bytes = Uint8Array.from(readFileSync(path + manifest.warriorClips.path));
  const { scene: root, animations } = await new GLTFLoader().parseAsync(bytes.buffer, "");
  const bones = new Map<string, T.Bone>();
  root.traverse(node => { if (node instanceof T.Bone) bones.set(node.name, node); });
  const player = animation({
    assets: { manifest },
    warrior: { root, bones, clips: animations, sockets: {}, rig: {} },
  } as unknown as AnimationSetup);
  let previous = 0;
  function draw(time: number, events: SceneEvent[] = []) {
    const frame: SceneFrame = { time, dt: time - previous, snapshot: null, events, frozen: true, hudVisible: true };
    player.update(frame);
    previous = time;
    root.updateMatrixWorld(true);
    const at = (name: string) => new T.Vector3().setFromMatrixPosition(bones.get(name)!.matrixWorld);
    return { hand: at("hand_r"), hips: at("hips"), toe: at("toes_l"), head: at("head") };
  }
  return { player, draw };
}

const execute = (time: number): SceneEvent => ({
  kind: "damage", source: "execute", hand: "main", outcome: "crit", label: "Execute",
  t: time, elapsed: time, contactTime: time, amount: 500,
});

it.skipIf(!existsSync(clips)).each([30, 60, 120, 144])(
  "eases a fresh Execute at %i Hz while keeping the toe and the impact deadline",
  async hz => {
    const { player, draw } = await rig();
    draw(0);
    const initial = draw(1);
    const onset = draw(1 + 1 / hz, [execute(1)]);
    const scheduled = player.contacts[0].contactTime;
    expect(scheduled).toBeCloseTo(1.12);
    expect(onset.hand.distanceTo(initial.hand)).toBeGreaterThan(0.01);
    expect(onset.hips.distanceTo(initial.hips) * hz).toBeLessThan(7);
    const contact = Math.ceil((scheduled - 1) * hz);
    let pose = onset;
    for (let i = 2; i <= contact; i++) {
      pose = draw(1 + i / hz);
      expect(pose.toe.distanceTo(onset.toe)).toBeLessThan(0.003);
    }
    expect(pose.hand.distanceTo(initial.hand)).toBeGreaterThan(0.45);
    for (let duplicate = 0; duplicate < 6; duplicate++) {
      const again = draw(1 + contact / hz);
      expect(again.hand.distanceTo(pose.hand)).toBeLessThan(1e-5);
      expect(again.head.distanceTo(pose.head)).toBeLessThan(1e-5);
    }
    player.reset?.();
    draw(0);
    const repeated = draw(1);
    expect(repeated.hand.distanceTo(initial.hand)).toBeLessThan(1e-5);
    expect(repeated.toe.distanceTo(initial.toe)).toBeLessThan(1e-5);
  },
);
