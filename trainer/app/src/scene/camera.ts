import * as T from "three";
import type { Snapshot } from "../../../contracts/engine";
import type {
  CameraModule,
  CameraSetup,
  LookInput,
  NamedView,
  SceneFrame,
  ViewParameters,
} from "../../../contracts/scene";
import { easeBoom, protectView, yardClearance } from "./cameraClearance";
import { client } from "../../../profile/profile.json";

const play = { distance: 6.87, yaw: 0, pitch: 0.288, height: 0.375, fov: 54 };
const unrigged = { distance: 25.35, yaw: 0, pitch: 0.3855, height: 1.36, fov: 54 };
const standInPlay = { ...unrigged, yaw: 0.415, distance: 18, pitch: 1.085 };
const framing = {
  maxDistance: 15 * (Number(client.cvars.cameraDistanceMaxZoomFactor) || 2.6),
  pitchMin: 0,
  pitchMax: 1.4,
  yawPerPixel: 0.005,
  pitchPerPixel: 0.0035,
};
const home = { distance: 8.2, yaw: 1.03, pitch: 0.21, height: 1.02, fov: 40 };
const { clamp, smoothstep, lerp } = T.MathUtils;

export function camera({ canvas, warrior, target, environment, scene, controlled }: CameraSetup): CameraModule {
  const camera = new T.PerspectiveCamera(home.fov, 1, 0.08, 610);
  const clear = yardClearance(environment.yard);
  const focus = new T.Vector3();
  const fighter = warrior.root;
  const size = (warrior.rig?.height ?? 2.12) / 2.12;
  const shoulderDistance = 2 * size;
  const guard = protectView(environment.yard, fighter, target.root, size, camera, target.anchors?.nameplate);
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
  const start = environment.standIn
    ? { ...standInPlay, height: standInPlay.height * size, distance: standInPlay.distance * size }
    : warrior.rig
      ? { ...play, height: play.height * warrior.rig.height, distance: play.distance * warrior.rig.height }
      : unrigged;
  const orbit = { ...start };
  const keyboard = canvas.ownerDocument?.defaultView;
  let atHome = true;
  let capture: ViewParameters | undefined;
  let pointer: number | undefined;
  let desired = orbit.distance;
  let obstruction: number | null = null;
  let distance = desired;
  let newView = true;
  let looking = false;
  let aimed = false;
  let lastFacing: number | undefined;
  let alignment = 0;
  let fog: T.Fog | undefined;
  let near = 0;
  let far = 0;

  function release() {
    if (pointer !== undefined && canvas.hasPointerCapture?.(pointer)) {
      canvas.releasePointerCapture(pointer);
    }
    pointer = undefined;
    looking = false;
  }

  function look({ dx, dy, left, right }: LookInput) {
    if (atHome || capture) return;
    looking = left || right;
    if (!looking) return;
    if (dx) {
      aimed = true;
      alignment = 0;
    }
    orbit.yaw -= dx * framing.yawPerPixel;
    orbit.pitch = clamp(orbit.pitch + dy * framing.pitchPerPixel, framing.pitchMin, framing.pitchMax);
    if (right && aimed) {
      aimed = false;
      return Math.atan2(-Math.sin(orbit.yaw), Math.cos(orbit.yaw));
    }
  }

  if (!controlled) {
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
      const facing = look({
        dx: e.movementX,
        dy: e.movementY,
        left: Boolean(e.buttons & 1),
        right: Boolean(e.buttons & 2),
      });
      if (facing !== undefined) fighter.rotation.y = Math.PI - facing;
    };
  }

  function reset(on: boolean, facing?: number) {
    release();
    atHome = on;
    capture = undefined;
    lastFacing = facing;
    alignment = 0;
    aimed = false;
    obstruction = null;
    newView = true;
    orbit.yaw = facing === undefined ? start.yaw : -facing;
    orbit.pitch = start.pitch;
    orbit.distance = desired = distance = start.distance;
    fighter.visible = true;
    target.root.visible = true;
    if (controlled) return;
    fighter.rotation.y = Math.PI;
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

  function follow(facing: number, turn: number, snapshot: Pick<Snapshot, "elapsed" | "t" | "travel"> | null) {
    const path = snapshot?.travel;
    if (newView && snapshot && lastFacing === undefined) {
      orbit.yaw -= start.yaw + facing;
    }
    if (lastFacing !== undefined && lastFacing !== facing) {
      const delta = facing - lastFacing;
      const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
      const centred = Math.abs(Math.sin((orbit.yaw + lastFacing) / 2)) < 1e-9;
      if (centred && path && path.kind !== "walk") alignment = arc;
      else if (!looking && (turn || centred)) orbit.yaw -= arc;
    }
    if (alignment) {
      const elapsed = (snapshot?.elapsed ?? snapshot?.t ?? 0) - (path?.start ?? 0);
      const span = Math.min(0.22, path?.duration ?? 0);
      const progress = elapsed >= span ? 1 : smoothstep(elapsed, 0, span);
      orbit.yaw = -facing + alignment * (1 - progress);
      if (progress === 1) alignment = 0;
    }
    lastFacing = facing;
  }

  function updatePlay({ dt, world, snapshot }: SceneFrame) {
    const player = world?.player;
    if (player) follow(player.facing, player.turn, snapshot);
    const instant = !snapshot && !dt;
    const recovering = distance < orbit.distance;
    orbit.distance = instant ? desired : T.MathUtils.damp(orbit.distance, desired, 19, dt);
    if (dt && Math.abs(orbit.distance - desired) < 0.001) orbit.distance = desired;
    const thirdPerson = smoothstep(orbit.distance / size, 0, 4);
    focus.copy(fighter.position);
    focus.y += lerp(1.84 * size, orbit.height, thirdPerson);
    obstruction = clear(focus, orbit.yaw, orbit.pitch, orbit.distance);
    const goal = obstruction === null
      ? orbit.distance
      : Math.min(orbit.distance, Math.max(4 * size, obstruction));
    distance = newView || instant || (!recovering && obstruction === null)
      ? goal
      : Math.min(orbit.distance, easeBoom(distance, goal, dt));
    newView = false;
    place(distance, orbit.yaw, orbit.pitch, orbit.fov);
    guard.update(distance, distance > goal + 0.001);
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
    playerDepth: guard.playerDepth,
    home: (on) => reset(on),
    look,
    sample(snapshot) {
      if (atHome || capture) return;
      const player = snapshot.actors?.find((actor) => actor.id === "player");
      if (player) follow(player.facing, player.turn, snapshot);
    },
    resetCamera() {
      if (!atHome && !capture) reset(false, lastFacing);
    },
    cameraState() {
      const direction = new T.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
      return {
        heading: Math.atan2(direction.x, -direction.z),
        pitch: Math.asin(-direction.y),
        distance: camera.position.distanceTo(focus),
        requested: atHome || capture ? camera.position.distanceTo(focus) : desired,
        obstruction,
        focus: focus.toArray(),
        position: camera.position.toArray(),
      };
    },
    zoom(out) {
      if (atHome || capture) return;
      desired = clamp((desired + 4) * Math.exp(out ? 0.105 : -0.105) - 4, shoulderDistance, framing.maxDistance);
    },
    view(view) {
      reset(false);
      if (view === "play") return;
      if (typeof view === "string") {
        capture = views[view];
        if (!capture) throw new Error("Unknown view: " + view);
        if (view.startsWith("warrior_")) capture.lookAt = fighter.position.toArray();
        if (view.startsWith("target_")) capture.lookAt = target.root.position.toArray();
        target.root.visible = !view.startsWith("warrior_");
        fighter.visible = !view.startsWith("target_");
      } else capture = view;
    },
    update(frame) {
      if (!capture && !atHome) return updatePlay(frame);
      guard.update(0);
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
