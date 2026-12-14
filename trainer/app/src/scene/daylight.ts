import * as T from "three";

const sunDirection = new T.Vector3(-7, 9, -6);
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

export function daylight(scene: T.Scene, renderer?: T.WebGLRenderer | null) {
  scene.background = new T.Color(0x96afc7);
  scene.fog = new T.Fog(0x334360, 15, 42);
  const sun = new T.DirectionalLight(0xffe1b9, 4.05);
  sun.position.copy(sunDirection).multiplyScalar(2);
  sun.castShadow = true;
  const yard = sun.shadow;
  yard.mapSize.set(3072, 3072);
  yard.normalBias = 0.015;
  yard.bias = -0.000065;
  Object.assign(yard.camera, { left: -19, right: 19, top: 19, bottom: -19, far: 54 });
  const fill = new T.HemisphereLight(0xbfdcff, 0xffcf9f, 1.65);
  scene.add(sun, fill);
  if (!renderer) {
    scene.environment = yardReflections();
    return;
  }

  yard.autoUpdate = false;
  yard.needsUpdate = true;
  const cube = new T.WebGLCubeRenderTarget(256, { colorSpace: T.LinearSRGBColorSpace });
  const camera = new T.CubeCamera(0.1, 130, cube);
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
  moving.mapSize.set(1536, 1536);
  moving.normalBias = 0.005;
  moving.bias = -0.000048;
  Object.assign(moving.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 17, far: 34 });
  return yard;
}

const groundWidth = 76;

export function groundVisibility(renderer: T.WebGLRenderer, terrain: T.Mesh, shadow: T.DirectionalLightShadow, clay: T.MeshStandardMaterial) {
  const size = 1536;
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
  const detail = new T.WebGLRenderTarget(192, 192, {
    format: T.RGBAFormat,
    depthBuffer: false,
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const prefilter = new T.ShaderMaterial({
    uniforms: {
      surface: { value: clay.map },
      cavity: { value: clay.aoMap },
      sun: { value: sunDirection },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: blur.vertexShader,
    fragmentShader: `
      uniform sampler2D surface, cavity;
      uniform vec3 sun;
      varying vec2 point;
      vec4 clayValue(vec2 offset) {
        vec2 sampleUV = (320.0 + 192.0 * offset) / 3072.0;
        vec3 color = textureLod(surface, sampleUV, 0.0).rgb;
        float grain = log2((dot(color, vec3(0.2126, 0.7152, 0.0722)) + 0.012) / 0.16);
        vec2 uv = (vec2(454.0, 414.0) + 192.0 * offset) / 3072.0;
        vec2 stepToSun = normalize(sun.xz) * (1.8 / 3072.0);
        float crease = smoothstep(0.095, 0.23, 1.0 - textureLod(cavity, uv, 0.36).r);
        float bank = smoothstep(0.095, 0.23, 1.0 - textureLod(cavity, uv + stepToSun, 0.36).r);
        vec2 pore = (vec2(392.0, 382.0) + 192.0 * offset) / 3072.0;
        float hollow = smoothstep(0.041, 0.148, 1.0 - textureLod(cavity, pore, 0.3).r);
        float lit = smoothstep(0.041, 0.148, 1.0 - textureLod(cavity, pore + mat2(0.842, 0.54, -0.54, 0.842) * stepToSun, 0.3).r);
        float scale = log2((dot(textureLod(surface, pore, 0.75).rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.012) / 0.16);
        float plane = log2((dot(textureLod(surface, pore, 2.25).rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.012) / 0.16);
        return vec4(grain * 0.21, 0.40 * bank - 0.48 * crease, (lit - hollow) * 0.265, (scale - plane) * 0.432);
      }
      void main() {
        vec2 a = smoothstep(vec2(2.0 / 3.0), vec2(1.0), point);
        vec2 b = 1.0 - a;
        vec4 lo = mix(clayValue(point), clayValue(point - vec2(1.0, 0.0)), a.x);
        vec4 hi = mix(clayValue(point - vec2(0.0, 1.0)), clayValue(point - 1.0), a.x);
        vec2 power = a * a + b * b;
        vec4 band = mix(lo, hi, a.y) * inversesqrt(power.x * power.y);
        gl_FragColor = 0.5 + band;
      }
    `,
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
