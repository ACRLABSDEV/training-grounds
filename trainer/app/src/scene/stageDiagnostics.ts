import * as T from "three";
import { renderScale } from "../frameCadence";
import type {
  ActorState,
  CameraModule,
  CameraSetup,
  Point,
  SceneActor,
  SceneDiagnostics,
  SceneEvent,
  SceneWorld,
  Socket,
} from "../../../contracts/scene";

export function adaptiveBuffer(renderer: T.WebGLRenderer, width: number, height: number) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pending: WebGLQuery[] = [];
  const canvas = renderer.domElement;
  const native = renderer.getPixelRatio();
  const target = renderScale(native);
  const crop = CSS.supports("object-view-box", "inset(0)");
  let applied = native;
  let current: WebGLQuery | null = null;

  function resize(scale: number) {
    if (scale === applied) return;
    applied = scale;
    if (!crop) return renderer.setDrawingBufferSize(width, height, scale);
    const w = Math.floor(width * scale), h = Math.floor(height * scale);
    renderer.setViewport(0, (canvas.height - h) / native, w / native, h / native);
    if (scale === native) canvas.style.removeProperty("object-view-box");
    else canvas.style.setProperty("object-view-box",
      `inset(0 ${100 * (1 - w / canvas.width)}% ${100 * (1 - h / canvas.height)}% 0)`);
  }

  function clear() {
    for (const query of pending) gl.deleteQuery(query);
    pending.length = 0;
  }

  function begin(now: number) {
    let ms: number | null | undefined = timer ? undefined : null;
    if (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) clear();
      else {
        current = pending.shift()!;
        ms = gl.getQueryParameter(current, gl.QUERY_RESULT) / 1e6;
      }
    }
    const scale = target(now, ms);
    if (scale !== applied) {
      clear();
      resize(scale);
    }
    if (!timer || pending.length >= 8) return;
    current ??= gl.createQuery();
    if (current) gl.beginQuery(timer.TIME_ELAPSED_EXT, current);
  }

  function end() {
    if (!current) return;
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    pending.push(current);
    current = null;
  }

  return { begin, end, dispose() {
    clear();
    if (crop) resize(native);
  } };
}

function position(node: T.Object3D): Point {
  return new T.Vector3().setFromMatrixPosition(node.matrixWorld).toArray();
}

function screen(point: T.Vector3, camera: T.PerspectiveCamera): Point {
  const ndc = point.clone().project(camera);
  return [(1 + ndc.x) / 2, (1 - ndc.y) / 2, ndc.z];
}

type Face = [T.Vector3, T.Vector3, T.Vector3];

function faces(root: T.Object3D, read: (triangle: Face, bounds: T.Box3) => boolean) {
  const bounds = new T.Box3();
  let done = false;
  root.traverseVisible((mesh) => {
    if (done || !(mesh instanceof T.Mesh)) return;
    const { attributes, index } = mesh.geometry;
    const vertices: T.Vector3[] = [];
    const vertex = (i: number) => {
      const id = index ? index.getX(i) : i;
      return vertices[id] ??= mesh.getVertexPosition(id, new T.Vector3()).applyMatrix4(mesh.matrixWorld);
    };
    const count = index?.count ?? attributes.position.count;
    for (let i = 0; i < count && !done; i += 3) {
      const triangle: Face = [vertex(i), vertex(i + 1), vertex(i + 2)];
      done = read(triangle, bounds.setFromPoints(triangle));
    }
  });
}

export function contact(socket: T.Object3D, target: T.Object3D, camera: T.PerspectiveCamera, time: number) {
  const all = new T.Box3();
  const blade: { triangle: Face; box: T.Box3 }[] = [];
  faces(socket, (triangle, bounds) => {
    blade.push({ triangle, box: bounds.clone() });
    all.union(bounds);
    return false;
  });
  if (!blade.length) return null;
  const ray = new T.Ray();
  const point = new T.Vector3();
  function crosses(edges: Face, plane: Face) {
    for (let i = 0; i < 3; i++) {
      ray.origin.copy(edges[i]);
      ray.direction.subVectors(edges[(i + 1) % 3], edges[i]);
      if (ray.intersectTriangle(...plane, false, point) &&
          point.distanceToSquared(ray.origin) <= ray.direction.lengthSq()) return true;
    }
    return false;
  }
  let hit = false;
  faces(target, (surface, bounds) => {
    if (!all.intersectsBox(bounds)) return false;
    for (const { triangle, box } of blade) {
      if (!box.intersectsBox(bounds)) continue;
      if (crosses(triangle, surface) || crosses(surface, triangle)) {
        hit = true;
        return true;
      }
    }
    return false;
  });
  return hit ? { time, point: point.toArray(), screen: screen(point, camera) } : null;
}

function points<R extends Record<string, T.Object3D | undefined>>(nodes: R) {
  const result = {} as { [K in keyof R]: Point };
  for (const key in nodes) {
    const node = nodes[key];
    if (node) result[key] = position(node);
  }
  return result;
}

export function diagnostics(
  { warrior, target, animation }: CameraSetup,
  view: CameraModule,
  world: SceneWorld,
  recent: readonly SceneEvent[],
  state: Pick<SceneDiagnostics, "time" | "dt" | "motion" | "frozen" | "poses" | "standIn">,
): SceneDiagnostics {
  const { camera } = view;
  const direction = new T.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
  const orbit = view.cameraState?.() ?? {
    heading: Math.atan2(direction.x, -direction.z),
    pitch: -Math.asin(direction.y),
    distance: camera.position.distanceTo(warrior.root.position),
    requested: camera.position.distanceTo(warrior.root.position),
    obstruction: null,
    focus: position(warrior.root),
    position: position(camera),
  };
  function read(actor: SceneActor): ActorState {
    const root = actor.id === "player" ? warrior.root : target.root;
    const [x, y, z] = position(root);
    return {
      ...actor,
      position: { x, y, z },
      rotationY: root.rotation.y,
      screen: screen(new T.Vector3(x, y, z), camera),
      visible: root.visible,
    };
  }
  const tips: Partial<Record<Socket, Point>> = {};
  for (const side of ["hand_l", "hand_r"] as const) {
    warrior.sockets[side]?.traverse((node) => {
      if (/trail_tip/i.test(node.name)) tips[side] = position(node);
    });
  }
  const player = read(world.player);
  const boss = read(world.target);
  return structuredClone({
    ...state,
    camera: { ...orbit, direction: direction.toArray(), fov: camera.fov, aspect: camera.aspect },
    actors: world.actors.map((actor) => actor.id === "player" ? player : boss),
    player,
    target: boss,
    sockets: points(warrior.sockets),
    anchors: points(target.anchors),
    bones: points(Object.fromEntries(warrior.bones)),
    tips,
    rigHeight: warrior.rig?.height,
    clips: warrior.clips.map((clip) => clip.name),
    contacts: [...animation.contacts],
    recentContacts: [...recent],
    footfalls: [...animation.footfalls ?? []],
  });
}
