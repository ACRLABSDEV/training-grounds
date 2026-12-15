import * as T from "three";

export function wearAndDust(root: T.Group, offset?: T.Vector3) {
  const wear = { value: -1 };
  const kiln = { value: 1 };
  const embers = new Map<T.MeshStandardMaterial, number>();
  root.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh)) return;
    for (const material of [mesh.material].flat()) {
      if (!(material instanceof T.MeshStandardMaterial)) continue;
      if (material.name === "Kiln") embers.set(material, material.emissiveIntensity);
      const prepare = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        prepare(shader, renderer);
        shader.uniforms.wear = wear;
        shader.uniforms.kiln = kiln;
        shader.vertexShader = "varying vec3 original;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\noriginal = position;");
        shader.fragmentShader = `
          uniform float wear;
          uniform float kiln;
          varying vec3 original;
          float fissure(vec2 p, vec2 a, vec2 b) {
            vec2 line = b-a;
            return length(p-a-line*clamp(dot(p-a,line)/dot(line,line),0.,1.));
          }
          float clinker(vec2 p) {
            vec2 cell = floor(p);
            vec2 uv = smoothstep(vec2(0.),vec2(1.),fract(p));
            vec4 n = cell.x + vec4(0.,1.,0.,1.) + 59.*(cell.y+vec4(0.,0.,1.,1.));
            n = fract(n * .1031);
            n *= n + 33.33;
            n = fract(n * (n + n));
            return mix(mix(n.x,n.y,uv.x),mix(n.z,n.w,uv.x),uv.y);
          }
        ` + shader.fragmentShader.replace("#include <color_fragment>", `
          #include <color_fragment>
          float firelight = 0.;
          vec2 p = original.xy;
          vec2 q = vec2(p.x,dot(original.yz-vec2(1.81,.442),vec2(.981627,-.190809)));
          float radial = length(q);
          if (p.y < .84) {
            float oak = 1.-smoothstep(.55,.84,p.y);
            diffuseColor.rgb += oak*(diffuseColor.r+.042)*vec3(.94,.47,.14);
          }
          if (wear >= 0.) {
            float failure = .4 + .6*wear;
            float slag = clinker(p*16.);
            if (abs(original.z) > .19 && abs(p.x) < .52 && p.y > 2.54) {
              p.x += .004*sin(160.*p.y)+.036*(slag-.5);
              float r = min(fissure(p,vec2(.36,3.04),vec2(.12,2.90)),
                            fissure(p,vec2(.12,2.90),vec2(.19,2.83)));
              r = min(r, fissure(p,vec2(.19,2.83),vec2(-.04,2.72)));
              r = min(r, fissure(p,vec2(.01,2.74),vec2(-.24,2.82)));
              r = min(r, fissure(p,vec2(.12,2.79),vec2(.25,2.57)));
              r = min(r, fissure(p,vec2(.25,2.57),vec2(.20,2.45)));
              float split = failure*(.016+.032*clamp((p.y-2.45)*1.8,0.,1.));
              firelight = (.42+.33*slag)*(1.-smoothstep(.12,1.,r/split));
              diffuseColor.rgb *= mix(vec3(1.),vec3(.38,.15,.06),failure);
              if (r < split) diffuseColor.rgb = r < .66*split ? vec3(.009,.003,.001) : vec3(.88,.42,.13);
            }
            if (original.z > .47 && radial < .59) {
              float tear = .009*sin(61.*q.x)+.061*(slag-.5)+.021*sin(22.*q.x);
              float first = abs(.8*q.y-.60*q.x+.025+tear);
              float second = abs(.63*q.y+.77*q.x-.063+.017*cos(38.*q.y)-tear*.42);
              float gap = min(first,wear >= .38 ? second : 1.);
              float edge = 1.-smoothstep(.39,.59,radial);
              float slit = (.049+.025*wear)*(.38+.62*edge)*(.82+.42*slag);
              float burn = 1.-smoothstep(slit,slit+.08,gap);
              float core = smoothstep(.66,.84,wear);
              float ring = radial+.048*(slag-.5)+.006*cos(q.x*69.);
              float opening = core*(1.-smoothstep(.17,.211,ring));
              float lip = 1.-smoothstep(.0,.035,abs(ring-.19));
              float coal = 1.-smoothstep(.035,.116,ring);
              float heat = .042+.56*lip+.72*coal+.31*slag*slag;
              float embers = 1.-smoothstep(.0,.05,abs(radial-.405));
              float split = (1.-smoothstep(.19,1.,gap/slit))*(.61+.38*slag);
              firelight = edge*(mix(split,heat,opening)+.35*embers*(.44+.56*wear));
              vec3 ash = vec3(.019,.006,.003);
              diffuseColor.rgb = mix(diffuseColor.rgb*(1.-failure*.35),ash,
                  max(.72*edge, max(burn,opening)));
            }
            if (abs(p.x) > .58 && p.y > 1.77 && p.y < 2.56) {
              float u = (abs(p.x)-.87)*2.38;
              float seam = abs(p.y-2.31+.19*u+.18*abs(u)+.081*(slag-.5)+.007*sin(u*36.));
              float rim = 1.-smoothstep(.005,.044,seam);
              firelight = max(firelight,(.14+.41*slag)*rim*failure);
              diffuseColor.rgb *= 1.-.44*failure;
            }
            float u = abs(p.x);
            if (u > .67 && u < 1.18 && p.y < 1.77 && original.z > .10) {
              float edge = abs(u-.83-.058*(1.36-p.y)) + .013*sin(83.*p.y) + .006*sin(157.*p.y);
              float width = (1.05+failure*(p.x>0.?.62:.32)-p.y)*.22;
              if (edge < width && p.y < .92+failure*.86) discard;
              diffuseColor.rgb *= 1.-failure*(edge < width+.018 ? .82:.32);
            }
          }
        `).replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          vec3 coals = mix(vec3(.96,.047,.003), vec3(1.,.56,.12),smoothstep(.26,.96,firelight*kiln));
          totalEmissiveRadiance += coals*firelight*kiln*2.7;
        `);
      };
    }
  });
  const positions = [];
  const seeds = [];
  for (const [x, z] of [[-1.68, -1.87], [2.51, .08], [.97, -1.87]]) {
    for (let i = 0; i < 30; i++) {
      positions.push(x, .06, z);
      seeds.push(Math.sin(i * 2.4 + x), Math.cos(i * 2.4 + x), (i * 17 % 31) / 31, i / 30);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("seed", new T.Float32BufferAttribute(seeds, 4));
  const age = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { age },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float age;
      attribute vec4 seed;
      varying float opacity;
      varying float shade;
      void main() {
        float t = clamp((age-seed.w*.085)/(.56+.34*seed.z),0.,1.);
        vec3 p = position;
        p.xz += seed.xy*(.1+seed.z*1.17)*(1.-pow(1.-t,4.));
        p.y += (.15+.51*seed.w)*sin(t*2.48);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize = clamp((290.+t*630.)*(.48+seed.w)/gl_Position.w,1.,270.);
        opacity = smoothstep(0.,.085,t)*(1.-smoothstep(.12,.96,t));
        shade = seed.z;
      }
    `,
    fragmentShader: `
      varying float opacity;
      varying float shade;
      void main() {
        float r = length(gl_PointCoord-.5);
        gl_FragColor = vec4(mix(vec3(.26,.132,.067),vec3(.95,.67,.34),shade),
                            .52*opacity*(1.-smoothstep(.04,.5,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dust = new T.Points(geometry, material);
  dust.visible = false;
  root.add(dust);
  return (damage: number, fallTime: number, yaw = 0, time = 0) => {
    wear.value = damage;
    const heat = 1 - T.MathUtils.smoothstep(fallTime, .36, .57);
    kiln.value = (1 - T.MathUtils.smoothstep(fallTime, .47, 1.65))
      * (1.02 + .12 * Math.sin(time * 6.5) + .055 * Math.sin(time * 11.6));
    for (const [material, glow] of embers) material.emissiveIntensity = glow * heat * (1 - .61 * Math.max(0, damage));
    age.value = fallTime - 16 / 30;
    if (offset) dust.position.copy(offset);
    dust.rotation.y = yaw;
    dust.visible = age.value >= 0 && age.value < 1;
  };
}
