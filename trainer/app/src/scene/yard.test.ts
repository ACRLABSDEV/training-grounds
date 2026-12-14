import { it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import * as T from "three";
import { daylight } from "./daylight";
import { motion } from "./animation";

it("provides steel with cool skylight and reflected highlights below the horizon", () => {
  const scene = new T.Scene();
  daylight(scene);
  const map = scene.environment;
  if (!(map instanceof T.DataTexture)) throw new Error("Missing yard reflections");
  expect(map.mapping).toBe(T.EquirectangularReflectionMapping);
  expect(map.colorSpace).toBe(T.LinearSRGBColorSpace);
  expect(map.type).toBe(T.HalfFloatType);
  const { data, width, height } = map.image;
  if (!(data instanceof Uint16Array)) throw new Error("Missing half-float map data");
  const sample = (u: number, v: number) => {
    const i = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
    return new T.Color().setRGB(
      T.DataUtils.fromHalfFloat(data[i]),
      T.DataUtils.fromHalfFloat(data[i + 1]),
      T.DataUtils.fromHalfFloat(data[i + 2]),
    );
  };
  const sky = sample(0.5, 0.95);
  expect(sky.b).toBeGreaterThan(sky.r);
  expect(sample(0.5, 0.05).r).toBeGreaterThan(0.2);
  expect(sample(0.75, 0.38).g).toBeGreaterThan(2);
  expect(sample(0.68, 0.64).b).toBeGreaterThan(2);
  expect(sample(0.5, 0.5).g).toBeLessThan(0.2);
});

it("distinguishes white hands from yellow hits tagged with a hand", () => {
  const hit = { kind: "damage", t: 1, amount: 123, label: "test", outcome: "hit" } as const;
  expect(motion({ ...hit, source: "mh_white", hand: "main" })).toBe("attack_mh");
  expect(motion({ ...hit, source: "oh_white", hand: "off" })).toBe("attack_oh");
  expect(motion({ ...hit, source: "whirlwind_oh", hand: "off" })).toBeUndefined();
  expect(motion({ ...hit, source: "heroic_strike", hand: "main" })).toBeUndefined();
  expect(
    ["bloodthirst", "execute", "whirlwind", "battle_shout"].map((command) =>
      motion({ kind: "cast", t: 1, queued: false, command }),
    ),
  ).toEqual(["strike_heavy", "strike_heavy", "whirlwind", "shout"]);
});
const base = "../art/out/";
it.skipIf(!existsSync(base + "manifest.json"))(
  "resolves all current art files, hand names and clips against glTF metadata",
  () => {
    const manifest = JSON.parse(readFileSync(base + "manifest.json", "utf8"));
    const [, hero, dummy, gear, horizon] = [
      "yard",
      "warrior",
      "dummy_boss",
      "weapons",
      "horizon",
    ].map((key) => {
      const file = manifest.assets[key].path;
      const data = readFileSync(base + file);
      expect(data.toString("utf8", 0, 4)).toBe("glTF");
      return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
    });
    const names = (items: { name: string }[]) => items.map((x) => x.name);
    expect(horizon.extensionsUsed).toContain("KHR_materials_unlit");
    expect(horizon.images).toHaveLength(4);
    expect(names(hero.nodes)).toEqual(
      expect.arrayContaining(Object.values(manifest.assets.warrior.weaponBones)),
    );
    expect(names(gear.nodes)).toEqual(expect.arrayContaining(["axe", "mace", "mace_2h", "shield"]));
    expect(names(hero.animations)).toEqual(
      expect.arrayContaining([
        "attack_mh",
        "attack_oh",
        "whirlwind",
        "shout",
        "strike_heavy",
        "idle_combat",
      ]),
    );
    expect(names(dummy.animations)).toEqual(
      expect.arrayContaining(["idle", "hit_heavy", "hit_light"]),
    );
  },
);
