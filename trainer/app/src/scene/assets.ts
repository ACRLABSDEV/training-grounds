import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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

export async function loadAssets(renderer: SceneSetup["renderer"]): Promise<SceneAssets> {
  const manifest = (await json<{ assets: SceneAssets["manifest"] }>("manifest.json"))?.assets ?? {};
  const loader = new GLTFLoader();
  let fallback: ReturnType<typeof standins> | undefined;
  return {
    manifest,
    async model(key) {
      const path = manifest[key]?.path;
      if (!path) return;
      const model = await loader.loadAsync("./assets/" + path).catch(() => undefined);
      if (model) prepareModel(model.scene, renderer);
      return model;
    },
    async rig() {
      const rig = await json<RigDefinition>(manifest.skeleton?.path ?? "skeleton.json");
      if (rig?.sockets && Array.isArray(rig.bones)) return rig;
    },
    standins: () => (fallback ??= standins()),
  };
}
