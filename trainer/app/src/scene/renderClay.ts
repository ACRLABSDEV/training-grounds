import { METRES_PER_YARD } from "./travel";

export const bakeClay = `
  uniform vec3 sun;
  varying vec2 point;
  vec3 seed(vec2 grid, float count) {
    uvec2 id = uvec2(mod(grid, count));
    uvec3 n = id.x * uvec3(2891336453u, 747796405u, 2508086783u)
            + id.y * uvec3(277803737u, 2325203497u, 954713173u) + 3904223u;
    n = (n ^ (n >> 16u)) * 2246822507u;
    n = (n ^ (n >> 13u)) * 3266489909u;
    return vec3(n ^ (n >> 16u)) * (1.0 / 4294967296.0);
  }
  vec3 strata(vec2 p, float count) {
    vec2 grid = floor(p * count);
    vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p * count));
    return mix(mix(seed(grid, count), seed(grid + vec2(1, 0), count), t.x),
               mix(seed(grid + vec2(0, 1), count), seed(grid + 1.0, count), t.x), t.y) - 0.5;
  }
  vec3 chips(vec2 p, float count) {
    vec2 grid = floor(p * count);
    vec2 a = fract(p * count);
    vec2 near = vec2(5.0);
    float tone = 0.0;
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        vec2 cell = vec2(i, j);
        vec3 s = seed(grid + cell, count);
        vec2 d = cell + s.xy * 0.88 + 0.06 - a;
        float r = dot(d, d);
        if (r < near.x) tone = s.z;
        near = vec2(min(r, near.x), min(near.y, max(r, near.x)));
      }
    }
    vec2 dist = sqrt(near);
    return vec3(dist.y - dist.x, dist.x, tone);
  }
  vec3 field(vec2 p) {
    vec3 banks = strata(p, 5.0);
    vec3 ripple = strata(p, 19.0);
    vec3 grit = strata(p, 107.0);
    vec2 uv = p + banks.xy * 0.032 + ripple.xy * 0.012 + grit.xy * 0.0036;
    vec3 clod = chips(uv, 13.0);
    float crack = smoothstep(0.008, 0.082, clod.x + 0.068 * grit.z);
    float plate = mix(0.24, 1.0, crack) + 0.42 * (clod.z - 0.5) - 0.25 * clod.y;
    vec3 cobble = chips(uv + grit.yz * 0.0026, 69.0);
    float chip = 1.0 - smoothstep(0.09, 0.54, cobble.y + 0.13 * grit.z);
    chip *= smoothstep(0.0, 0.21, cobble.x) * (0.36 + 0.88 * cobble.z);
    float dust = strata(p + ripple.yz * 0.013, 338.0).r;
    return vec3(plate, chip, dust + grit.x * 0.39);
  }
  float gravel(vec2 p, vec2 light, float soil) {
    vec2 cell = floor(p * 24.0);
    vec3 grain = seed(cell, 24.0);
    vec3 edge = seed(cell + 7.0, 24.0);
    vec2 delta = fract(p * 24.0) - 0.5 - 0.31 * (grain.xy - 0.5);
    vec2 axis = vec2(cos(6.283 * edge.x), sin(6.283 * edge.x));
    vec2 d = mat2(axis, vec2(-axis.y, axis.x)) * delta;
    d.y *= 1.0 + 0.81 * edge.y;
    float facet = max(max(abs(d.x), abs(d.y)), abs(d.x + d.y) * 0.72);
    float size = 0.081 + grain.z * 0.114;
    float contour = (0.52 * facet + 0.48 * length(d)) / size;
    float stone = 1.0 - smoothstep(0.86, 1.06, contour);
    float side = dot(delta, light) / size;
    float bevel = smoothstep(0.42, 0.93, contour);
    float tint = 0.56 * (edge.z - 0.46) + (0.19 + 0.52 * bevel) * side;
    float shade = 1.0 - smoothstep(0.76, 1.39, contour + 0.19 * side);
    return mix(-0.45 * shade, tint, stone) * smoothstep(0.45, 0.74, grain.z + 0.34 * soil);
  }
  float blades(vec2 p, vec2 light) {
    const float count = 29.0;
    vec2 grid = floor(p * count);
    vec2 local = fract(p * count);
    float turf = 0.0;
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        vec2 cell = vec2(i, j);
        vec3 grain = seed(grid + cell, count);
        vec2 d = local - cell - 0.17 - 0.66 * grain.xy;
        float turn = 6.283 * grain.z;
        vec2 along = vec2(cos(turn), sin(turn));
        vec2 across = vec2(-along.y, along.x);
        vec2 at = vec2(dot(d, across), dot(d, along));
        vec2 sunward = vec2(dot(light, across), dot(light, along));
        for (int k = -2; k <= 2; k++) {
          float blade = float(k);
          vec3 variation = fract(grain.yzx * (3.72 + blade) + grain.zxy * blade * 4.13);
          float size = .48 + .51 * variation.x;
          float v = (at.y + .13 + .43 * variation.y) / size;
          float lean = .174 * blade + (variation.z - .5) * (.18 + v*v*.77);
          float u = (at.x - lean) / (.114 - .081 * clamp(v, 0.0, 1.0));
          float mask = smoothstep(0.0, 0.24, v) * (1.0 - smoothstep(0.89, 1.0, v));
          float glint = 0.92 * v + 0.21 * u * sunward.x + 0.16 * sunward.y + 0.1 * grain.y;
          float edge = 1.0 - smoothstep(0.58, 1.07, abs(u));
          turf += mask * (edge * glint - 0.27 * (1.0 - smoothstep(0.84, 1.68, abs(u))));
        }
      }
    }
    return turf;
  }
  void main() {
    vec2 light = normalize(sun.xz) / 768.0;
    vec3 a = field(point);
    vec3 b = field(point + light * 1.8);
    vec3 slope = a - b;
    float soil = strata(point, 6.0).x + 0.42 * strata(point, 12.0).z + 0.25 * strata(point, 31.0).y;
    float fleck = gravel(point, normalize(sun.xz), soil);
    float grass = blades(point, normalize(sun.xz)) + 0.37 * slope.y + 0.15 * a.z;
    gl_FragColor = vec4(0.5 + 0.74 * soil, 0.5 + 0.81 * slope.x + 0.34 * (a.x - 0.79),
                        0.5 + 0.73 * slope.y + 0.21 * (a.y - 0.2) + fleck + 0.18 * slope.z, 0.46 + grass);
  }
`;

export const claySurface = `
  float apron = smoothstep(2.8, 6.7, radius);
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec2 land = yardPosition.xz;
  vec2 q = land * 0.173 + 0.021 * sin(land.yx * vec2(1.26, 1.04));
  vec4 fine = texture2D(clayDetail, q, -0.33) - 0.5;
  float bed = clamp(2.0 * (dot(diffuseColor.rgb, luma) - 0.194), -0.29, 0.29);
  float grit = smoothstep(-0.22, 0.18, 0.72 * fine.r - 0.52 * bed);
  float seam = fine.g * (1.24 - 0.64 * grit);
  float stone = fine.b * (0.84 + 0.47 * grit);
  float turf = smoothstep(-0.028, 0.025, diffuseColor.g - 0.87 * diffuseColor.r);
  float relief = clamp(seam + stone, -0.59, 0.65);
  vec3 earth = vec3((0.78 + 0.29 * apron) * relief);
  vec3 leaf = vec3(2.39, 2.13, 1.58) * fine.a + 0.41 * stone;
  diffuseColor.rgb *= max(vec3(0.29), 1.0 + 0.19 * fine.r + mix(earth, leaf, turf));
  float wear = length(land) - ${(5 * METRES_PER_YARD).toFixed(6)};
  float footprint = max(fwidth(wear), 0.005);
  wear += 0.047 * bed + 0.041 * fine.r;
  float groove = 1.0 - smoothstep(0.036, 0.086 + 0.43 * footprint, abs(wear));
  float lip = 1.0 - smoothstep(0.021, 0.072 + 0.43 * footprint, abs(wear - 0.107));
  float worn = clamp(0.64 + 1.33 * bed + 0.89 * fine.r, 0.09, 1.0) * min(1.0, 0.13 / footprint);
  diffuseColor.rgb *= 1.0 + worn * (lip * vec3(0.22, 0.20, 0.17) - groove * 0.34);
`;
