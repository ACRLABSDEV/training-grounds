import * as T from "three";
import { describe, expect, it } from "vitest";
import { daylight, fitMovingShadow, groundWidth, movingDepth } from "./daylight";
import { prepareModel, soleContact } from "./render";
import { includeTextures, textureBytes } from "./stats";
import { METRES_PER_YARD } from "./travel";

const scene = new T.Scene();
daylight(scene);
scene.updateMatrixWorld();
const sun = scene.children.find((node) => node instanceof T.DirectionalLight) as T.DirectionalLight;

describe("fighter shadows", () => {
  it("preserves both casters throughout the approach, strafe, jump and reversal", () => {
    const target = new T.Vector3();
    const moving = sun.shadow.clone();
    moving.mapSize.set(1536, 1536);
    Object.assign(moving.camera, movingDepth);
    const path = [new T.Vector3(0, 0, 56.7), new T.Vector3(0, 0, 7.8),
      new T.Vector3(0, 0, 2.32), new T.Vector3(-6, 0.85, 2.32), new T.Vector3(6, 0, 2.32)];
    for (let i = 0; i < 24; i++) {
      const heading = i * Math.PI / 12;
      for (const distance of [25.8, 5 * METRES_PER_YARD, 50 * METRES_PER_YARD, 110 * METRES_PER_YARD]) {
        path.push(new T.Vector3(distance * Math.cos(heading), 0, distance * Math.sin(heading)));
      }
    }
    for (const hero of path) {
      fitMovingShadow(moving, hero, target);
      moving.updateMatrices(sun);
      for (const origin of [hero, target]) {
        for (const y of [0, 1.4, 3.7]) {
          for (const [x, z] of [[-1.9, 0], [0, -1.9], [1.9, 0], [0, 1.9]]) {
            const point = new T.Vector3(x, y, z).add(origin).applyMatrix4(moving.matrix);
            expect(Math.min(point.x, point.y, point.z)).toBeGreaterThan(0.001);
            expect(Math.max(point.x, point.y, point.z)).toBeLessThan(0.999);
          }
        }
      }
    }
  });

  it("keeps the full approach inside the unfeathered ground shadow mask", () => {
    const approach = 110 * METRES_PER_YARD;
    expect(groundWidth * 0.47).toBeGreaterThan(approach);
    expect(sun.shadow.camera.right * 0.94).toBeGreaterThan(approach);
  });

  it("shifts the sampling grid only by whole texels in melee", () => {
    const moving = sun.shadow.clone();
    moving.mapSize.set(1536, 1536);
    const target = new T.Vector3();
    let previous: T.Vector3 | undefined;
    for (let i = 0; i < 48; i++) {
      const hero = new T.Vector3(Math.sin(i / 8) * 2.32, 0, Math.cos(i / 8) * 2.32);
      fitMovingShadow(moving, hero, target);
      moving.updateMatrices(sun);
      const p = target.clone().applyMatrix4(moving.matrix).multiplyScalar(1536);
      if (previous) {
        for (const offset of [p.x - previous.x, p.y - previous.y]) {
          expect(Math.abs(offset - Math.round(offset))).toBeLessThan(0.0001);
        }
      }
      previous = p;
    }
  });

  it("rolls heel and toe contact independently after translation and rotation", () => {
    const root = new T.Group();
    root.position.set(8, 0, 31);
    root.rotation.y = Math.PI / 2;
    const foot = new T.Bone();
    const toes = new T.Bone();
    foot.position.set(0.3, 0.148, -0.071);
    toes.position.set(0.353, 0.069, 0.172);
    root.add(foot, toes);
    const sole = soleContact({ root, bones: new Map([["foot_l", foot], ["toes_l", toes]]) }, "l");
    expect(sole.update().toArray()).toEqual([1, 1]);
    expect(sole.segment.x).toBeCloseTo(7.929);
    expect(sole.segment.y).toBeCloseTo(30.7);
    expect(sole.segment.z).toBeGreaterThan(8.2);
    foot.position.y += 0.28;
    expect(sole.update().toArray()).toEqual([0, 1]);
    root.position.y = 0.5;
    expect(sole.update().toArray()).toEqual([0, 0]);
    root.position.y = 0;
    root.visible = false;
    expect(sole.update().toArray()).toEqual([0, 0]);
  });
});

it("preserves surface maps and colors when the player and boss cross in depth", () => {
  for (const role of ["warriorArmor", "target"] as const) {
    const root = new T.Group();
    const map = new T.Texture();
    const material = new T.MeshStandardMaterial({ map, color: 0x4992cb });
    const mesh = new T.Mesh(new T.BoxGeometry(), material);
    root.add(mesh);
    prepareModel(root, null, role);
    expect(material.fog).toBe(false);
    expect(material.map).toBe(map);
    expect(material.color.getHex()).toBe(0x4992cb);
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
    expect(material.defines?.[role === "target" ? "TARGET_SURFACE" : "PLAYER_SURFACE"]).toBe(1);
  }
});

it("packs actor tangent normal bitmaps and keeps object normals, data buffers and pigment intact", () => {
  const bitmap = { width: 2048, height: 2048 } as ImageBitmap;
  for (const role of ["warriorBody", "warriorArmor", "weapons", "target", "yard"] as const) {
    const root = new T.Group();
    const mat = new T.MeshStandardMaterial({ map: new T.Texture(bitmap), normalMap: new T.Texture(bitmap) });
    const solid = new T.MeshStandardMaterial({ normalMap: new T.Texture(bitmap), normalMapType: T.ObjectSpaceNormalMap });
    const buffer = new T.MeshStandardMaterial({ normalMap: new T.DataTexture(null, 2048, 2048) });
    root.add(new T.Mesh(new T.BoxGeometry(), [mat, solid, buffer]));
    prepareModel(root, null, role);
    expect(mat.normalMap?.format).toBe(role === "yard" ? T.RGBAFormat : T.RGFormat);
    expect(mat.map?.format).toBe(T.RGBAFormat);
    expect(solid.normalMap?.format).toBe(T.RGBAFormat);
    expect(buffer.normalMap?.format).toBe(T.RGBAFormat);
  }
});

it("includes retained depth, single-channel shading, mip levels and shared wind buffers exactly once", () => {
  const stage = new T.Scene();
  const mask = new T.DataTexture(new Uint8Array(16), 4, 4, T.RedFormat);
  mask.generateMipmaps = true;
  const depth = new T.DepthTexture(4, 4, T.UnsignedIntType);
  includeTextures(stage, mask, depth, undefined);
  const surface = new T.ShaderMaterial({ uniforms: { shade: { value: mask.clone() } } });
  const mesh = new T.PlaneGeometry();
  mesh.morphAttributes.position = [mesh.attributes.position.clone(), mesh.attributes.position.clone()];
  stage.add(new T.Mesh(mesh, surface), new T.Mesh(mesh, surface));
  expect(textureBytes(stage)).toBe(21 + 64 + 128);
});

it("counts every authored probe level across all six faces without generating the missing tail", () => {
  const stage = new T.Scene();
  const probe = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType });
  probe.texture.generateMipmaps = false;
  probe.texture.mipmaps = [256, 128, 64, 32, 16, 8].map((size) => ({
    width: size, height: size, data: new Uint8Array(0),
  }));
  stage.environment = probe.texture;
  expect(textureBytes(stage)).toBe(4193280);
});
