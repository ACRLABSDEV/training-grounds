import * as T from "three";
import type { EnvironmentModule, EnvironmentSetup } from "../../../contracts/scene";
import { AUTHORED_METRES_PER_YARD, METRES_PER_YARD } from "./travel";

type Wind = (time: number, gust: number) => void;

const wheelSpeed = 0.184;

function weathering(material: T.Material, clock: T.IUniform<number>, wheel: T.Vector2) {
  const original = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + "/tarn";
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer);
    shader.uniforms.tarnTime = clock;
    shader.uniforms.mill = { value: wheel };
    shader.vertexShader = "uniform float tarnTime; varying vec3 tarnWeather;\n" +
      shader.vertexShader.replace("#include <uv_vertex>", `
        #include <uv_vertex>
        float flow = smoothstep(0., .19, min(vMapUv.x, 1.-vMapUv.x));
        float band = 1.0 - vMapUv.y;
        if (band < .344) {
          float vapor = flow * smoothstep(-3., 13., position.y);
          vMapUv.x += vapor * (.034 * sin(.061*tarnTime) + .004 * sin(.13*tarnTime+position.y*.14));
        }
        tarnWeather = vec3(position.xz, band);
      `);
    shader.fragmentShader = "uniform float tarnTime; uniform vec2 mill; varying vec3 tarnWeather;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec2 p = tarnWeather.xy;
        if (tarnWeather.z > .344 && tarnWeather.z < .83) {
          float patchiness = sin(dot(p,vec2(.084,.044)) - tarnTime*.16);
          patchiness += .62*sin(dot(p,vec2(.15,-.091)) - tarnTime*.23);
          diffuseColor.rgb *= .79+.21*smoothstep(-.72,.67,patchiness);
          float lowerSlopes = 1.0 - smoothstep(.442,.546,tarnWeather.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.081,.142,.224), .24 * lowerSlopes);
        }
        if (tarnWeather.z > .83) {
          float ripple = sin(dot(p,vec2(.78,3.8))+sin(p.x*.91+tarnTime*.67)-tarnTime*.99);
          diffuseColor.rgb *= .97+.12*pow(.5+.5*ripple,5.);
          vec2 shaft = p-mill;
          float reach = length(vec2(max(0.,abs(shaft.x)-.9),abs(shaft.y)-1.61));
          if (reach < 2.8) {
            float beat = cos(${wheelSpeed * 24}*tarnTime-reach*8.+.87*ripple);
            float foam = smoothstep(.1,.87,beat+.61*ripple)*(1.-smoothstep(0.,2.8,reach));
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.61,.78,.87),.64*foam);
          }
        }
      `).replace("#include <tonemapping_fragment>", `
        #include <tonemapping_fragment>
        float tarnLuma = dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        float tarnGlare = max(0.,tarnLuma-.32);
        gl_FragColor.rgb *= 1.-tarnGlare*tarnGlare/((tarnGlare+.117)*max(.001,tarnLuma));
      `);
  };
  material.needsUpdate = true;
}

type Rowan = [x: number, y: number, z: number, height: number];

function braziers(yard: T.Group, origins: unknown, clock: T.IUniform<number>) {
  if (!Array.isArray(origins) || origins.length !== 2 ||
    !origins.every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) return;
  const geometry = new T.BufferGeometry();
  const positions: number[] = [];
  const uv: number[] = [];
  for (const p of origins) {
    positions.push(...p, ...p, ...p, ...p);
    uv.push(-1, -1, 1, -1, 1, 1, -1, 1);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const fire = new T.ShaderMaterial({
    uniforms: { time: clock },
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec2 point;
      varying float phase;
      void main() {
        point = uv * 1.62;
        phase = position.x;
        vec4 center = modelViewMatrix * vec4(position, 1.0);
        center.xy += point * length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      uniform float time;
      varying vec2 point;
      varying float phase;
      float tongue(vec2 p, float width, float height, float t) {
        float h = p.y / (height + .08 * sin(t));
        float curl = .13 * sin(6.0*h - t) + .068 * sin(14.0*h - 1.72*t);
        float edge = abs(p.x - h*(.14 + curl)) / width + h*h;
        return 1.0 - smoothstep(.38, 1.09, edge);
      }
      void main() {
        vec2 p = point;
        float t = 4.2*time + phase;
        vec2 d = p - vec2(.06,.32);
        float haze = max(0.0, exp2(-3.15*dot(d,d)) - .026);
        float flame = tongue(p,.23,1.14,t);
        flame = max(flame, tongue(p + vec2(.25,0.),.22,.75,t+1.35));
        flame = max(flame, tongue(p - vec2(.25,0.),.19,.88,t+3.7));
        flame *= smoothstep(-.12, .07, p.y);
        float core = max(0.0, 1.0 - dot(p,p)*2.48);
        vec3 light = vec3(.95,.27,.034)*(.54*haze + flame);
        light += vec3(.31,.64,.36)*flame*(.17 + core);
        for (int i=0; i<4; i++) {
          float k = float(i);
          float u = fract(.53*time + k*.237 + phase);
          vec2 spark = p - vec2(.39*sin(7.*u + 4.*k) + .26*u, .22 + 1.31*u);
          light += vec3(.95,.65,.16)*(1.-smoothstep(.015,.047,length(spark)))*sin(3.14159*u);
        }
        gl_FragColor = vec4(light,1.);
      }
    `,
  });
  const flames = new T.Mesh(geometry, fire);
  flames.name = "Brazier flames";
  flames.userData.cameraIgnore = true;
  yard.add(flames);
  yard.userData.braziers = origins.map(p => new T.Vector3(p[0], p[1] + .36, p[2]));
}

function airborne(horizon: T.Group, anchors: unknown): Wind {
  const rowans: Rowan[] = Array.isArray(anchors)
    ? anchors.filter((v): v is Rowan => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) && v[3] > 0)
    : [];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, -.23, .48, .18, -.26, 1, .02, .13, .42, .04, .08, 0, 0, .23, .51, .19, -.05,
  ], 3));
  geometry.setIndex([0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 0, 5]);
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false, toneMapped: false });
  const mesh = new T.InstancedMesh(geometry, material, rowans.length ? 133 : 33);
  mesh.name = "Rowan fall and swifts";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const node = new T.Object3D();
  const ink = new T.Color();
  const { sin, cos, PI } = Math;
  for (let i = 0; i < mesh.count; i++) {
    mesh.setColorAt(i, ink.setHex(i < 33 ? 0x263747 : i < 103 ? [0xce8930, 0xa85c1d, 0xf5b335][i%3]! : 0xffdf9f));
  }
  horizon.add(mesh);
  return (t, gust) => {
    for (let i = 0; i < mesh.count; i++) {
      if (i < 33) {
        const j = Math.floor(i/3);
        const flock = Math.floor(j/4);
        const phase = j*.103 + (.163+.036*flock)*t;
        const angle = flock*2.05-.89;
        const x = 50*cos(angle), z = 50*sin(angle);
        const flap = Math.max(0, sin(t*1.15+j)) * sin(t*13.7+j*2.7);
        node.position.set(x + 7*cos(phase) + j*.53, 15.3+j*.35+sin(phase*2+j*.79), z+12*sin(phase));
        const heading = Math.atan2(-7*sin(phase),12*cos(phase));
        if (i%3 === 2) {
          node.rotation.set(0,heading-PI/2,0,"YXZ");
          node.position.x -= .23*sin(heading);
          node.position.z -= .23*cos(heading);
          node.scale.set(.43,.16,.21);
        } else {
          const bank = .23*cos(phase*2+j*1.13);
          node.rotation.set(0,heading+(i%3)*PI,.27+.68*flap+(i%3 ? bank : -bank),"YXZ");
          node.scale.set(.47,.24,.39);
        }
      } else {
        const u = (t*(.089+.021*sin(i*8.3))+i*.618034)%1;
        const mote = i >= 103;
        const [x, y, z, top] = rowans[i % rowans.length]!;
        const height = mote ? 1.84+sin(8*u+i)+.26*sin(i*4) : .18+.91*top*(1-u)+.12*sin(24*u);
        node.position.set(x+2.1*sin(i)+gust*cos(9*u+i), y+height, z+2.17*sin(i*2.9)+.64*sin(12*u));
        node.rotation.set(13*u, 9*u+i, i+18*u);
        const size = (mote ? .043 : .142)*Math.min(1,8*u,8*(1-u));
        node.scale.set(size,size,size*1.56);
      }
      node.updateMatrix();
      mesh.setMatrixAt(i,node.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export async function environment({ scene, assets }: EnvironmentSetup): Promise<EnvironmentModule> {
  const [ground, sky] = await Promise.all([assets.model("yard"), assets.model("horizon")]);
  const yard = ground?.scene ?? assets.standins().yard;
  const horizon = sky?.scene;
  const scale = METRES_PER_YARD / AUTHORED_METRES_PER_YARD;
  yard.scale.setScalar(scale);
  horizon?.scale.setScalar(scale);
  const wind: Wind[] = [];
  const clock = { value: 0 };
  if (ground) braziers(yard, assets.manifest.yard?.braziers, clock);
  const wheel = new T.Vector2(1000, 1000);
  const surfaces = new Set<T.Material>();
  if (horizon) {
    horizon.renderOrder = 1;
    horizon.traverse((node) => {
      if (node instanceof T.Mesh && node.material instanceof T.MeshBasicMaterial && node.material.map)
        surfaces.add(node.material);
    });
    scene.add(horizon);
    wind.push(airborne(horizon, ground && assets.manifest.yard?.rowans));
  }
  scene.add(yard);
  yard.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    if (node.name === "Footstones") node.userData.cameraIgnore = true;
    if (node.name === "Millwheel") {
      wheel.set(node.position.x, node.position.z);
      wind.push(t => { node.rotation.x = -wheelSpeed*t; });
    }
    const weights = node.morphTargetInfluences;
    if (!weights) return;
    const { Crosswind, Leeward } = node.morphTargetDictionary ?? {};
    if (Crosswind !== undefined && Leeward !== undefined) {
      wind.push((t, gust) => {
        const phase = 1.92*t+.39*Math.sin(2.58*t);
        weights[Crosswind] = gust*Math.cos(phase);
        weights[Leeward] = gust*Math.sin(phase);
      });
    }
  });
  let last: number | undefined;
  return {
    yard,
    horizon,
    standIn: !ground,
    update({ time }) {
      if (surfaces.size) {
        for (const mat of surfaces) weathering(mat, clock, wheel);
        surfaces.clear();
      }
      if (time === last) return;
      clock.value = last = time;
      const t = time;
      const gust = .6 + .24*Math.sin(.89*t) + .14*Math.sin(2.17*t);
      for (const sway of wind) sway(t, gust);
    },
  };
}
