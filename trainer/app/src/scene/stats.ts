import * as T from "three";
import type { SceneStats } from "../../../contracts/scene";

const extras = new WeakMap<T.Scene, Set<T.Texture>>();

export function includeTextures(scene: T.Scene, ...textures: (T.Texture | null | undefined)[]) {
  const retained = extras.get(scene) ?? new Set<T.Texture>();
  for (const map of textures) if (map) retained.add(map);
  extras.set(scene, retained);
}

export function textureBytes(scene: T.Scene, maxSize = 16384) {
  let bytes = 0;
  const sources = new Set<T.Texture["source"]>();
  function count(value: unknown) {
    if (!(value instanceof T.Texture) || sources.has(value.source)) return;
    sources.add(value.source);
    const levels = value.generateMipmaps ? Infinity : Math.max(1, value.mipmaps.length);
    for (const image of [value.image].flat()) {
      if (!image?.width || !image.height) continue;
      let { width, height } = image;
      for (let level = 0; level < levels; level++) {
        if (value.format === T.DepthFormat || value.format === T.DepthStencilFormat)
          bytes += width * height * (value.type === T.UnsignedShortType ? 2 : 4);
        else bytes += T.TextureUtils.getByteLength(width, height, value.format, value.type);
        if (width === 1 && height === 1) break;
        width = Math.max(1, width >> 1);
        height = Math.max(1, height >> 1);
      }
    }
  }
  const morphs = new Set<T.BufferGeometry>();
  extras.get(scene)?.forEach(count);
  count(scene.environment);
  count(scene.background);
  scene.traverseVisible((node) => {
    if (
      node instanceof T.DirectionalLight ||
      node instanceof T.SpotLight ||
      node instanceof T.PointLight
    ) {
      count(node.shadow?.map?.texture);
      count(node.shadow?.map?.depthTexture);
    }
    if (node instanceof T.SkinnedMesh) count(node.skeleton.boneTexture);
    if (!(node instanceof T.Mesh || node instanceof T.Sprite || node instanceof T.Points || node instanceof T.Line)) return;
    if (node instanceof T.Mesh && !morphs.has(node.geometry)) {
      const { position, normal, color } = node.geometry.morphAttributes;
      const layers = (position ?? normal ?? color)?.length ?? 0;
      if (layers > 0) {
        const pixels = node.geometry.attributes.position.count * (color ? 3 : normal ? 2 : 1);
        bytes += Math.min(maxSize, pixels) * Math.ceil(pixels / maxSize) * 16 * layers;
        morphs.add(node.geometry);
      }
    }
    for (const material of [node.material].flat()) {
      Object.values(material).forEach(count);
      if (material instanceof T.ShaderMaterial) {
        for (const uniform of Object.values(material.uniforms)) count(uniform.value);
      }
    }
  });
  return bytes;
}

export function measure(scene: T.Scene, renderer: T.WebGLRenderer | null) {
  const intervals: number[] = [];
  let last: number | undefined;
  return {
    tick(now: number) {
      if (last !== undefined) intervals.push(now - last);
      if (intervals.length > 120) intervals.shift();
      last = now;
    },
    stats(): SceneStats {
      const info = renderer?.info;
      return {
        frameTimesMs: intervals.slice(),
        frameMs: intervals.reduce((sum, n) => sum + n, 0) / (intervals.length || 1),
        maxFrameMs: Math.max(0, ...intervals),
        drawCalls: info?.render.calls ?? 0,
        triangles: info?.render.triangles ?? 0,
        textures: info?.memory.textures ?? 0,
        estimatedTextureBytes: textureBytes(scene, renderer?.capabilities.maxTextureSize),
      };
    },
  };
}
