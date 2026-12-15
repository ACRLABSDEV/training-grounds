import { bakeClay } from "./renderClay";
import { AUTHORED_METRES_PER_YARD, METRES_PER_YARD } from "./travel";
import * as T from "three";

export const yardScale = METRES_PER_YARD / AUTHORED_METRES_PER_YARD;
export const movingDepth = { near: 32 * yardScale, far: 176 * yardScale };
export const groundWidth = 136 * yardScale;

const sunDirection = new T.Vector3(-7, 10, -7);
const skyBreak = new T.Vector3(0.54, 0.52, 1).normalize();
const stoneBounce = new T.Vector3(-0.12, -0.42, 1).normalize();

function yardReflections() {
  const width = 256;
  const height = 128;
  const data = new Uint16Array(width * height * 4);
  const ray = new T.Vector3();
  const sun = sunDirection.clone().normalize();
  const radiance = new T.Color();
  const half = T.DataUtils.toHalfFloat;
  for (let j = 0; j < height; j++) {
    const latitude = Math.PI * ((j + 0.5) / height - 0.5);
    const y = Math.sin(latitude);
    const radius = Math.cos(latitude);
    for (let i = 0; i < width; i++) {
      const a = 2 * Math.PI * ((i + 0.5) / width - 0.5);
      ray.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      const fence = 0.055 + 0.043 * Math.cos(6 * a) + 0.008 * Math.sin(144 * a);
      if (y < -0.11) {
        radiance.setRGB(0.43, 0.36, 0.32);
      } else if (y < fence) {
        radiance.setRGB(0.098, 0.062, 0.044);
      } else {
        const haze = Math.exp(-5 * y);
        radiance.setRGB(0.31 + 0.64 * haze, 0.48 + 0.45 * haze, 0.8 + 0.15 * haze);
      }
      const glow = 9 * Math.max(0, ray.dot(sun)) ** 55;
      const cloud = 8 * Math.max(0, ray.dot(skyBreak)) ** 32;
      const bounce = 7.2 * Math.max(0, ray.dot(stoneBounce)) ** 31;
      const index = (j * width + i) * 4;
      data[index] = half(radiance.r + glow + 0.84 * cloud + bounce);
      data[index + 1] = half(radiance.g + 0.74 * glow + 0.95 * cloud + 0.92 * bounce);
      data[index + 2] = half(radiance.b + 0.48 * glow + cloud + 0.76 * bounce);
      data[index + 3] = half(1);
    }
  }
  const map = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType);
  map.mapping = T.EquirectangularReflectionMapping;
  map.colorSpace = T.LinearSRGBColorSpace;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), sunDirection).normalize();
const up = new T.Vector3().crossVectors(sunDirection, right).normalize();

function depthMap(shadow: T.DirectionalLightShadow, size: number) {
  shadow.mapSize.set(size, size);
  shadow.camera.updateProjectionMatrix();
  const depth = new T.DepthTexture(size, size, T.UnsignedIntType);
  depth.compareFunction = T.LessEqualCompare;
  depth.magFilter = depth.minFilter = T.LinearFilter;
  shadow.map = new T.WebGLRenderTarget(size, size, { format: T.RedFormat, depthTexture: depth });
}

export function fitMovingShadow(shadow: T.DirectionalLightShadow, player: T.Vector3, target: T.Vector3) {
  const camera = shadow.camera;
  const heroX = player.dot(right);
  const heroY = player.dot(up) + 1.35 * up.y;
  const bossX = target.dot(right);
  const bossY = target.dot(up) + 1.72 * up.y;
  const width = Math.max(18, 6.4 + Math.abs(heroX - bossX));
  const height = Math.max(18, 6.4 + Math.abs(heroY - bossY));
  const stepX = width / shadow.mapSize.x;
  const stepY = height / shadow.mapSize.y;
  const x = Math.round(0.5 * (heroX + bossX) / stepX) * stepX;
  const y = Math.round(0.5 * (heroY + bossY) / stepY) * stepY;
  if (camera.left === x - width / 2 && camera.top === y + height / 2 &&
      camera.right === x + width / 2 && camera.bottom === y - height / 2) return;
  camera.left = x - width / 2;
  camera.right = x + width / 2;
  camera.top = y + height / 2;
  camera.bottom = y - height / 2;
  camera.updateProjectionMatrix();
}

export function daylight(scene: T.Scene, renderer?: T.WebGLRenderer | null) {
  scene.background = new T.Color(0x96afc7);
  scene.fog = new T.Fog(0x52769b, 15 * yardScale, 42 * yardScale);
  const sun = new T.DirectionalLight(0xffe2bd, 4.1);
  sun.position.copy(sunDirection).multiplyScalar(8 * yardScale);
  sun.castShadow = true;
  const yard = sun.shadow;
  yard.normalBias = 0.036 * yardScale;
  yard.bias = -0.000044;
  const extent = 70 * yardScale;
  Object.assign(yard.camera, {
    left: -extent, right: extent, top: extent, bottom: -extent, near: 4 * yardScale, far: 204 * yardScale,
  });
  const fill = new T.HemisphereLight(0xbfdcff, 0xffcf9f, 1.65);
  scene.add(sun, fill);
  if (!renderer) {
    scene.environment = yardReflections();
    return;
  }

  depthMap(yard, Math.min(renderer.capabilities.maxTextureSize, 3072));
  yard.autoUpdate = false;
  yard.needsUpdate = true;
  const cube = new T.WebGLCubeRenderTarget(256, { colorSpace: T.LinearSRGBColorSpace });
  const camera = new T.CubeCamera(0.1, 340 * yardScale, cube);
  camera.position.set(0, 1.6, 1.15);
  camera.update(renderer, scene);
  const generator = new T.PMREMGenerator(renderer);
  const probe = generator.fromCubemap(cube.texture);
  cube.dispose();
  generator.dispose();
  scene.environment = probe.texture;
  scene.environmentIntensity = 1.2;
  fill.intensity = 1.36;

  const moving = yard.clone();
  sun.shadow = moving;
  moving.autoUpdate = true;
  moving.intensity = 0.93;
  moving.normalBias = 0.011;
  moving.bias = -0.000013 / yardScale;
  Object.assign(moving.camera, { left: -5, right: 5, top: 5, bottom: -5, ...movingDepth });
  depthMap(moving, 1024);
  return { yard, moving };
}

export function groundVisibility(renderer: T.WebGLRenderer, terrain: T.Mesh, shadow: T.DirectionalLightShadow) {
  const size = 2048;
  const mask = new T.WebGLRenderTarget(size, size, {
    format: T.RedFormat,
    depthBuffer: false,
    stencilBuffer: false,
  });
  const temp = mask.clone();
  const scene = new T.Scene();
  const camera = new T.Camera();
  const project = new T.ShaderMaterial({
    uniforms: {
      lightMatrix: { value: shadow.matrix },
      depth: { value: shadow.map!.depthTexture },
      bias: { value: shadow.bias },
      normalBias: { value: shadow.normalBias },
      width: { value: groundWidth },
    },
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      uniform mat4 lightMatrix;
      uniform float normalBias, width;
      varying vec3 coord;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        coord = (lightMatrix * (world + vec4(0.0, normalBias, 0.0, 0.0))).xyz;
        gl_Position = vec4(world.xz * (2.0 / width), 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform highp sampler2DShadow depth;
      uniform float bias;
      varying vec3 coord;
      void main() {
        float shadow = texture(depth, coord + vec3(0.0, 0.0, bias));
        vec2 edge = abs(coord.xy - 0.5);
        float fade = smoothstep(0.47, 0.5, max(edge.x, edge.y));
        gl_FragColor = vec4(mix(shadow, 1.0, fade));
      }
    `,
  });
  const floor = new T.Mesh(terrain.geometry, project);
  floor.matrixAutoUpdate = false;
  floor.matrix.copy(terrain.matrixWorld);
  floor.frustumCulled = false;
  const input = { value: mask.texture };
  const step = new T.Vector2();
  const blur = new T.ShaderMaterial({
    uniforms: { source: input, stride: { value: step } },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 point;
      void main() {
        point = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D source;
      uniform vec2 stride;
      varying vec2 point;
      void main() {
        vec2 a = 1.384615 * stride;
        vec2 b = 3.230769 * stride;
        gl_FragColor = texture2D(source, point) * 0.227027
          + (texture2D(source, point + a) + texture2D(source, point - a)) * 0.316216
          + (texture2D(source, point + b) + texture2D(source, point - b)) * 0.070270;
      }
    `,
  });
  const detail = new T.WebGLRenderTarget(768, 768, {
    format: T.RGBAFormat,
    depthBuffer: false,
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const prefilter = new T.ShaderMaterial({
    uniforms: { sun: { value: sunDirection } },
    depthTest: false,
    depthWrite: false,
    vertexShader: blur.vertexShader,
    fragmentShader: bakeClay,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  try {
    scene.add(floor);
    renderer.setRenderTarget(mask);
    renderer.render(scene, camera);
    scene.remove(floor);
    scene.add(quad);
    step.set(1 / size, 0);
    renderer.setRenderTarget(temp);
    renderer.render(scene, camera);
    input.value = temp.texture;
    step.set(0, 1 / size);
    renderer.setRenderTarget(mask);
    renderer.render(scene, camera);
    quad.material = prefilter;
    renderer.setRenderTarget(detail);
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(previous);
    temp.dispose();
    quad.geometry.dispose();
    project.dispose();
    blur.dispose();
    prefilter.dispose();
  }
  return { map: mask.texture, width: groundWidth, detail: detail.texture };
}
