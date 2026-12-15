import * as T from "three";
import type { AssetKey, RenderModule, RenderSetup, WarriorModule } from "../../../contracts/scene";
import { daylight, fitMovingShadow, groundVisibility, yardScale } from "./daylight";
import { claySurface } from "./renderClay";
import { includeTextures } from "./stats";

type YardLight = { shadow: T.DirectionalLightShadow; braziers?: T.Vector3[] };
const yardLights = new WeakMap<T.WebGLRenderer, YardLight>();

const brazierVertex = `
  uniform vec3 braziers[2];
  varying float firelight;
  float hearth(vec3 point, vec3 facing) {
    vec3 flame = point.x < 0.0 ? braziers[0] : braziers[1];
    vec3 ray = flame - point / ${yardScale.toFixed(10)};
    float lit = max(0.0, dot(normalize(ray), facing));
    return (.21 + .79 * lit) * exp2(-.091 * dot(ray,ray));
  }
`;

const brazierLight = `firelight * (vec3(.097,.016,.001) + diffuseColor.rgb * vec3(3.76,1.04,.105))`;

export const contextAttributes: WebGLContextAttributes = {
  alpha: false,
  antialias: true,
  powerPreference: "high-performance",
};

function sampleCoveredPixels(shader: T.WebGLProgramParametersWithUniforms) {
  for (const attribute of ["normal", "uv", "color"] as const) {
    const vertex = `${attribute}_pars_vertex` as const;
    const fragment = `${attribute}_pars_fragment` as const;
    shader.vertexShader = shader.vertexShader.replace(`#include <${vertex}>`,
      T.ShaderChunk[vertex].replaceAll("varying ", "centroid varying "));
    shader.fragmentShader = shader.fragmentShader.replace(`#include <${fragment}>`,
      T.ShaderChunk[fragment].replaceAll("varying ", "centroid varying "));
  }
}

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
    #ifdef GROUND
      float castShade = 0.0;
    #endif
    float filteredSun(highp sampler2DShadow depth, vec2 size, float strength, float bias,
                      float radius, vec4 coord) {
      vec3 p = coord.xyz / coord.w;
      if (any(greaterThan(abs(p - 0.5), vec3(0.5)))) return 1.0;
      float z = p.z + bias;
      vec2 f = fract(p.xy * size - 0.5);
      vec2 center = p.xy - f / size;
      #ifdef GROUND
        vec2 actor = yardPosition.xz - player.xz;
        vec2 dummy = yardPosition.xz - plinth.xz;
        vec2 a = actor - vec2(1.1 + 0.7 * player.y);
        vec2 b = dummy - vec2(1.12);
        if (min(dot(a, a), dot(b, b)) > 12.25) return 1.0;
        float reach = min(dot(actor, actor), dot(dummy, dummy));
        float spread = smoothstep(0.04, 4.6, reach);
        float outer = mix(0.14, 2.1, spread);
        vec2 left = (3.0 + outer) - 3.0 * f;
        vec2 right = outer + 3.0 * f;
        vec2 lo = center + ((3.0 - (3.0 - outer) * f) / left - 2.0) / size;
        vec2 mid = center + (3.0 + f) / (7.0 * size);
        vec2 hi = center + (2.0 + outer * f / right) / size;
        float coverage = left.y * (left.x * texture(depth, vec3(lo, z))
          + 7.0 * texture(depth, vec3(mid.x, lo.y, z)) + right.x * texture(depth, vec3(hi.x, lo.y, z)))
          + 7.0 * (left.x * texture(depth, vec3(lo.x, mid.y, z))
          + 7.0 * texture(depth, vec3(mid, z)) + right.x * texture(depth, vec3(hi.x, mid.y, z)))
          + right.y * (left.x * texture(depth, vec3(lo.x, hi.y, z))
          + 7.0 * texture(depth, vec3(mid.x, hi.y, z)) + right.x * texture(depth, vec3(hi, z)));
        float weight = 10.0 + 2.0 * outer;
        castShade = (1.0 - coverage / (weight * weight)) * strength;
        return 1.0 - castShade * (1.0 - 0.23 * spread);
      #else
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
      #endif
    }
  `).replace("#include <lights_fragment_begin>", `
    #define getShadow filteredSun
    #include <lights_fragment_begin>
    #undef getShadow
  `);
}

export function soleContact(warrior: Pick<WarriorModule, "bones" | "root">, side: "l" | "r") {
  const ankle = warrior.bones.get("foot_" + side) ?? warrior.bones.get("boot_" + side);
  const toes = warrior.bones.get("toes_" + side);
  const heel = new T.Vector3();
  const toe = new T.Vector3();
  const segment = new T.Vector4();
  const contact = new T.Vector2();
  return {
    segment, contact,
    update() {
      if (!ankle || !warrior.root.visible) return contact.set(0, 0);
      ankle.getWorldPosition(heel);
      if (toes) {
        toes.getWorldPosition(toe);
        toe.x += (toe.x - heel.x) * 0.46;
        toe.z += (toe.z - heel.z) * 0.46;
      } else {
        warrior.root.getWorldDirection(toe).multiplyScalar(0.22).add(heel);
      }
      segment.set(heel.x, heel.z, toe.x, toe.z);
      return contact.set(
        1 - T.MathUtils.smoothstep(heel.y - (toes ? 0.148 : 0.12), 0, 0.25),
        1 - T.MathUtils.smoothstep(toe.y - (toes ? 0.069 : 0.12), 0, 0.25),
      );
    },
  };
}

function lightYard({ environment, warrior, target, renderer, scene }: RenderSetup, shadow: T.DirectionalLightShadow) {
  const braziers = environment.yard.userData.braziers;
  const left = soleContact(warrior, "l");
  const right = soleContact(warrior, "r");
  const plinthContact = { value: 0 };
  const bodyContact = { value: 0 };
  const wheel = target.root.getObjectByName("Roller");
  const roller = new T.Vector3();
  const rollerContact = new T.Vector3();
  const materials = new Set<T.MeshStandardMaterial>();
  let mask: ReturnType<typeof groundVisibility> | undefined;
  environment.yard.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    mesh.castShadow = false;
    if (mesh.material instanceof T.MeshStandardMaterial) {
      if (mesh.name === "Perimeter") {
        const timber = mesh.material.clone();
        timber.defines = { ...mesh.material.defines, RAILS: 1 };
        timber.normalScale.multiplyScalar(0.47);
        mesh.material = timber;
      } else if (mesh.material.alphaTest > 0 && (mesh.name.startsWith("Boughs") || mesh.name.startsWith("Tumbled"))) {
        const foliage = mesh.material.clone();
        foliage.defines = { ...mesh.material.defines, NEEDLES: 1 };
        mesh.material = foliage;
      }
    }
    for (const mat of [mesh.material].flat()) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue;
      materials.add(mat);
      if (renderer && mat.name === "Footwork" && mat.normalMap && mat.aoMap && mat.map) {
        mask = groundVisibility(renderer, mesh, shadow);
        mat.defines = { ...mat.defines, GROUND: 1 };
      }
    }
  });
  includeTextures(scene, shadow.map?.texture, shadow.map?.depthTexture, mask?.map, mask?.detail);
  for (const mat of materials) {
    if (braziers) mat.defines = { ...mat.defines, BRAZIERS: 1 };
    if (mat.name === "Joinery" && !mat.defines?.NEEDLES) {
      mat.alphaTest = 0;
      mat.alphaToCoverage = false;
    }
    mat.needsUpdate = true;
    mat.onBeforeCompile = (shader) => {
      if (mat.name !== "Footwork") sampleCoveredPixels(shader);
      Object.assign(shader.uniforms, {
        yardDepth: { value: shadow.map!.depthTexture },
        yardShade: { value: mask?.map },
        clayDetail: { value: mask?.detail },
        yardWidth: { value: mask?.width },
        yardMatrix: { value: shadow.matrix },
        braziers: { value: braziers },
        soleLeft: { value: left.segment },
        soleRight: { value: right.segment },
        leftContact: { value: left.contact },
        rightContact: { value: right.contact },
        rollerContact: { value: rollerContact },
        plinthContact,
        bodyContact,
        plinth: { value: target.root.position },
        player: { value: warrior.root.position },
      });
      shader.vertexShader = `
        varying vec3 yardPosition;
        varying vec3 yardShadow;
        uniform mat4 yardMatrix;
        #ifdef BRAZIERS
          ${brazierVertex}
        #endif
      ` + shader.vertexShader.replace("#include <shadowmap_vertex>", `
        #include <shadowmap_vertex>
        yardPosition = worldPosition.xyz;
        #ifdef BRAZIERS
          firelight = hearth(yardPosition, shadowWorldNormal);
        #endif
        yardShadow = (yardMatrix * vec4(yardPosition + shadowWorldNormal * ${shadow.normalBias}, 1.0)).xyz;
      `);
      shader.fragmentShader = `
        varying vec3 yardPosition;
        varying vec3 yardShadow;
        #ifdef BRAZIERS
          varying float firelight;
        #endif
        uniform highp sampler2DShadow yardDepth;
        uniform sampler2D yardShade, clayDetail;
        uniform float yardWidth;
        uniform vec4 soleLeft, soleRight;
        uniform vec3 plinth, player, rollerContact;
        uniform vec2 leftContact, rightContact;
        uniform float plinthContact, bodyContact;
        float sole(vec2 p, vec4 line, vec2 contact) {
          vec2 relative = p - line.xy;
          vec2 axis = line.zw - line.xy;
          float t = clamp(dot(relative, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
          vec2 delta = relative - t * axis;
          return mix(contact.x, contact.y, t) * exp2(-24.0 * dot(delta, delta));
        }
        float occlusion(vec2 p) {
          vec2 base = abs(p - plinth.xz);
          vec2 arm = abs(vec2(base.x + base.y, base.x - base.y)) * 0.707107;
          float crossbar = length(max(arm - vec2(1.034, 0.1375), 0.0));
          float footings = min(crossbar, length(base) - 0.51);
          float block = plinthContact * (1.0 - smoothstep(0.0, 0.43, footings));
          block += rollerContact.z * (1.0 - smoothstep(0.06, 0.264, length(p - rollerContact.xy)));
          block += sole(p, soleLeft, leftContact) + sole(p, soleRight, rightContact);
          vec2 under = p - player.xz;
          float ambient = bodyContact * exp2(-1.87 * dot(under, under));
          return 1.0 - min(0.89, 0.75 * block + 0.36 * ambient);
        }
      ` + filterSun(shader.fragmentShader).replace("#include <alphatest_fragment>", `
        #ifdef NEEDLES
          diffuseColor.a = smoothstep(0.14, 0.76, diffuseColor.a);
          if (diffuseColor.a < 0.07) discard;
        #else
          #include <alphatest_fragment>
        #endif
      `).replace("#include <color_fragment>", `
        float rangeToPlayer = length(yardPosition.xz - player.xz);
        float yardDistance = rangeToPlayer / ${yardScale.toFixed(10)};
        #ifdef GROUND
          float radius = length(yardPosition.xz) / ${yardScale.toFixed(10)};
          ${claySurface}
        #endif
        #include <color_fragment>
      `).replace("#include <opaque_fragment>", `
        #ifdef GROUND
          vec2 shadeUV = yardPosition.xz / yardWidth;
          float shade = texture2D(yardShade, shadeUV + 0.5).r;
          shade = mix(shade, 1.0, smoothstep(0.47, 0.5, max(abs(shadeUV.x), abs(shadeUV.y))));
          outgoingLight -= (1.0 - shade) * (0.96 * reflectedLight.directDiffuse + reflectedLight.directSpecular);
          outgoingLight *= mix(vec3(0.73, 0.84, 1.03), vec3(1.0), shade);
          outgoingLight *= mix(vec3(1.03, 0.98, 0.97), vec3(0.93, 0.86, 0.84), apron);
          outgoingLight *= mix(vec3(1.0), vec3(0.77, 0.84, 0.98), smoothstep(8.0, 27.0, radius));
          outgoingLight += castShade * diffuseColor.rgb * vec3(0.004, 0.017, 0.057);
          float floorLuma = dot(outgoingLight, luma);
          outgoingLight += vec3(0.009, 0.013, 0.019) * (1.0 - smoothstep(0.0, 0.075, floorLuma)) * apron;
          float bank = smoothstep(26.0, 30.0, radius) * smoothstep(.0, 1.5, yardPosition.y);
          float incline = dot(nonPerturbedNormal, viewMatrix[1].xyz);
          float moss = smoothstep(.52,.91,incline + .42*fine.r + .18*stone);
          vec3 bounce = mix(vec3(.036,.028,.022),vec3(.021,.038,.009),moss);
          outgoingLight += bank * (.69 + .31*shade) * (bounce * (.86 + .79*fine.r + .32*stone) + .39*diffuseColor.rgb);
          if (min(length(yardPosition.xz - plinth.xz), rangeToPlayer) < 2.5 && abs(yardPosition.y) < 0.05) {
            outgoingLight *= occlusion(yardPosition.xz);
          }
        #else
          float shade = filteredSun(yardDepth, vec2(${shadow.mapSize.x}.0), 1.0, ${shadow.bias}, 1.0, vec4(yardShadow, 1.0));
          float edge = max(abs(yardShadow.x - 0.5), abs(yardShadow.y - 0.5));
          shade = mix(shade, 1.0, smoothstep(0.47, 0.5, edge));
          outgoingLight -= (1.0 - shade) * (0.82 * reflectedLight.directDiffuse + reflectedLight.directSpecular);
          float depth = smoothstep(7.0, 35.0, yardDistance);
          outgoingLight *= mix(vec3(1.06, 1.01, 0.99), vec3(0.93, 0.96, 1.05), depth);
          float y = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
          outgoingLight = max(vec3(0.0), mix(vec3(y), outgoingLight, 1.18 - 0.17 * depth));
          #ifdef RAILS
            float thin = smoothstep(12.0, 44.0, vViewPosition.z);
            float silhouette = 1.0 - smoothstep(0.14, 0.68, abs(dot(nonPerturbedNormal, geometryViewDir)));
            outgoingLight = mix(outgoingLight, diffuseColor.rgb * vec3(0.64, 0.58, 0.57), thin * (0.17 + 0.51 * silhouette));
          #endif
          outgoingLight *= mix(1.0, 0.78, smoothstep(34.0, 67.0, yardDistance));
          outgoingLight += vec3(0.015, 0.020, 0.028) * (1.0 - smoothstep(0.0, 0.082, y)) * (1.0 - 0.19 * depth);
        #endif
        #ifdef BRAZIERS
          outgoingLight += ${brazierLight};
        #endif
        #include <opaque_fragment>
      `).replace("#include <fog_fragment>", `
        #if defined(USE_FOG) && !defined(FOG_EXP2)
          float fog = 0.13 * smoothstep(12.0, 42.0, yardDistance)
            + 0.37 * smoothstep(35.0, 96.0, yardDistance);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fog);
        #else
          #include <fog_fragment>
        #endif
      `);
    };
  }
  return () => {
    left.update();
    right.update();
    bodyContact.value = warrior.root.visible ? 1 - T.MathUtils.smoothstep(warrior.root.position.y, 0, 1.6) : 0;
    plinthContact.value = target.root.visible ? 1 - T.MathUtils.smoothstep(target.root.position.y, 0, 0.26) : 0;
    if (wheel && plinthContact.value > 0 && wheel.parent?.parent?.visible) {
      wheel.getWorldPosition(roller);
      rollerContact.set(roller.x, roller.z, 1 - T.MathUtils.smoothstep(roller.y - 0.174, 0, 0.17));
    } else rollerContact.z = 0;
  };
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
  const updateContacts = shadow && lightYard(setup, shadow.yard);
  if (renderer && shadow) yardLights.set(renderer, { shadow: shadow.yard, braziers: environment.yard.userData.braziers });
  environment.horizon?.traverse((mesh) => {
    if (mesh instanceof T.Mesh && mesh.material instanceof T.MeshBasicMaterial) {
      mesh.material.color.multiplyScalar(0.53);
      if (mesh.material.map && mesh.material.alphaTest > 0) {
        mesh.material.alphaToCoverage = false;
        mesh.material.blending = T.CustomBlending;
        mesh.material.blendSrcAlpha = T.OneFactor;
        mesh.material.blendDstAlpha = T.OneMinusSrcAlphaFactor;
      }
      mesh.material.needsUpdate = true;
      mesh.material.onBeforeCompile = (shader) => {
        shader.vertexShader = "varying vec3 horizonPosition;\n" +
          shader.vertexShader.replace("#include <project_vertex>", `
            #include <project_vertex>
            horizonPosition = (modelMatrix * vec4(transformed, 1.0)).xyz / ${yardScale.toFixed(10)};
          `);
        shader.fragmentShader = "varying vec3 horizonPosition;\n" +
          shader.fragmentShader.replace("#include <alphatest_fragment>", `
            #ifdef USE_ALPHATEST
              if (diffuseColor.a < 0.002) discard;
            #endif
          `).replace("#include <opaque_fragment>", "gl_FragColor = vec4(outgoingLight, diffuseColor.a);")
          .replace("#include <map_fragment>", `
            #include <map_fragment>
            float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = max(vec3(0.0), mix(vec3(light), diffuseColor.rgb, 1.29)) * vec3(0.94, 1.0, 1.08);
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
      if (shadow) fitMovingShadow(shadow.moving, warrior.root.position, target.root.position);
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

export function prepareModel(scene: T.Group, renderer: T.WebGLRenderer | null, key?: AssetKey) {
  const player = key?.startsWith("warrior") || key === "weapons";
  const opponent = key === "target" || key === "dummy_boss";
  const packNormalsFrom = player || opponent ? 2048 : 4096;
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
        if (player || opponent) {
          mat.fog = false;
          mat.defines = { ...mat.defines, [player ? "PLAYER_SURFACE" : "TARGET_SURFACE"]: 1 };
        }
        if (mat.roughnessMap && mat.roughnessMap === mat.metalnessMap && mat.roughnessMap === mat.aoMap) {
          mat.defines = { ...mat.defines, SHARED_ORM: 1 };
        }
        mat.alphaToCoverage = mat.alphaTest > 0;
        for (const map of [mat.map, mat.normalMap, mat.metalnessMap, mat.roughnessMap, mat.aoMap]) {
          if (!map) continue;
          const bitmap = map.image as ImageBitmap | null;
          if (map === mat.normalMap && mat.normalMapType === T.TangentSpaceNormalMap &&
              bitmap && bitmap.width >= packNormalsFrom && !("data" in bitmap) &&
              map.format === T.RGBAFormat && map.type === T.UnsignedByteType && !map.isRenderTargetTexture) {
            map.format = T.RGFormat;
          }
          if (mat.name === "Lagoon" && map.name === "lagoon_orm") map.format = T.RGFormat;
          map.anisotropy = mat.name === "Footwork" ? anisotropy : Math.min(anisotropy, 4);
        }
        mat.onBeforeCompile = (shader) => {
          if (player || opponent) sampleCoveredPixels(shader);
          const yard = renderer && (player || opponent) ? yardLights.get(renderer) : undefined;
          const shadow = yard?.shadow;
          const fires = player && yard?.braziers;
          if (shadow) {
            if (fires) shader.uniforms.braziers = { value: fires };
            shader.uniforms.shelterMap = { value: shadow.map!.depthTexture };
            shader.uniforms.shelterMatrix = { value: shadow.matrix };
            shader.vertexShader = `
              uniform mat4 shelterMatrix;
              varying vec3 shelterPosition;
              ${fires ? brazierVertex : ""}
            ` + shader.vertexShader.replace("#include <shadowmap_vertex>", `
              #include <shadowmap_vertex>
              shelterPosition = (shelterMatrix * worldPosition).xyz;
              ${fires ? "firelight = hearth(worldPosition.xyz, shadowWorldNormal);" : ""}
            `);
            shader.fragmentShader = `
              uniform highp sampler2DShadow shelterMap;
              varying vec3 shelterPosition;
              ${fires ? "varying float firelight;" : ""}
            ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
              float sunlit = filteredSun(shelterMap, vec2(${shadow.mapSize.x}.0), 1.0, ${shadow.bias}, 1.0, vec4(shelterPosition, 1.0));
              #ifdef PLAYER_SURFACE
                outgoingLight -= (1.0 - sunlit) * (0.96 * reflectedLight.directDiffuse + reflectedLight.directSpecular);
              #else
                outgoingLight -= (1.0 - sunlit) * (0.46 * reflectedLight.directDiffuse + 0.80 * reflectedLight.directSpecular);
              #endif
              #include <opaque_fragment>
            `);
          }
          shader.fragmentShader = filterSun(shader.fragmentShader).replace("#include <lights_physical_fragment>", `
            #include <lights_physical_fragment>
            #ifdef PLAYER_SURFACE
              float playDistance = smoothstep(4.0, 14.0, vViewPosition.z);
              material.roughness = max(material.roughness, 0.52 * playDistance);
              material.specularF90 *= 1.0 - 0.84 * playDistance;
            #endif
          `).replace("#include <lights_fragment_maps>", `
            #include <lights_fragment_maps>
            radiance *= mix(1.0, 2.65, metalnessFactor);
            irradiance *= 1.42;
          `).replace("#include <opaque_fragment>", `
            float lightness = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
            float fill = 1.0 - smoothstep(0.002, 0.098, lightness);
            float sky = max(0.0, dot(normal, mat3(viewMatrix) * normalize(vec3(0.54, 0.52, 1.0))));
            outgoingLight += fill * (vec3(0.005, 0.007, 0.01) * (1.0 + 0.74 * sky)
              + (0.14 + 0.49 * sky) * diffuseColor.rgb * (1.0 - metalnessFactor));
            #if defined(PLAYER_SURFACE) || defined(TARGET_SURFACE)
              float elevation = dot(nonPerturbedNormal, viewMatrix[1].xyz);
              #ifdef PLAYER_SURFACE
                ${shadow ? "" : "float sunlit = 1.0;"}
                float crest = smoothstep(-0.31, 0.76, elevation);
                float reflector = dot(reflect(-geometryViewDir, nonPerturbedNormal), viewMatrix[1].xyz);
                vec3 metalSky = mix(vec3(0.27, 0.18, 0.13), vec3(0.38, 0.57, 0.79),
                  smoothstep(-0.15, 0.52, reflector));
                vec3 tint = sqrt(diffuseColor.rgb);
                vec3 skyKey = (0.46 + 0.54 * sky) * mix(diffuseColor.rgb, tint, 0.21) * vec3(0.65, 0.77, 0.85);
                vec3 reflected = tint * metalSky;
                outgoingLight += mix(skyKey, reflected, metalnessFactor) * (0.42 + 0.58 * crest) * fill;
                float value = dot(outgoingLight, vec3(.2126,.7152,.0722));
                vec3 shade = mix(outgoingLight, vec3(value), .19) * vec3(.46,.54,.66);
                outgoingLight = mix(shade, outgoingLight, sunlit);
                vec3 bounce = mix(vec3(.056,.074,.121), vec3(.54,.32,.16), sunlit);
                outgoingLight += diffuseColor.rgb * bounce * (.66 + .34*sky);
                #if NUM_DIR_LIGHTS > 0
                  float facing = max(0., dot(nonPerturbedNormal, directionalLights[0].direction));
                  outgoingLight += sunlit * facing * vec3(.41,.24,.106) * mix(diffuseColor.rgb,tint,.32);
                #endif
                ${fires ? `outgoingLight += ${brazierLight};` : ""}
              #else
                float grazing = 1.0 - smoothstep(0.08, 0.63, dot(nonPerturbedNormal, geometryViewDir));
                float bounce = 0.65 + 0.35 * elevation;
                float sheen = grazing * bounce * (1.0 - smoothstep(0.09, 0.46, lightness));
                outgoingLight += vec3(0.18, 0.094, 0.038) * sheen;
                outgoingLight += diffuseColor.rgb * vec3(0.44, 0.33, 0.25) * sky * bounce;
              #endif
            #endif
            #include <opaque_fragment>
          `);
        };
      }
    }
  });
}
