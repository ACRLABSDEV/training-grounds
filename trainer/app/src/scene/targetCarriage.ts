import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { targetStroke } from "./targetReach";

const steel = 0x62677a, iron = 0x363541, brass = 0xd99a43, gold = 0xffce79;
const oak = 0x915634, red = 0x952f27;

function finish(root: T.Group) {
  const metal = new T.MeshStandardMaterial({ fog: false, vertexColors: true });
  metal.name = "Burnished carriage";
  metal.defines = { TARGET_SURFACE: 1 };
  const body = root.getObjectsByProperty("isSkinnedMesh", true)[0] as T.SkinnedMesh | undefined;
  const original = body && [body.material].flat()[0];
  const prepare = original?.onBeforeCompile.bind(original);
  metal.onBeforeCompile = (shader, renderer) => {
    prepare?.(shader, renderer);
    shader.vertexShader = "attribute float alloy; varying vec4 stock;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nstock = vec4(position, alloy);");
    shader.fragmentShader = `
      varying vec4 stock;
      float forgeGrain(vec2 p) {
        vec2 uv = fract(p);
        uv = uv*uv*(3.-2.*uv);
        vec2 q = floor(p);
        vec4 s = q.x + 47.*q.y + vec4(0.,1.,47.,48.);
        s = fract(s*.1031);
        s *= s+33.33;
        vec4 v = fract(2.*s*s);
        return mix(mix(v.x,v.y,uv.x),mix(v.z,v.w,uv.x),uv.y);
      }
    ` + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 alloyUV = stock.xz + stock.y*vec2(.61,-.73);
        float broad = forgeGrain(alloyUV*16.);
        float grain = forgeGrain(alloyUV*87.);
        float line = forgeGrain(alloyUV*vec2(8.,176.) + .53*broad);
        float chip = smoothstep(.72,.94,grain*.68+line*.32);
        float polish = smoothstep(.25,.72,stock.w);
        float stain = (broad-.5)*.45 + (grain-.5)*.3 + (line-.5)*mix(.79,.23,polish);
        diffuseColor.rgb *= 1.+stain;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.126,.057,.027),polish*smoothstep(.42,.68,-stain));
        diffuseColor.rgb += vec3(.46,.34,.24)*chip*polish;
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(.84-.47*stock.w-.14*stain-.12*chip,.28,.9);
      `).replace("#include <metalnessmap_fragment>", `
        #include <metalnessmap_fragment>
        metalnessFactor = stock.w;
      `);
  };
  return metal;
}

function build(root: T.Group, plinth: T.Object3D) {
  const material = finish(root);
  const parts: T.BufferGeometry[] = [];
  const half = Math.PI/2;
  function add(form: T.BufferGeometry, tint: number, x: number, y: number, z: number, tilt = 0) {
    const g = form.index ? form.toNonIndexed() : form;
    const { normal } = g.attributes;
    const colors = new Float32Array(normal.count*3);
    const alloy = new Float32Array(normal.count);
    const base = new T.Color(tint);
    const hard = tint !== oak && tint !== red;
    for (let i = 0; i < normal.count; i++) {
      const facet = Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i)));
      const edge = hard && form instanceof RoundedBoxGeometry ? (1 - facet)*2.3 : 0;
      colors[i*3] = base.r + edge*.32;
      colors[i*3+1] = base.g + edge*.24;
      colors[i*3+2] = base.b + edge*.16;
      alloy[i] = hard ? tint === iron ? .37 : .61 : .05;
    }
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    g.setAttribute("alloy", new T.BufferAttribute(alloy, 1));
    g.deleteAttribute("uv");
    parts.push(g.rotateX(tilt).translate(x,y,z));
  }
  function box(w:number,d:number,h:number,tint:number,x:number,y:number,z:number) {
    add(new RoundedBoxGeometry(w,d,h,1,Math.min(.021,w*.21,d*.21,h*.21)),tint,x,y,z);
  }
  function drum(r:number,d:number,tint:number,z:number,tilt=half,y=0) {
    add(new T.CylinderGeometry(r,r,d,24),tint,0,y,z,tilt);
  }
  function rivet(rad:number,x:number,y:number,z:number,angle:number) {
    const head = new T.SphereGeometry(rad,rad<.02 ? 8 : 12,2,0,Math.PI*2,0,Math.PI*.59);
    add(head.rotateZ(angle-half),gold,x,y,z);
  }
  function join(parent:T.Object3D, name:string) {
    const part = new T.Mesh(mergeGeometries(parts.splice(0)),material);
    part.name = name;
    part.castShadow = part.receiveShadow = true;
    parent.add(part);
    return part;
  }

  function inlay(vertices:number[][], z:number, h:number, tint:number) {
    const contour = new T.Shape(vertices.map(([x,y])=>new T.Vector2(x,y)));
    add(new T.ExtrudeGeometry(contour,{depth:h,bevelThickness:.012,bevelSize:.012,bevelSegments:1}),tint,0,0,z);
  }
  inlay([[-.285,.23],[-.48,.604],[0,1.064],[.48,.604],[.285,.23]],.048,.134,iron);
  inlay([[-.382,.604],[0,1.013],[.382,.604],[0,.729]],.181,.057,gold);
  inlay([[-.13,.522],[0,.682],[.13,.522],[0,.36]],.183,.063,red);
  for (const s of [-1,1]) {
    inlay([[s*.49,.38],[s*.903,.523],[s*.724,.741],[s*.543,.798]],.192,.046,brass);
    inlay([[s*.553,.515],[s*.817,.573],[s*.698,.719]],.243,.022,gold);
    add(new T.IcosahedronGeometry(.039),steel,s*.674,.603,.269);
  }
  join(plinth,"FixedFront");

  const arm = new T.Group();
  arm.name = "Drawbar";
  plinth.add(arm);
  drum(.28,.207,iron,.59);
  drum(.303,.055,steel,.661);
  drum(.31,.028,brass,.69);
  drum(.288,.041,brass,.508);
  drum(.221,.069,steel,.455);
  drum(.156,.15,oak,.363);
  drum(.173,.036,brass,.326);
  for (let i=0;i<12;i++) {
    const a = i*Math.PI/6;
    rivet(.03,.28*Math.cos(a),.28*Math.sin(a),.61,a);
  }
  for (const s of [-1,1]) {
    box(.126,.047,.245,steel,0,s*.15,.289);
    box(.145,.061,.041,brass,0,s*.15,.33);
    add(new T.CylinderGeometry(.077,.077,.05,8),brass,0,s*.174,.176);
    add(new T.CylinderGeometry(.048,.048,.069,6),steel,0,s*.179,.176);
  }
  const shoe = join(arm,"Caster");
  drum(.174,.237,iron,0,0);
  drum(.14,.25,oak,0,0);
  drum(.09,.266,brass,0,0);
  for (const side of [-1,1]) {
    add(new T.TorusGeometry(.148,.012,6,24),steel,0,side*.118,0);
    add(new T.TorusGeometry(.166,.01,6,24),brass,0,side*.079,0);
    for (let j=0;j<8;j++) {
      const a = j*Math.PI/4;
      rivet(.014,.113*Math.cos(a),side*.127,.113*Math.sin(a),side*half);
    }
  }
  const wheel = join(shoe,"Roller");
  wheel.position.z = .176;

  box(1,.436,.204,steel,.5,0,.553);
  for (const t of [.27,.48,.895,.976]) box(.056,.47,.236,brass,t,0,.553);
  for (const s of [-1,1]) {
    box(.476,.021,.114,iron,.646,s*.222,.553);
    for (const t of [.431,.638,.842]) rivet(.038,t,s*.235,.553,s*half);
  }
  const sleeve = join(arm,"Sleeve");
  for (const s of [-1,1]) box(1,.122,.177,oak,.5,s*.128,.556);
  box(1,.151,.105,steel,.5,0,.383);
  const rails = join(arm,"Runners");
  const helix = new T.CatmullRomCurve3(Array.from({length:97},(_,i)=>{
    const angle = i*Math.PI/8;
    return new T.Vector3(i/96,.229*Math.cos(angle),.151*Math.sin(angle));
  }));
  add(new T.TubeGeometry(helix,96,.031,8,false),brass,0,0,.556);
  const coil = join(arm,"Return spring");
  return {arm,shoe,wheel,sleeve,rails,coil};
}

export function carriage(root:T.Group, plate:T.Group) {
  if (plate.parent?.name !== "plinth") return;
  const plinth = plate.parent;
  const {arm,shoe,wheel,sleeve,rails,coil} = build(root,plinth);
  const moving = new T.Group();
  moving.name = "Shuttle";
  plinth.add(moving);
  moving.add(plate);
  for (const name of ["nameplate","numbers"]) {
    const anchor = root.getObjectByName(name);
    if (anchor?.parent === plinth) moving.add(anchor);
  }
  const inverse = new T.Quaternion();
  const offset = new T.Vector3();
  function move(x:number,z:number) {
    const radius = Math.hypot(x,z);
    const length = targetStroke(radius);
    const point = moving.position.set(x,0,z).multiplyScalar(radius > 0 ? length/radius : 0);
    point.applyQuaternion(plinth.getWorldQuaternion(inverse).invert());
    offset.copy(point).applyQuaternion(plinth.quaternion);
    arm.visible = length>.058;
    arm.rotation.z = Math.atan2(point.y,point.x);
    shoe.position.x = length;
    wheel.rotation.y = length/.174;
    sleeve.scale.x = Math.min(.82,length);
    rails.scale.x = length;
    coil.position.x = sleeve.scale.x;
    coil.visible = length>1.025;
    coil.scale.x = Math.max(.001,length-1.025);
    return radius-length;
  }
  move(0,0);
  return {move,offset};
}
