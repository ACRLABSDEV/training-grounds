import * as T from "three";
import type { SceneActor, ScenePick } from "../../../contracts/scene";
import { METRES_PER_YARD } from "./travel";

type Section = {
  start: number;
  end: number;
  bounds: Map<number, T.Box3>;
  children?: Section[];
};

function spatialIndex({ index, attributes }: T.BufferGeometry) {
  const { position } = attributes;
  const count = (index?.count ?? position.count) / 3;
  if (count <= 48) return index;
  const center = new T.Vector3();
  const vertex = new T.Vector3();
  const bounds = new T.Box3();
  for (let i = 0; i < position.count; ++i) bounds.expandByPoint(vertex.fromBufferAttribute(position, i));
  const scale = bounds.getSize(new T.Vector3()).clampScalar(1e-9, Infinity);
  const order = new Float64Array(count);
  function spread(value: number) {
    let n = Math.floor(1023 * value) & 1023;
    n = (n | n << 16) & 0x030000ff;
    n = (n | n << 8) & 0x0300f00f;
    n = (n | n << 4) & 0x030c30c3;
    return (n | n << 2) & 0x09249249;
  }
  for (let i = 0; i < count; ++i) {
    center.set(0, 0, 0);
    for (let j = 3 * i; j < 3 * i + 3; ++j)
      center.add(vertex.fromBufferAttribute(position, index ? index.getX(j) : j));
    center.multiplyScalar(1 / 3).sub(bounds.min).divide(scale);
    const morton = spread(center.x) | spread(center.y) << 1 | spread(center.z) << 2;
    order[i] = morton * count + i;
  }
  const result = new Uint32Array(count * 3);
  let offset = 0;
  for (const code of order.sort()) {
    const first = 3 * (code % count);
    for (let i = first; i < first + 3; ++i) result[offset++] = index ? index.getX(i) : i;
  }
  return new T.BufferAttribute(result, 1);
}

function skinnedPicker(skin: T.SkinnedMesh) {
  const { attributes, groups, morphAttributes } = skin.geometry;
  const index = groups.length ? skin.geometry.index : spatialIndex(skin.geometry);
  const { position, skinIndex, skinWeight } = attributes;
  const point = new T.Vector3();
  const bind = skin.skeleton.boneInverses.map(inverse => inverse.clone().multiply(skin.bindMatrix));
  const vertices = index?.count ?? position.count;

  function section(start: number, end: number): Section {
    const bounds = new Map<number, T.Box3>();
    function box(id: number) {
      let extent = bounds.get(id);
      if (!extent) bounds.set(id, extent = new T.Box3());
      return extent;
    }
    if (end - start > 48 * 3) {
      const stride = Math.ceil((end - start) / 12) * 3;
      const children: Section[] = [];
      for (let i = start; i < end; i += stride) {
        const child = section(i, Math.min(end, i + stride));
        children.push(child);
        for (const [id, extent] of child.bounds) box(id).union(extent);
      }
      return { start, end, bounds, children };
    }
    for (let i = start; i < end; i++) {
      const v = index ? index.getX(i) : i;
      for (let j = 0; j < 4; j++) {
        if (!skinWeight.getComponent(v, j)) continue;
        const id = skinIndex.getComponent(v, j);
        box(id).expandByPoint(point.fromBufferAttribute(position, v).applyMatrix4(bind[id]));
      }
    }
    return { start, end, bounds };
  }

  const root = section(0, vertices);
  const geometry = new T.BufferGeometry();
  geometry.index = index;
  geometry.groups = groups;
  geometry.setAttribute("position", position);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), Infinity);
  const surface = new T.Mesh(geometry, skin.material);
  const sampled = new Uint8Array(position.count);
  const positions = new Float64Array(3 * position.count);
  surface.getVertexPosition = (i, p) => {
    if (sampled[i]) return p.fromArray(positions, 3 * i);
    skin.getVertexPosition(i, p).toArray(positions, 3 * i);
    sampled[i] = 1;
    return p;
  };
  const local = new T.Ray();
  const inverse = new T.Matrix4();
  const poses = bind.map(() => new T.Matrix4());
  const bounds = new T.Box3();
  const part = new T.Box3();
  function intersect(node: Section, ray: T.Raycaster, hits: T.Intersection[]) {
    const range = skin.geometry.drawRange;
    const first = Math.max(range.start, node.start);
    const last = Math.min(range.start + range.count, node.end);
    if (last <= first) return;
    if (!morphAttributes.position && node.bounds.size) {
      bounds.makeEmpty();
      for (const [id, box] of node.bounds) bounds.union(part.copy(box).applyMatrix4(poses[id]));
      if (!local.intersectsBox(bounds.expandByScalar(1e-5))) return;
    }
    if (node.children) {
      for (const child of node.children) intersect(child, ray, hits);
    } else {
      geometry.setDrawRange(first, last - first);
      surface.raycast(ray, hits);
    }
  }
  return (ray: T.Raycaster, hits: T.Intersection[]) => {
    sampled.fill(0);
    for (const id of root.bounds.keys())
      poses[id].multiplyMatrices(skin.bindMatrixInverse, skin.skeleton.bones[id].matrixWorld);
    surface.material = skin.material;
    surface.matrixWorld.copy(skin.matrixWorld);
    local.copy(ray.ray).applyMatrix4(inverse.copy(skin.matrixWorld).invert());
    const { start, count } = skin.geometry.drawRange;
    if (index !== skin.geometry.index && (start !== 0 || count < vertices)) {
      geometry.index = skin.geometry.index;
      geometry.setDrawRange(start, count);
      surface.raycast(ray, hits);
    } else {
      geometry.index = index;
      intersect(root, ray, hits);
    }
  };
}

export function picker(
  canvas: HTMLCanvasElement,
  camera: T.PerspectiveCamera,
  roots: Record<SceneActor["id"], T.Group>,
  playerDepth?: (distance: number) => number,
) {
  const ray = new T.Raycaster();
  const cursor = new T.Vector2();
  const forward = new T.Vector3();
  const floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const point = new T.Vector3();
  const hits: T.Intersection[] = [];
  const ids = Object.keys(roots) as SceneActor["id"][];
  const surfaces = new WeakMap<T.SkinnedMesh, ReturnType<typeof skinnedPicker>>();
  function surface(skin: T.SkinnedMesh) {
    let intersect = surfaces.get(skin);
    if (!intersect) surfaces.set(skin, intersect = skinnedPicker(skin));
    return intersect;
  }
  for (const id of ids) roots[id].traverse(node => {
    if (node instanceof T.SkinnedMesh) surface(node);
  });
  return (clientX: number, clientY: number): ScenePick | undefined => {
    const rect = canvas.getBoundingClientRect?.();
    if (!rect?.width || !rect.height) return;
    const u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    if (!(u >= 0 && v >= 0 && u < 1 && v < 1)) return;
    ray.setFromCamera(cursor.set(2 * u - 1, 1 - 2 * v), camera);
    const depth = ray.ray.direction.dot(forward.set(0, 0, -1).transformDirection(camera.matrixWorld));
    ray.near = camera.near / depth;
    ray.far = camera.far / depth;
    const distance = ray.ray.distanceToPlane(floor);
    let ground: ScenePick["ground"];
    if (distance !== null && distance >= ray.near && distance <= ray.far) {
      ray.ray.at(distance, point);
      ground = { x: point.x / METRES_PER_YARD, y: 0, z: point.z / METRES_PER_YARD };
    }
    let actorId: ScenePick["actorId"];
    let nearest = ray.far;
    for (const id of ids) {
      hits.length = 0;
      roots[id].traverseVisible((node) => {
        if (!(node instanceof T.Mesh) || !camera.layers.test(node.layers)) return;
        if (node instanceof T.SkinnedMesh) surface(node)(ray, hits);
        else node.raycast(ray, hits);
      });
      for (const hit of hits) {
        if (hit.distance >= ray.far || !(hit.object instanceof T.Mesh)) continue;
        const materials = hit.object.material;
        const material = Array.isArray(materials) ? materials[hit.face?.materialIndex ?? 0] : materials;
        if (!material?.visible || (material.transparent && material.opacity === 0)) continue;
        const visibleDepth = id === "player" && playerDepth && material instanceof T.MeshStandardMaterial
          ? playerDepth(hit.distance)
          : hit.distance;
        if (visibleDepth >= nearest) continue;
        actorId = id;
        nearest = visibleDepth;
      }
    }
    if (!actorId && !ground) return;
    return { actorId, target: actorId === "target", ground };
  };
}
