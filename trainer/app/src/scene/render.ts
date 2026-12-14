import * as T from "three";
import type { RenderModule, RenderSetup, WarriorModule } from "../../../contracts/scene";
import { daylight, groundVisibility } from "./daylight";

export const contextAttributes: WebGLContextAttributes = {
  antialias: true,
  powerPreference: "high-performance",
};

function filterSun(source: string) {
  return source.replace("#include <roughnessmap_fragment>", `
    #ifdef SHARED_ORM
      #define metalnessMap roughnessMap
      #define vMetalnessMapUv vRoughnessMapUv
      #define aoMap roughnessMap
      #define vAoMapUv vRoughnessMapUv
    #endif
    #include <roughnessmap_fragment>
  `).replace("#include <shadowmap_pars_fragment>", `
    #include <shadowmap_pars_fragment>
    float filteredSun(highp sampler2DShadow depth, vec2 size, float strength, float bias,
                      float radius, vec4 coord) {
      vec3 p = coord.xyz / coord.w;
      if (any(greaterThan(abs(p - 0.5), vec3(0.5)))) return 1.0;
      float z = p.z + bias;
      vec2 f = fract(p.xy * size - 0.5);
      vec2 center = p.xy - f / size;
      vec2 a = 3.0 - 2.0 * f;
      vec2 b = 1.0 + 2.0 * f;
      vec2 lo = center + (f - 1.0) / (a * size);
      vec2 hi = center + (1.0 + f / b) / size;
      float coverage =
          a.x * a.y * texture(depth, vec3(lo, z))
        + b.x * a.y * texture(depth, vec3(hi.x, lo.y, z))
        + a.x * b.y * texture(depth, vec3(lo.x, hi.y, z))
        + b.x * b.y * texture(depth, vec3(hi, z));
      return mix(1.0, coverage * 0.0625, strength);
    }
  `).replace("#include <lights_fragment_begin>", `
    #define getShadow filteredSun
    #include <lights_fragment_begin>
    #undef getShadow
  `);
}

function foot(warrior: WarriorModule, side: string) {
  const ankle = warrior.bones.get("foot_" + side) ?? warrior.bones.get("boot_" + side);
  const toes = warrior.bones.get("toes_" + side);
  const heel = new T.Vector3();
  const toe = new T.Vector3();
  const segment = new T.Vector4();
  return {
    segment,
    update() {
      if (!ankle || !warrior.root.visible) return 0;
      ankle.getWorldPosition(heel);
      if (toes) {
        toes.getWorldPosition(toe);
        toe.lerp(heel, -0.46);
      } else {
        warrior.root.getWorldDirection(toe).multiplyScalar(0.22).add(heel);
      }
      segment.set(heel.x, heel.z, toe.x, toe.z);
      const lift = Math.min(heel.y - (toes ? 0.148 : 0.12), toe.y - (toes ? 0.04 : 0.12));
      return 1 - T.MathUtils.smoothstep(lift, 0, 0.28);
    },
  };
}

function lightYard({ environment, warrior, target, renderer }: RenderSetup, shadow: T.DirectionalLightShadow) {
  const left = foot(warrior, "l");
  const right = foot(warrior, "r");
  const contacts = new T.Vector3();
  const materials = new Set<T.MeshStandardMaterial>();
  let mask: ReturnType<typeof groundVisibility> | undefined;
  environment.yard.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    mesh.castShadow = false;
    for (const mat of [mesh.material].flat()) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue;
      materials.add(mat);
      if (renderer && mat.name === "Footwork" && mat.normalMap && mat.aoMap && mat.map) {
        mask = groundVisibility(renderer, mesh, shadow, mat);
        mat.defines = { ...mat.defines, GROUND: 1 };
      }
    }
  });
  for (const mat of materials) {
    mat.needsUpdate = true;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        yardDepth: { value: shadow.map!.depthTexture },
        yardShade: { value: mask?.map },
        clayDetail: { value: mask?.detail },
        yardWidth: { value: mask?.width },
        grainRegion: { value: new T.Vector4(1.24, 2.97, 0.31, 0.049) },
        grainFilter: { value: new T.Vector4(0.52, 2.23, 1.18, 4.42) },
        yardMatrix: { value: shadow.matrix },
        soleLeft: { value: left.segment },
        soleRight: { value: right.segment },
        contacts: { value: contacts },
        plinth: { value: target.root.position },
      });
      shader.vertexShader = `
        varying vec3 yardPosition;
        varying vec3 yardShadow;
        uniform mat4 yardMatrix;
      ` + shader.vertexShader.replace("#include <shadowmap_vertex>", `
        #include <shadowmap_vertex>
        yardPosition = worldPosition.xyz;
        yardShadow = (yardMatrix * vec4(yardPosition + shadowWorldNormal * ${shadow.normalBias}, 1.0)).xyz;
      `);
      shader.fragmentShader = `
        varying vec3 yardPosition;
        varying vec3 yardShadow;
        uniform highp sampler2DShadow yardDepth;
        uniform sampler2D yardShade, clayDetail;
        uniform float yardWidth;
        uniform vec4 grainRegion, grainFilter;
        uniform vec4 soleLeft, soleRight;
        uniform vec3 contacts, plinth;
        float sole(vec2 p, vec4 line) {
          vec2 relative = p - line.xy;
          vec2 axis = line.zw - line.xy;
          float t = clamp(dot(relative, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
          vec2 delta = relative - t * axis;
          return exp2(-33.0 * dot(delta, delta));
        }
        float occlusion(vec2 p) {
          vec2 base = abs(p - plinth.xz);
          vec2 arm = abs(vec2(base.x + base.y, base.x - base.y)) * 0.707107;
          float crossbar = length(max(arm - vec2(1.01, 0.11), 0.0));
          float footings = min(crossbar, length(base) - 0.45);
          float block = contacts.z * (1.0 - smoothstep(0.0, 0.34, footings));
          block += contacts.x * sole(p, soleLeft) + contacts.y * sole(p, soleRight);
          return 1.0 - 0.78 * min(1.0, block);
        }
      ` + filterSun(shader.fragmentShader).replace("#include <color_fragment>", `
        float radius = length(yardPosition.xz - plinth.xz);
        #ifdef GROUND
          float apron = smoothstep(2.8, 6.7, radius);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * sampledDiffuseColor.rgb, 0.95 * apron);
          vec2 q = mat2(0.842, 0.54, -0.54, 0.842) * yardPosition.xz * (grainRegion.w / 0.0625) + vec2(0.318, -0.314);
          q += 0.061 * sin(yardPosition.zx * vec2(1.61, 1.25));
          vec2 dx = dFdx(q);
          vec2 dy = dFdy(q);
          vec4 fine = 0.5 * (textureGrad(clayDetail, q - 0.33 * dy, dx * grainFilter.z, dy * grainFilter.z)
                           + textureGrad(clayDetail, q + 0.33 * dy, dx * grainFilter.z, dy * grainFilter.z));
          vec4 coarse = textureGrad(clayDetail, q, dx * grainFilter.y, dy * grainFilter.y);
          vec3 luma = vec3(0.2126, 0.7152, 0.0722);
          vec4 shape = (fine - coarse) / 0.21;
          float relief = shape.b;
          float span = length(dFdx(yardPosition.xz));
          vec2 silt = yardPosition.xz * 0.116 + vec2(0.64, 0.873);
          silt += 0.022 * sin(yardPosition.zx * 1.3);
          float low = textureLod(clayDetail, silt, 2.15).r - 0.5;
          float broad = clamp(7.15 * low, -0.54, 0.48) * smoothstep(5.2, 9.0, radius);
          float base = dot(sampledDiffuseColor.rgb, luma);
          broad -= 0.73 * apron * clamp(log2(max(base, 0.01) / 0.15), -0.9, 0.9);
          vec2 loamUV = yardPosition.xz * grainRegion.z;
          loamUV += 0.028 * sin(1.1 * yardPosition.zx);
          float crust = texture2D(clayDetail, loamUV).g - 0.5;
          float slope = textureLod(clayDetail, silt - vec2(0.0056, 0.0048), 2.15).r - 0.5;
          float smoothClay = smoothstep(-0.025, 0.021, low);
          float rim = smoothClay - smoothstep(-0.025, 0.021, slope);
          float grit = 1.38 - grainRegion.x * smoothClay;
          float coverage = smoothstep(0.0058, 0.0084, span);
          float bank = apron * (0.71 + 0.29 * coverage) * clamp((0.65 + smoothClay * 0.66) * grainRegion.y * crust, -0.81, 0.70);
          float amount = mix(0.80, grit, smoothstep(4.15, 9.0, radius));
          amount *= 0.51 + 0.49 * coverage;
          amount *= 1.0 - 0.65 * smoothstep(0.01185, 0.019, span);
          float bounce = bank + apron * grainFilter.x * rim + amount * clamp(grainFilter.w * relief, -0.99, 0.99);
          diffuseColor.rgb *= exp2(broad + vec3(1.57, 0.63, 0.32) * bounce);
        #endif
        #include <color_fragment>
      `).replace("#include <opaque_fragment>", `
        #ifdef GROUND
          float shade = texture2D(yardShade, yardPosition.xz / yardWidth + 0.5).r;
          float ring = 1.0 - smoothstep(4.65, 7.7, radius);
          float center = 1.0 - smoothstep(1.8, 3.8, radius);
          outgoingLight -= (1.0 - shade) * (0.36 * reflectedLight.directDiffuse
            + 0.9 * reflectedLight.directSpecular - diffuseColor.rgb * vec3(0.137, 0.165, 0.204));
          vec3 clay = vec3(1.02, 0.65, 0.42);
          vec3 clearing = mix(vec3(2.33, 2.02, 1.78), vec3(1.27, 1.2, 1.11), center);
          outgoingLight *= mix(clay, clearing, ring);
          float floorLuma = dot(outgoingLight, luma);
          outgoingLight += vec3(0.021, 0.025, 0.03) * (1.0 - smoothstep(0.0, 0.075, floorLuma)) * apron;
          if (radius < 4.4 && abs(yardPosition.y) < 0.01) {
            outgoingLight *= occlusion(yardPosition.xz);
          }
        #else
          float shade = filteredSun(yardDepth, vec2(${shadow.mapSize.x}.0), 1.0, ${shadow.bias}, 1.0, vec4(yardShadow, 1.0));
          float edge = max(abs(yardShadow.x - 0.5), abs(yardShadow.y - 0.5));
          shade = mix(shade, 1.0, smoothstep(0.47, 0.5, edge));
          outgoingLight -= (1.0 - shade) * (0.82 * reflectedLight.directDiffuse + reflectedLight.directSpecular);
          float depth = 0.0;
          #if defined(USE_FOG) && !defined(FOG_EXP2)
            depth = smoothstep(1.5, 12.0, vViewPosition.z - fogNear);
          #endif
          outgoingLight *= mix(vec3(0.92, 0.88, 0.93), vec3(0.138, 0.198, 0.32), depth);
          float y = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
          outgoingLight = max(vec3(0.0), mix(vec3(y), outgoingLight, 1.46));
          outgoingLight += vec3(0.022, 0.033, 0.048) * (1.0 - smoothstep(0.0, 0.082, y));
        #endif
        #include <opaque_fragment>
      `).replace("#include <fog_fragment>", `
        #if defined(USE_FOG) && !defined(FOG_EXP2)
          float fog = smoothstep(fogNear, fogNear + 1.19 * (fogFar - fogNear), vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fog);
        #else
          #include <fog_fragment>
        #endif
      `);
    };
  }
  return () => contacts.set(left.update(), right.update(), target.root.visible ? 1 : 0);
}

function bloomEmitters(root: T.Group) {
  const sources: T.SkinnedMesh[] = [];
  root.traverse((object) => {
    if (!(object instanceof T.SkinnedMesh)) return;
    const mat = object.material;
    if (!(mat instanceof T.MeshStandardMaterial) || mat.emissiveMap) return;
    const { r, g, b } = mat.emissive;
    if (Math.max(r, g, b) * mat.emissiveIntensity > 1) sources.push(object);
  });
  const spread = new T.Vector2();
  const emitters = sources.map((source) => {
    const mat = source.material as T.MeshStandardMaterial;
    const glow = new T.Color();
    const taps = 48;
    const shell = new T.InstancedBufferGeometry();
    shell.setIndex(source.geometry.index);
    for (const attr of ["position", "skinIndex", "skinWeight"]) {
      shell.setAttribute(attr, source.geometry.getAttribute(attr));
    }
    shell.instanceCount = taps;
    const scatter = new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      uniforms: { spread: { value: spread }, glow: { value: glow } },
      vertexShader: `
        #include <common>
        #include <skinning_pars_vertex>
        uniform vec2 spread;
        void main() {
          #include <skinbase_vertex>
          #include <begin_vertex>
          #include <skinning_vertex>
          #include <project_vertex>
          float tap = float(gl_InstanceID) + 0.5;
          float angle = tap * 2.399963;
          float r = sqrt(-2.0 * log(1.0 - tap / ${taps}.0));
          gl_Position.xy += vec2(cos(angle), sin(angle)) * r * spread * gl_Position.w;
          vec4 front = projectionMatrix * (mvPosition + vec4(0.0, 0.0, 0.06, 0.0));
          gl_Position.z = front.z / front.w * gl_Position.w;
        }
      `,
      fragmentShader: `
        uniform vec3 glow;
        void main() {
          gl_FragColor = vec4(glow, 0.45 / ${taps}.0);
        }
      `,
    });
    const halo = new T.SkinnedMesh(shell, scatter);
    halo.bind(source.skeleton, source.bindMatrix);
    halo.frustumCulled = false;
    source.add(halo);
    return { mat, glow, halo };
  });
  return (aspect: number) => {
    spread.set(0.005 / aspect, 0.005);
    for (const { mat, glow, halo } of emitters) {
      glow.copy(mat.emissive).multiplyScalar(mat.emissiveIntensity);
      const peak = Math.max(glow.r, glow.g, glow.b);
      halo.visible = peak > 1;
      if (halo.visible) glow.multiplyScalar((1 - 1 / peak) / peak);
    }
  };
}

function shareBoneTexture({ root, skeleton }: WarriorModule) {
  if (!skeleton) return;
  root.traverse((mesh) => {
    if (!(mesh instanceof T.SkinnedMesh) || mesh.skeleton === skeleton) return;
    const skin = mesh.skeleton;
    if (skin.bones.length !== skeleton.bones.length) return;
    const identical = skin.bones.every((bone, i) =>
      bone === skeleton.bones[i] && skin.boneInverses[i]!.equals(skeleton.boneInverses[i]!),
    );
    if (identical) mesh.skeleton = skeleton;
  });
}

function prepareEffects(scene: T.Scene, camera: T.Camera, renderer: T.WebGLRenderer) {
  const restore: (() => void)[] = [];
  scene.traverse((object) => {
    if (object.visible || !(object instanceof T.Mesh || object instanceof T.Points)) return;
    if (!(object.material instanceof T.ShaderMaterial) || !object.material.transparent) return;
    if (object instanceof T.Mesh && (object.frustumCulled || object.geometry.attributes.position?.usage !== T.DynamicDrawUsage)) return;
    const { start, count } = object.geometry.drawRange;
    object.geometry.setDrawRange(0, 0);
    object.visible = true;
    restore.push(() => {
      object.visible = false;
      object.geometry.setDrawRange(start, count);
    });
  });
  try {
    renderer.render(scene, camera);
  } finally {
    for (const reset of restore) reset();
  }
}

export function render(setup: RenderSetup): RenderModule {
  const { renderer, scene, camera, warrior, target, environment } = setup;
  if (renderer) {
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    shareBoneTexture(warrior);
  }
  const fighterVisible = warrior.root.visible;
  const targetVisible = target.root.visible;
  warrior.root.visible = target.root.visible = false;
  const shadow = daylight(scene, renderer);
  warrior.root.visible = fighterVisible;
  target.root.visible = targetVisible;
  const spread = bloomEmitters(target.root);
  const updateContacts = shadow && lightYard(setup, shadow);
  environment.horizon?.traverse((mesh) => {
    if (mesh instanceof T.Mesh && mesh.material instanceof T.MeshBasicMaterial) {
      mesh.material.color.multiplyScalar(0.32);
      mesh.material.needsUpdate = true;
      mesh.material.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying vec3 horizonPosition;\n" +
          shader.vertexShader.replace("#include <project_vertex>", `
            #include <project_vertex>
            horizonPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `);
        shader.fragmentShader = "varying vec3 horizonPosition;\n" +
          shader.fragmentShader.replace("#include <map_fragment>", `
            #include <map_fragment>
            float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = max(vec3(0.0), mix(vec3(light), diffuseColor.rgb, 1.55)) * vec3(0.93, 1.0, 1.17);
            float valley = 1.0 - smoothstep(18.0, 40.0, length(horizonPosition.xz));
            diffuseColor.rgb *= 1.0 - 0.82 * valley * (1.0 - smoothstep(-8.0, 0.0, horizonPosition.y));
          `);
      };
    }
  });
  let firstFrame = true;
  const size = new T.Vector2();
  return {
    resize(width, height) {
      if (!renderer) return;
      const scale = Math.min(window.devicePixelRatio, 2);
      renderer.getSize(size);
      if (size.x === width && size.y === height && scale === renderer.getPixelRatio()) return;
      renderer.setDrawingBufferSize(width, height, scale);
      renderer.domElement.style.width = width + "px";
      renderer.domElement.style.height = height + "px";
    },
    update() {
      updateContacts?.();
      spread(camera.aspect);
      if (!renderer) return;
      if (firstFrame) {
        prepareEffects(scene, camera, renderer);
        firstFrame = false;
      } else renderer.render(scene, camera);
    },
  };
}

const foundry = new WeakMap<T.WebGLRenderer, Map<string, T.Texture["source"]>>();

function shareAtlas(renderer: T.WebGLRenderer, map: T.Texture) {
  if (!/^(steel|brass|leather)_(base|normal|orm)$/.test(map.name)) return;
  let images = foundry.get(renderer);
  if (!images) {
    images = new Map();
    foundry.set(renderer, images);
  }
  const { width, height } = map.image as ImageBitmap;
  const key = map.name + "/" + width + "/" + height;
  const existing = images.get(key);
  if (existing) map.source = existing;
  else images.set(key, map.source);
}

export function prepareModel(scene: T.Group, renderer: T.WebGLRenderer | null) {
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    for (const mat of [o.material].flat()) {
      if (mat instanceof T.MeshBasicMaterial) {
        mat.fog = mat.toneMapped = false;
        mat.alphaToCoverage = mat.alphaTest > 0;
        continue;
      }
      o.castShadow = o.receiveShadow = true;
      if (mat instanceof T.MeshStandardMaterial) {
        if (mat.roughnessMap && mat.roughnessMap === mat.metalnessMap && mat.roughnessMap === mat.aoMap) {
          mat.defines = { ...mat.defines, SHARED_ORM: 1 };
        }
        mat.alphaToCoverage = mat.alphaTest > 0;
        for (const map of [mat.map, mat.normalMap, mat.metalnessMap, mat.roughnessMap, mat.aoMap]) {
          if (!map) continue;
          if (renderer && mat.name.startsWith("Foundry_")) shareAtlas(renderer, map);
          if (map === mat.normalMap && mat.normalMapType === T.TangentSpaceNormalMap &&
              (map.image as ImageBitmap)?.width >= 4096 && map.format === T.RGBAFormat && map.type === T.UnsignedByteType && !map.isRenderTargetTexture) {
            map.format = T.RGFormat;
          }
          if (mat.name === "Lagoon" && map.name === "lagoon_orm") map.format = T.RGFormat;
          map.anisotropy = mat.name === "Footwork" ? anisotropy : Math.min(anisotropy, 4);
        }
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = filterSun(shader.fragmentShader).replace("#include <lights_fragment_maps>", `
            #include <lights_fragment_maps>
            radiance *= mix(1.0, 2.65, metalnessFactor);
            irradiance *= 1.42;
          `).replace("#include <opaque_fragment>", `
            float lightness = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
            float fill = 1.0 - smoothstep(0.002, 0.098, lightness);
            float sky = max(0.0, dot(normal, mat3(viewMatrix) * normalize(vec3(0.54, 0.52, 1.0))));
            outgoingLight += fill * (vec3(0.005, 0.007, 0.01) * (1.0 + 0.74 * sky)
              + (0.14 + 0.49 * sky) * diffuseColor.rgb * (1.0 - metalnessFactor));
            #include <opaque_fragment>
          `);
        };
      }
    }
  });
}
