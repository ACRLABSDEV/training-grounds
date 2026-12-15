import type { Texture } from "three";
import { GLTFLoader, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import type { RigDefinition, SceneAssets, SceneSetup } from "../../../contracts/scene";
import { prepareModel } from "./render";
import { standins } from "./standins";

async function json<T>(path: string): Promise<T | undefined> {
  try {
    const response = await fetch("./assets/" + path);
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}

export function shareEmbeddedAtlases(loader: GLTFLoader) {
  const decoded = new Map<string, Promise<Texture>>();
  async function atlas(parser: GLTFParser, index: number, view: number, name: string) {
    const data: ArrayBuffer = await parser.getDependency("bufferView", view);
    const hash = await crypto.subtle.digest("SHA-256", data).catch(() => undefined);
    if (!hash) return parser.loadTexture(index);
    const sampler = parser.json.samplers?.[parser.json.textures[index].sampler];
    const signature = [name, JSON.stringify(sampler), new Uint8Array(hash).join(".")].join("/");
    const cached = decoded.get(signature);
    if (!cached) {
      const source = parser.loadTexture(index);
      decoded.set(signature, source);
      return source;
    }
    const original = await cached;
    if (!original) return parser.loadTexture(index);
    const copy = original.clone();
    parser.associations.set(copy, { textures: index });
    return copy;
  }
  loader.register((parser) => ({
    name: "Foundry",
    loadTexture(index) {
      const texture = parser.json.textures[index];
      const image = parser.json.images?.[texture.source];
      const name = texture.name || image?.name;
      if (image?.bufferView == null || texture.extensions || !/^(steel|brass|leather|wood)_(base|normal|orm)$/.test(name)) return null;
      return atlas(parser, index, image.bufferView, name);
    },
  }));
}

export async function loadAssets(renderer: SceneSetup["renderer"]): Promise<SceneAssets> {
  const manifest = (await json<{ assets: SceneAssets["manifest"] }>("manifest.json"))?.assets ?? {};
  const loader = new GLTFLoader();
  if (globalThis.crypto?.subtle) shareEmbeddedAtlases(loader);
  let fallback: ReturnType<typeof standins> | undefined;
  return {
    manifest,
    async model(key) {
      const path = manifest[key]?.path;
      if (!path) return;
      const model = await loader.loadAsync("./assets/" + path).catch(() => undefined);
      if (model) prepareModel(model.scene, renderer, key);
      return model;
    },
    async rig() {
      const rig = await json<RigDefinition>(manifest.skeleton?.path ?? "skeleton.json");
      if (rig?.sockets && Array.isArray(rig.bones)) return rig;
    },
    standins: () => (fallback ??= standins()),
  };
}
