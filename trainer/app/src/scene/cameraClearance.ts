import * as T from "three";

const { clamp } = T.MathUtils;

function separates(a: T.Vector3, b: T.Vector3, c: T.Vector3, x: number, z: number, half: number) {
  const nx = b.z - a.z;
  const nz = a.x - b.x;
  const opposite = nx * (c.x - a.x) + nz * (c.z - a.z);
  const center = nx * (x - a.x) + nz * (z - a.z);
  const radius = half * (Math.abs(nx) + Math.abs(nz));
  return center - radius > Math.max(0, opposite) || center + radius < Math.min(0, opposite);
}

export function yardClearance(yard: T.Group) {
  yard.updateWorldMatrix(true, true);
  const bounds = new T.Box3().setFromObject(yard);
  if (bounds.isEmpty()) return () => null;
  const extent = bounds.getSize(new T.Vector3());
  const cell = Math.max(0.18, extent.x / 1536, extent.z / 1536);
  const margin = 0.22;
  const floor = 0.75;
  const layer = Math.max(0.23, (bounds.max.y - floor + margin) / 31);
  const width = Math.ceil(extent.x / cell) + 6;
  const depth = Math.ceil(extent.z / cell) + 6;
  const columns = new Uint32Array(width * depth);
  const top = new Uint16Array(width * depth);
  const column = (x: number) => Math.floor((x - bounds.min.x) / cell) + 3;
  const row = (z: number) => Math.floor((z - bounds.min.z) / cell) + 3;
  const level = (y: number) => Math.floor((y - floor) / layer);
  const box = new T.Box3();
  const half = margin + cell / 2;
  const points = [new T.Vector3(), new T.Vector3(), new T.Vector3()] as const;
  const [a, b, c] = points;
  yard.traverseVisible((node) => {
    if (!(node instanceof T.Mesh) || node.userData.cameraIgnore) return;
    const vertices = node.geometry.attributes.position;
    const indices = node.geometry.index;
    const count = indices?.count ?? vertices.count;
    for (let i = 0; i < count; i += 3) {
      box.makeEmpty();
      for (let j = i; j < i + 3; j++) {
        const vertex = points[j - i]!;
        vertex.fromBufferAttribute(vertices, indices ? indices.getX(j) : j);
        box.expandByPoint(vertex.applyMatrix4(node.matrixWorld));
      }
      if (box.max.y < floor) continue;
      const x0 = column(box.min.x - margin);
      const x1 = column(box.max.x + margin);
      const z1 = row(box.max.z + margin);
      const lo = clamp(level(box.min.y - margin), 0, 31);
      const hi = clamp(level(box.max.y + margin), 0, 31);
      const occupied = (-1 << lo) & (-1 >>> (31 - hi));
      const height = Math.ceil(100 * box.max.y);
      const left = column(box.min.x);
      const right = column(box.max.x);
      const front = row(box.min.z);
      const back = row(box.max.z);
      const diagonal = right - left >= 3 && back - front >= 3;
      for (let z = row(box.min.z - margin); z <= z1; z++) {
        const offset = z * width;
        const dz = Math.max(0, front - z, z - back);
        const cz = bounds.min.z + (z - 2.5) * cell;
        for (let x = x0; x <= x1; x++) {
          if (diagonal) {
            const cx = bounds.min.x + (x - 2.5) * cell;
            if (
              separates(a, b, c, cx, cz, half) ||
              separates(b, c, a, cx, cz, half) ||
              separates(c, a, b, cx, cz, half)
            ) continue;
          }
          columns[offset + x] |= occupied;
          const edge = Math.max(dz, left - x, x - right);
          top[offset + x] = Math.max(top[offset + x], height - Math.floor(100 * cell * edge));
        }
      }
    }
  });

  return (pivot: T.Vector3, yaw: number, pitch: number, distance: number) => {
    const dx = Math.sin(yaw) * Math.cos(pitch);
    const dz = Math.cos(yaw) * Math.cos(pitch);
    const dy = Math.sin(pitch);
    for (let d = 0; d <= distance + margin; d += cell / 2) {
      const height = pivot.y + d * dy;
      const y = level(height);
      if (y > 31) break;
      const x = column(pivot.x + d * dx);
      const z = row(pivot.z + d * dz);
      if (x < 0 || x >= width || z < 0 || z >= depth || y < 0) continue;
      const index = z * width + x;
      if (!(columns[index] & (1 << y))) continue;
      if (height > top[index] / 100 + Math.min(margin, d * 0.03)) continue;
      return Math.max(0, d - margin);
    }
    return null;
  };
}

export function easeBoom(current: number, goal: number, dt: number) {
  if (!dt) return current;
  if (Math.abs(goal - current) < 0.001 || !current || !goal) return goal;
  const limit = 2.7 * dt;
  const speed = goal < current ? 20 : 13;
  const step = Math.log(goal / current) * (1 - Math.exp(-speed * dt));
  return current * Math.exp(clamp(step, -limit, limit));
}

export function protectView(
  yard: T.Group,
  fighter: T.Group,
  target: T.Group,
  size: number,
  lens: T.Camera,
  upper?: T.Object3D,
) {
  const boom = { value: 0 };
  const depthBias = { value: 0 };
  const crossing = { value: 0 };
  const targetCover = { value: 0 };
  const targetShade = { value: 0 };
  const targetPresence = { value: 1 };
  const separation = new T.Vector3();
  const back = new T.Vector3();
  const right = new T.Vector3();
  const treated = new Set<T.Material>();
  function prepareTarget() {
    target.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      for (const surface of [mesh.material].flat()) {
        if (!(surface instanceof T.MeshStandardMaterial) || surface.transparent || treated.has(surface)) continue;
        treated.add(surface);
        const previous = surface.onBeforeCompile;
        const key = surface.customProgramCacheKey() + "/target-view";
        surface.customProgramCacheKey = () => key;
        surface.alphaToCoverage = true;
        surface.onBeforeCompile = function (shader, renderer) {
          previous.call(this, shader, renderer);
          shader.uniforms.targetCover = targetCover;
          shader.uniforms.targetShade = targetShade;
          shader.uniforms.targetPresence = targetPresence;
          shader.fragmentShader = "uniform float targetCover, targetShade, targetPresence;\n" +
            shader.fragmentShader.replace("#include <opaque_fragment>", `
              float targetHeight = cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition);
              outgoingLight *= 1.0 - targetShade * (1.0 - smoothstep(1.86, 2.86, targetHeight));
              float cover = 0.82 * targetCover * smoothstep(0.1, 0.9, targetHeight);
              diffuseColor.a = opacity * (1.0 - cover) * targetPresence;
              #include <opaque_fragment>
            `);
        };
        surface.needsUpdate = true;
      }
    });
  }
  function prepare(root: T.Group, actor: boolean) {
    root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      for (const surface of [mesh.material].flat()) {
        if (!(surface instanceof T.MeshStandardMaterial) || surface.name === "Footwork") continue;
        if (treated.has(surface)) continue;
        treated.add(surface);
        const previous = surface.onBeforeCompile;
        const key = surface.customProgramCacheKey() + (actor ? "/actor-view" : "/yard-view");
        surface.customProgramCacheKey = () => key;
        surface.onBeforeCompile = function (shader, renderer) {
          previous.call(this, shader, renderer);
          if (actor) {
            shader.uniforms.playBias = depthBias;
            shader.uniforms.playCrossing = crossing;
            shader.vertexShader = "uniform float playBias, playCrossing;\n" +
              shader.vertexShader.replace("#include <project_vertex>", `
                #include <project_vertex>
                if (playCrossing > 0.0) {
                  gl_Position.z = gl_Position.w * (-0.98 + 0.04 * gl_Position.w / playCrossing);
                } else {
                  gl_Position.z += projectionMatrix[3][2] * playBias;
                }
              `);
            return;
          }
          shader.uniforms.playBoom = boom;
          shader.uniforms.playScale = { value: size };
          shader.fragmentShader = "uniform float playBoom, playScale;\n" +
            shader.fragmentShader.replace("#include <color_fragment>", `
              #include <color_fragment>
              if (playBoom > 0.0 && vViewPosition.z < playBoom) {
                float ahead = (playBoom - vViewPosition.z) / playScale;
                vec2 at = vViewPosition.xy * (playBoom / (playScale * vViewPosition.z));
                at.y -= 0.22;
                float radius = length(at * vec2(1.0, 0.68));
                float cover = 1.0 - smoothstep(1.85, 3.4, radius);
                cover = max(cover, 1.0 - smoothstep(0.3, 2.2, vViewPosition.z));
                float heightAboveGround = cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition);
                cover *= smoothstep(0.64, 0.96, heightAboveGround);
                float fade = cover * smoothstep(0.18, 0.85, ahead);
                float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
                if (fade > grain) discard;
              }
            `);
        };
        surface.needsUpdate = true;
      }
    });
  }
  let ready = false;
  function update(distance: number, blocked = false) {
    if (!ready) {
      prepare(yard, false);
      prepare(fighter, true);
      if (upper) prepareTarget();
      ready = true;
    }
    boom.value = distance;
    crossing.value = blocked ? distance : 0;
    depthBias.value = 0;
    targetCover.value = 0;
    targetShade.value = 0;
    targetPresence.value = 1;
    if (!distance) return;
    if (upper) {
      upper.getWorldPosition(separation);
      const x = lens.position.x - separation.x;
      const y = Math.max(0, lens.position.y - separation.y + 0.46 * size);
      const z = lens.position.z - separation.z;
      const gap = (x * x + y * y + z * z) / (size * size);
      targetPresence.value = T.MathUtils.smoothstep(gap, 1.12 ** 2, 1.42 ** 2);
      target.visible = targetPresence.value > 0;
      separation.y = target.position.y;
    } else separation.copy(target.position);
    if (blocked) return;
    separation.sub(fighter.position);
    const radius = separation.length() / size;
    const overlap = 1 - T.MathUtils.smoothstep(radius, 0.95, 1.62);
    back.setFromMatrixColumn(lens.matrixWorld, 2);
    const ahead = separation.dot(back);
    const offset = separation.addScaledVector(back, -ahead).length();
    targetShade.value = 0.62 * T.MathUtils.smoothstep(-ahead / size, 0.18, 1.24)
      * (1 - T.MathUtils.smoothstep(offset / size, 0.85, 2.15))
      * (1 - T.MathUtils.smoothstep(radius, 2.65, 4.56));
    if ((!overlap && ahead <= 0) || ahead > distance + size) return;
    const foreground = T.MathUtils.smoothstep(ahead / size, 0.16, 1.14) *
      (1 - T.MathUtils.smoothstep(offset / size, 1.5, 2.5));
    right.setFromMatrixColumn(lens.matrixWorld, 0);
    const lateral = Math.abs(separation.dot(right)) / size;
    const obscured = 1 - T.MathUtils.smoothstep(lateral, 0.36, 1.32);
    targetCover.value = Math.max(foreground * obscured, 1 - T.MathUtils.smoothstep(radius, 0.55, 1.15));
    const coverage = Math.min(1, foreground + overlap);
    const lift = Math.min(distance * 0.75, ahead + size * 2) * coverage;
    depthBias.value = lift / (distance - lift);
  }
  function playerDepth(distance: number) {
    return crossing.value > 0 ? 0 : distance / (1 + depthBias.value);
  }
  return { update, playerDepth };
}
