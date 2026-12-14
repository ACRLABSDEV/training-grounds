import * as T from "three";
import type {
  CameraModule,
  CameraSetup,
  NamedView,
  ViewParameters,
} from "../../../contracts/scene";
import { client } from "../../../profile/profile.json";

const play = { distance: 25.35, yaw: 0.415, pitch: 0.3855, height: 1.36, fov: 54 };
const standInPlay = { ...play, distance: 18, pitch: 1 };
const maxDistance = 15 * (Number(client.cvars.cameraDistanceMaxZoomFactor) || 2.6);
const home = { distance: 8.2, yaw: 1.03, pitch: 0.21, height: 1.02, fov: 40 };
const { clamp, smoothstep, lerp } = T.MathUtils;

function clearance(yard: T.Group) {
  const cell = 0.2;
  const half = Math.ceil(maxDistance / cell) + 20;
  const width = 2 * half;
  const heights = new Float32Array(width * width);
  const index = (x: number) => clamp(half + Math.floor(x / cell), 0, width - 1);
  const box = new T.Box3();
  const point = new T.Vector3();
  yard.updateWorldMatrix(true, true);
  yard.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const vertices = mesh.geometry.attributes.position;
    const indices = mesh.geometry.index;
    const count = indices?.count ?? vertices.count;
    for (let i = 0; i < count; i += 3) {
      box.makeEmpty();
      for (let j = i; j < i + 3; j++) {
        point.fromBufferAttribute(vertices, indices ? indices.getX(j) : j);
        box.expandByPoint(point.applyMatrix4(mesh.matrixWorld));
      }
      if (box.max.y <= 0) continue;
      const x0 = index(box.min.x - 0.24);
      const x1 = index(box.max.x + 0.24);
      const z1 = index(box.max.z + 0.24);
      for (let z = index(box.min.z - 0.24); z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const k = z * width + x;
          heights[k] = Math.max(heights[k], box.max.y + 0.24);
        }
      }
    }
  });
  for (const step of [1, -1]) {
    for (let i = step > 0 ? 0 : heights.length - 1; i >= 0 && i < heights.length; i += step) {
      heights[i] = Math.max(
        heights[i],
        (heights[i - step] || 0) - cell,
        (heights[i - width * step] || 0) - cell,
      );
    }
  }
  function terrain(x: number, z: number) {
    const u = clamp(x / cell + half - 0.5, 0, width - 2);
    const v = clamp(z / cell + half - 0.5, 0, width - 2);
    const i = Math.floor(v) * width + Math.floor(u);
    const t = u % 1;
    return lerp(
      lerp(heights[i], heights[i + 1], t),
      lerp(heights[i + width], heights[i + width + 1], t),
      v % 1,
    );
  }
  return (pivot: T.Vector3, target: T.Vector3, yaw: number, distance: number, pitch: number) => {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const floor = 0.22;
    if (distance > pivot.y - floor)
      pitch = Math.max(pitch, Math.asin((floor - pivot.y) / distance));
    for (let r = 0; r < distance; r += cell / 2) {
      const x = pivot.x + r * dx;
      const z = pivot.z + r * dz;
      const yardHeight = terrain(x, z);
      const gap = Math.max(0, Math.abs(x - target.x) - 1.68, Math.abs(z - target.z) - 1.04);
      const top = Math.max(yardHeight, target.y + 3.65 - gap * 3);
      if (top <= floor) continue;
      const required = Math.min(Math.atan2(top - pivot.y, r), Math.acos(r / distance));
      pitch = Math.max(pitch, required);
    }
    return pitch;
  };
}

function nearFade(root: T.Group) {
  const materials = new Map<T.Material, { opacity: number; forceSinglePass: boolean }>();
  let last = 1;
  function update(opacity: number) {
    root.visible = opacity > 0;
    if (opacity === last) return;
    last = opacity;
    const fading = opacity > 0 && opacity < 1;
    for (const [material, base] of materials) {
      material.opacity = fading ? base.opacity * opacity : base.opacity;
      material.transparent = fading;
      material.blending = fading ? T.NormalBlending : T.NoBlending;
      material.forceSinglePass = fading || base.forceSinglePass;
    }
  }
  function prepare() {
    update(1);
    materials.clear();
    root.traverseVisible((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      for (const material of [mesh.material].flat()) {
        if (material.transparent || materials.has(material)) continue;
        if (material.blending !== T.NormalBlending && material.blending !== T.NoBlending) continue;
        const { opacity, forceSinglePass } = material;
        materials.set(material, { opacity, forceSinglePass });
        material.blending = T.NoBlending;
      }
    });
  }
  prepare();
  return { prepare, update };
}

export function camera({ canvas, warrior, target, environment, scene }: CameraSetup): CameraModule {
  const camera = new T.PerspectiveCamera(home.fov, 1, 0.08, 130);
  const clear = clearance(environment.yard);
  const focus = new T.Vector3();
  const fighter = warrior.root;
  const fade = nearFade(fighter);
  const size = (warrior.rig?.height ?? 2.12) / 2.12;
  const portrait = {
    distance: 3.6 * size,
    pitch: 0.06,
    fov: 40,
    height: 1.08 * size,
    lookAt: fighter.position.toArray(),
  };
  const front = {
    distance: 5.8,
    yaw: 0,
    pitch: 0.08,
    height: 1.65,
    fov: 41,
    lookAt: target.root.position.toArray(),
  };
  const views: Record<Exclude<NamedView, "play">, ViewParameters> = {
    warrior_front: { ...portrait, yaw: Math.PI },
    warrior_back: { ...portrait, yaw: 0 },
    warrior_side: { ...portrait, yaw: Math.PI / 2 },
    warrior_close: {
      ...portrait,
      distance: 1.85 * size,
      height: 1.66 * size,
      yaw: Math.PI - 0.38,
      fov: 38,
    },
    target_front: front,
    target_close: { ...front, distance: 2.9, yaw: -0.3, height: 2.34, fov: 42 },
    yard_wide: { distance: 13, yaw: -0.67, pitch: 0.65, height: 0.7, fov: 76 },
    ground: { distance: 2.2, yaw: 0.55, pitch: 0.46, fov: 48, lookAt: [1.1, 0, 1.55] },
  };
  const start = environment.standIn ? standInPlay : play;
  const orbit = { ...start, height: start.height * size, distance: start.distance * size };
  const keyboard = canvas.ownerDocument?.defaultView;
  let atHome = true;
  let capture: ViewParameters | undefined;
  let pointer: number | undefined;
  let desired = orbit.distance;
  let pitchFloor = -1.25;
  let fog: T.Fog | undefined;
  let near = 0;
  let far = 0;

  function release() {
    if (pointer !== undefined && canvas.hasPointerCapture?.(pointer)) {
      canvas.releasePointerCapture(pointer);
    }
    pointer = undefined;
  }

  canvas.oncontextmenu = (e) => {
    if (!atHome && !capture) e.preventDefault();
  };
  canvas.onpointerdown = (e) => {
    if (atHome || capture || pointer !== undefined || (e.button !== 0 && e.button !== 2)) return;
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (e.pointerId === pointer) release();
      };
  canvas.onpointermove = (e) => {
    if (pointer === undefined || pointer !== e.pointerId) return;
    if (!(e.buttons & 3)) return release();
    const angle = -e.movementX * 0.005;
    orbit.yaw += angle;
    if (e.buttons & 2) fighter.rotation.y += angle;
    const shift = (1 - smoothstep(orbit.distance / size, 0, 4)) * start.pitch;
    if (e.movementY > 0) orbit.pitch = Math.max(orbit.pitch, pitchFloor);
    orbit.pitch = clamp(orbit.pitch + e.movementY * 0.0035, shift - 1.25, shift + 1.4);
  };

  function reset(on: boolean) {
    release();
    atHome = on;
    capture = undefined;
    pitchFloor = -1.25;
    orbit.yaw = start.yaw;
    orbit.pitch = start.pitch;
    orbit.distance = desired = start.distance * size;
    fighter.rotation.y = Math.PI;
    fade.prepare();
    target.root.visible = true;
    if (on) {
      keyboard?.removeEventListener("keydown", resetKey);
      keyboard?.removeEventListener("blur", release);
    } else {
      keyboard?.addEventListener("keydown", resetKey);
      keyboard?.addEventListener("blur", release);
    }
  }

  function resetKey(e: KeyboardEvent) {
    if (
      capture ||
      e.code !== "KeyZ" ||
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.metaKey
    )
      return;
    if ((e.target as Element | null)?.closest?.("input,textarea,select,[contenteditable]")) return;
    reset(false);
  }

  function updatePlay(dt: number) {
    orbit.distance = dt > 0 ? T.MathUtils.damp(orbit.distance, desired, 19, dt) : desired;
    if (Math.abs(orbit.distance - desired) < 0.001) orbit.distance = desired;
    const { distance } = orbit;
    const thirdPerson = smoothstep(distance / size, 0, 4);
    const yaw = orbit.yaw - (1 - smoothstep(distance / size, 0, 2.1)) * start.yaw;
    const height = lerp(1.84 * size, orbit.height, thirdPerson);
    focus.copy(fighter.position);
    focus.y += height;
    const guard = smoothstep(Math.cos(yaw), 0.8, 0.96) * smoothstep(distance / size, 1, 2);
    const shift = (1 - thirdPerson) * start.pitch;
    const minimum = lerp(-1.25, 0.5 * size, guard);
    const limit = clear(focus, target.root.position, yaw, distance, minimum);
    pitchFloor = limit + shift;
    const pitch = clamp(orbit.pitch - shift, limit, 1.4);
    fade.update(smoothstep(distance / size, 1.15, 2.4));
    place(distance, yaw, pitch, play.fov);
  }

  function place(distance: number, yaw: number, pitch: number, fov: number) {
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(distance)
      .add(focus);
    if (distance) camera.lookAt(focus);
    else camera.rotation.set(-pitch, yaw, 0, "YXZ");
    camera.updateMatrixWorld();
    if (scene.fog instanceof T.Fog) {
      if (fog !== scene.fog) {
        fog = scene.fog;
        near = fog.near;
        far = fog.far;
      }
      const shift = atHome || capture ? 0 : Math.max(0, distance + 3 - near);
      fog.near = near + shift;
      fog.far = far + shift;
    }
  }

  return {
    camera,
    home: reset,
    zoom(out) {
      if (atHome || capture) return;
      desired = clamp((desired + 4) * Math.exp(out ? 0.105 : -0.105) - 4, 0, maxDistance);
    },
    view(view) {
      reset(false);
      if (view === "play") return;
      if (typeof view === "string") {
        capture = views[view];
        if (!capture) throw new Error("Unknown view: " + view);
        target.root.visible = !view.startsWith("warrior_");
        fighter.visible = !view.startsWith("target_");
      } else capture = view;
    },
    update({ dt }) {
      if (!capture && !atHome) return updatePlay(dt);
      const { distance, yaw, pitch, height = 0, fov, lookAt }: ViewParameters = capture ?? home;
      focus.fromArray(lookAt ?? [0, 0, 0]);
      focus.y += height;
      if (atHome) {
        const offset = -distance * camera.aspect * 0.155;
        focus.z = (fighter.position.z + target.root.position.z) / 2 - offset * Math.sin(yaw);
        focus.x += offset * Math.cos(yaw);
      }
      place(distance, yaw, pitch, fov);
    },
  };
}
