import { existsSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, expect, it, vi } from "vitest";
import type { AssetKey, Loadout, SceneAssets, SceneSetup } from "../../../contracts/scene";
import { animation } from "./animation";
import { loadAssets, shareEmbeddedAtlases } from "./assets";
import { environment } from "./environment";
import { standins } from "./standins";
import { target } from "./target";
import { warrior } from "./warrior";

const loadout: Loadout = { gear: [], twoHand: false, shield: false };
type Model = NonNullable<Awaited<ReturnType<SceneAssets["model"]>>>;

function model(name: string, ...parts: string[]): Model {
  const scene = new T.Group();
  scene.name = name;
  for (const part of parts) {
    const child = new T.Group();
    child.name = part;
    scene.add(child);
  }
  return { scene, animations: [] };
}

function setup(models: Partial<Record<AssetKey, Model>>): SceneSetup {
  return {
    scene: new T.Scene(),
    renderer: null,
    canvas: {} as HTMLCanvasElement,
    container: {} as HTMLElement,
    assets: {
      manifest: Object.fromEntries(Object.keys(models).map((k) => [k, { path: k + ".glb" }])),
      model: async (key) => models[key],
      rig: async () => undefined,
      standins,
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shares one decoded atlas across files only for identical bytes and sampler settings", async () => {
  const loader = new GLTFLoader();
  shareEmbeddedAtlases(loader);
  const decode = vi.fn(async () => new T.Texture());
  async function atlas(value: number, wrapS = 10497) {
    const { parser } = await loader.parseAsync(JSON.stringify({
      asset: { version: "2.0" },
      scenes: [{}],
      buffers: [{ byteLength: 1 }],
      bufferViews: [{ buffer: 0, byteLength: 1 }],
      images: [{ name: "wood_base", bufferView: 0 }],
      textures: [{ source: 0, sampler: 0 }],
      samplers: [{ wrapS }],
    }), "");
    vi.spyOn(parser, "loadBufferView").mockResolvedValue(new Uint8Array([value]).buffer);
    vi.spyOn(parser, "loadTexture").mockImplementation(decode);
    return parser.getDependency("texture", 0) as Promise<T.Texture>;
  }
  const [a, b, c, d] = await Promise.all([atlas(1), atlas(1), atlas(2), atlas(1, 33071)]);
  expect(decode).toHaveBeenCalledTimes(3);
  expect(a.source).toBe(b.source);
  b.offset.x = 0.5;
  expect(a.offset.x).toBe(0);
  expect(c.source).not.toBe(a.source);
  expect(d.source).not.toBe(a.source);
});

it("survives an unavailable manifest, skeleton or glTF file", async () => {
  vi.stubGlobal("fetch", async () => {
    throw Error("Missing");
  });
  const assets = await loadAssets(null);
  expect(assets.manifest).toEqual({});
  expect(await assets.rig()).toBeUndefined();
  expect(await assets.model("target")).toBeUndefined();
  assets.manifest.target = { path: "alternate.glb" };
  const loader = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockRejectedValue(Error("Incomplete"));
  expect(await assets.model("target")).toBeUndefined();
  expect(loader).toHaveBeenCalledWith("./assets/alternate.glb");
});

it("uses the published skeleton path or the conventional path before the fragment is available", async () => {
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (path: string) => {
    paths.push(path);
    return Response.json(
      path.endsWith("manifest.json") ? { assets: {} } : { height: 2.42, bones: [], sockets: {} },
    );
  });
  const assets = await loadAssets(null);
  expect((await assets.rig())?.height).toBe(2.42);
  assets.manifest.skeleton = { path: "another.json" };
  await assets.rig();
  expect(paths).toEqual([
    "./assets/manifest.json",
    "./assets/skeleton.json",
    "./assets/another.json",
  ]);
});

it.each(["warriorBody", "warriorArmor", "warriorClips"] as const)(
  "keeps the whole legacy warrior if %s is absent or fails to load",
  async (key) => {
    const files: Partial<Record<AssetKey, Model>> = {
      warrior: model("old", "main_grip", "off_grip"),
      weapons: model("gear", "axe", "mace"),
      warriorBody: model("body"),
      warriorArmor: model("armor"),
      warriorClips: model("motions"),
    };
    delete files[key];
    for (const published of [false, true]) {
      const world = setup(files);
      if (published) world.assets.manifest[key] = { path: "not_ready.glb" };
      world.assets.manifest.warrior!.weaponBones = { main: "main_grip", off: "off_grip" };
      const hero = await warrior({ ...world, loadout });
      expect(hero.root.name).toBe("old");
      expect(hero.root.getObjectByName("body")).toBeUndefined();
      expect(hero.root.getObjectByName("mace")?.parent?.name).toBe("main_grip");
      expect(hero.root.getObjectByName("axe")?.parent?.name).toBe("off_grip");
      expect(hero.standIn).toBe(false);
    }
  },
);

it("substitutes a grip for just the missing item, and the entire actor only if both rigs are absent", async () => {
  const world = setup({
    warrior: model("old", "hand_r", "hand_l"),
    weapons: model("gear", "mace"),
  });
  const hero = await warrior({ ...world, loadout });
  expect(hero.standIn).toBe(true);
  expect(hero.sockets.hand_r?.children[0].name).toBe("mace");
  expect(hero.sockets.hand_l?.getObjectsByProperty("isMesh", true)).toHaveLength(2);
  const fallback = await warrior({ ...setup({}), loadout });
  expect(fallback.standIn).toBe(true);
  expect(fallback.root.getObjectsByProperty("isMesh", true).length).toBeGreaterThan(10);
  expect(fallback.sockets.hand_r?.getObjectsByProperty("isMesh", true)).toHaveLength(2);
});

it("replaces both hands on loadout changes and leaves the off hand empty with a two-hander", async () => {
  const world = setup({
    warrior: model("old", "hand_r", "hand_l"),
    weapons: model("gear", "mace", "axe", "shield", "mace_2h"),
  });
  const hero = await warrior({ ...world, loadout });
  const original = hero.sockets.hand_r?.children[0];
  hero.equip({ ...loadout });
  expect(hero.sockets.hand_r?.children[0]).toBe(original);
  hero.equip({ ...loadout, shield: true });
  expect(hero.sockets.hand_l?.children.map((c) => c.name)).toEqual(["shield"]);
  hero.equip({ ...loadout, twoHand: true });
  expect(hero.sockets.hand_r?.children.map((c) => c.name)).toEqual(["mace_2h"]);
  expect(hero.sockets.hand_l?.children).toHaveLength(0);
});

it("prefers the new target at the origin, then the old dummy, then a stand-in with working anchors", async () => {
  for (const version of ["current", "legacy", "missing"]) {
    const world = setup({
      target: version === "current" ? model("new", "numbers") : undefined,
      dummy_boss: version === "missing" ? undefined : model("old"),
    });
    const hero = await warrior({ ...world, loadout });
    const player = animation({ ...world, warrior: hero });
    const boss = await target({ ...world, warrior: hero, animation: player });
    expect(boss.standIn).toBe(version === "missing");
    expect(boss.root.name).toBe(version === "current" ? "new" : version === "legacy" ? "old" : "");
    expect(boss.root.position.z).toBe(version === "current" ? 0 : -1.16);
    expect(hero.root.position.z - boss.root.position.z).toBeCloseTo(2.32);
    expect(boss.anchors.numbers.position.y).toBe(version === "current" ? 0 : 2.6);
    expect(boss.anchors.impact_c.getWorldPosition(new T.Vector3()).y).toBeGreaterThan(0);
  }
});

it("keeps a loaded horizon without a yard and keeps a loaded yard without a horizon", async () => {
  const sky = setup({ horizon: model("mountains") });
  const a = await environment(sky);
  expect(a.standIn).toBe(true);
  expect(sky.scene.getObjectByName("mountains")).toBe(a.horizon);
  expect(a.yard.children.length).toBeGreaterThan(1);
  const ground = setup({ yard: model("yard") });
  const b = await environment(ground);
  expect(b.standIn).toBe(false);
  expect(b.yard.parent).toBe(ground.scene);
  expect(b.horizon).toBeUndefined();
});

const rigFile = "../art/out/warrior_rig.glb";
it.skipIf(!existsSync(rigFile))(
  "binds a separate skin and clip by bone name to the published rig, mounts gear and hides covered regions",
  async () => {
    const data = readFileSync(rigFile);
    const end = 20 + data.readUInt32LE(12);
    const gltf = JSON.parse(data.toString("utf8", 20, end));
    delete gltf.images;
    delete gltf.materials;
    delete gltf.textures;
    for (const mesh of gltf.meshes)
      for (const primitive of mesh.primitives) delete primitive.material;
    data.fill(32, 20, end);
    data.write(JSON.stringify(gltf), 20);
    const body = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, "");
    const rig = JSON.parse(readFileSync("../art/out/skeleton.json", "utf8"));
    const armor = model("armor");
    const sleeve = new T.SkinnedMesh();
    sleeve.name = "sleeve";
    const joint = new T.Bone();
    joint.name = "weapon_r";
    sleeve.bind(new T.Skeleton([joint]));
    armor.scene.add(sleeve, joint);
    const clips = model("clips");
    clips.animations.push(
      new T.AnimationClip("raise", 1, [
        new T.NumberKeyframeTrack("weapon_r.position[x]", [0, 1], [0, 1]),
      ]),
    );
    const world = setup({
      warriorBody: body,
      warriorArmor: armor,
      warriorClips: clips,
      warrior: model("legacy"),
      weapons: model("gear", "sword", "ranged"),
    });
    world.assets.rig = async () => rig;
    const region = new T.Group();
    region.name = "skin";
    body.scene.add(region);
    const manifest = world.assets.manifest;
    manifest.warriorBody!.regions = { forearm: "skin" };
    manifest.warriorArmor!.slots = { wrist: { mesh: "sleeve", hides: ["forearm"] } };
    manifest.weapons!.models = { "42": "sword" };
    const gear = ["mainHand", "ranged", "wrist"].map((slot) => ({ slot, id: 42, enchant: 0 }));
    gear[1].id = 44;
    const hero = await warrior({ ...world, loadout: { ...loadout, gear } });
    expect(hero.root).toBe(body.scene);
    expect(region.visible).toBe(false);
    expect(sleeve.visible).toBe(true);
    const hand = hero.sockets.hand_r!;
    expect(hand.parent?.name).toBe("weapon_r");
    expect(hand.children[0].name).toBe("sword");
    expect(hero.sockets.back?.children[0].name).toBe("ranged");
    expect(sleeve.skeleton.bones[0]).toBe(hand.parent);
    expect(sleeve.skeleton.bones[0]).not.toBe(joint);
    const grip = hero.root.worldToLocal(hand.getWorldPosition(new T.Vector3()));
    expect(grip.distanceTo(new T.Vector3().fromArray(rig.sockets.hand_r.position))).toBeLessThan(
      1e-5,
    );
    animation({ ...world, warrior: hero }).pose("raise", 0.55);
    expect(sleeve.skeleton.bones[0].position.x).toBeCloseTo(0.55);
    hero.equip({ ...loadout, gear: gear.slice(0, 2) });
    expect(region.visible).toBe(true);
    expect(sleeve.visible).toBe(false);
  },
);
