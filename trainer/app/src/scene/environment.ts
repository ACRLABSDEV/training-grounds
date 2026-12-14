import * as T from "three";
import type { EnvironmentModule, EnvironmentSetup } from "../../../contracts/scene";

type Wind = (time: number, gust: number) => void;

function weathering(material: T.Material, clock: T.IUniform<number>, sky: boolean) {
  const original = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + (sky ? "/clouds" : "/grit");
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer);
    if (sky) {
      shader.uniforms.tarnTime = clock;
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
      shader.fragmentShader = "uniform float tarnTime; varying vec3 tarnWeather;\n" +
        shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          vec2 p = tarnWeather.xy;
          if (tarnWeather.z > .344 && tarnWeather.z < .83) {
            float patchiness = sin(dot(p,vec2(.184,.103)) - tarnTime*.16);
            patchiness += .62*sin(dot(p,vec2(.29,-.262)) - tarnTime*.23);
            diffuseColor.rgb *= .79+.21*smoothstep(-.72,.67,patchiness);
          }
          if (tarnWeather.z > .832 && tarnWeather.z < .844) {
            float ripple = sin(dot(p,vec2(.78,3.8))+sin(p.x*.91+tarnTime*.67)-tarnTime*.99);
            diffuseColor.rgb *= .97+.12*pow(.5+.5*ripple,5.);
          }
        `);
    } else {
      shader.vertexShader = "varying vec2 loam;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", `
          #include <begin_vertex>
          loam = position.xz;
        `);
      shader.fragmentShader = "varying vec2 loam;\n" +
        shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          vec2 grainCoord = mat2(.081,.043,-.043,.081) * loam;
          vec2 uv = fract(grainCoord + .019*sin(loam.yx*1.63));
          vec2 border = min(uv, 1.-uv);
          float falloff = smoothstep(.0,.065,min(border.x,border.y));
          vec2 tile = .315 + .37*uv;
          vec3 pores = texture2D(normalMap, tile).rgb - .5;
          float scale = smoothstep(1.1,6.,length(loam));
          diffuseColor.rgb *= 1. + falloff*clamp((pores.x + pores.y)*(.58+2.75*scale), -.28,.28);
        `);
    }
  };
  material.needsUpdate = true;
}

function airborne(horizon: T.Group): Wind {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, -.23, .48, .18, -.26, 1, .02, .13, .42, .04, .08, 0, 0, .23, .51, .19, -.05,
  ], 3));
  geometry.setIndex([0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 0, 5]);
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false, toneMapped: false });
  const mesh = new T.InstancedMesh(geometry, material, 101);
  mesh.name = "Rowan fall and swifts";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const node = new T.Object3D();
  const ink = new T.Color();
  const { sin, cos, PI } = Math;
  for (let i = 0; i < mesh.count; i++) {
    mesh.setColorAt(i, ink.setHex(i < 15 ? 0x263747 : i < 57 ? [0xce8930, 0xa85c1d, 0xf5b335][i%3]! : 0xffdf9f));
  }
  horizon.add(mesh);
  return (t, gust) => {
    for (let i = 0; i < mesh.count; i++) {
      if (i < 15) {
        const j = Math.floor(i/3);
        const phase = .163*t + .103*j;
        const flap = Math.max(0, sin(t*1.15+j)) * sin(t*13.7+j*2.7);
        node.position.set(-37 + 7*cos(phase) + j*.53, 13.64+j*.35+sin(phase*2+j*.79), -15+12*sin(phase));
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
        const side = i%2 ? 1 : -1;
        const mote = i >= 57;
        const x = side*(mote ? 13 + 5*sin(i) : 19.4 + 1.7*sin(i)) + gust*cos(9*u+i);
        const z = (mote ? 6+3*cos(8*i) : 1.6+1.9*sin(i*2.9)) + .64*sin(12*u);
        const height = mote ? 1.84+sin(8*u+i)+.26*sin(i*4) : .16+5.67*(1-u)+.15*sin(24*u);
        node.position.set(.915*x-.403*z,height,-.403*x-.915*z+2.32);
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
  const wind: Wind[] = [];
  const clock = { value: 0 };
  const surfaces = new Set<T.Material>();
  if (horizon) {
    horizon.renderOrder = 1;
    horizon.traverse((node) => {
      if (node instanceof T.Mesh && node.material instanceof T.MeshBasicMaterial && node.material.map)
        surfaces.add(node.material);
    });
    scene.add(horizon);
    wind.push(airborne(horizon));
  }
  scene.add(yard);
  yard.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    if (node.material instanceof T.MeshStandardMaterial && node.material.name === "Footwork" && node.material.normalMap)
      surfaces.add(node.material);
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
  let last = performance.now();
  return {
    yard,
    horizon,
    standIn: !ground,
    update({ dt, snapshot, frozen }) {
      if (surfaces.size) {
        for (const mat of surfaces) weathering(mat,clock,mat instanceof T.MeshBasicMaterial);
        surfaces.clear();
      }
      const now = performance.now();
      if (!frozen) clock.value += dt || (snapshot ? 0 : Math.min(.1,(now-last)*.001));
      last = now;
      if (frozen) return;
      const t = clock.value;
      const gust = .6 + .24*Math.sin(.89*t) + .14*Math.sin(2.17*t);
      for (const sway of wind) sway(t, gust);
    },
  };
}
