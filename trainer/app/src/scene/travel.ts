import type { ActorView, AreaView, CombatEvent, Snapshot, Vec3 } from "../../../contracts/engine";
import type { SceneActor, SceneEvent, SceneWorld } from "../../../contracts/scene";

export const METRES_PER_YARD = 0.9144;
export const AUTHORED_METRES_PER_YARD = 2.32 / 4.5;

function metres({ x, y, z }: Vec3): Vec3 {
  return { x: x * METRES_PER_YARD, y: y * METRES_PER_YARD, z: z * METRES_PER_YARD };
}

export function sceneActor(view: ActorView): SceneActor {
  return { ...view, position: metres(view.position), velocity: metres(view.velocity) };
}

function sceneArea(area: AreaView): AreaView {
  return { ...area, position: metres(area.position), radius: area.radius * METRES_PER_YARD };
}

function stationary(id: SceneActor["id"], z: number): SceneActor {
  return {
    id,
    position: { x: 0, y: 0, z },
    velocity: { x: 0, y: 0, z: 0 },
    facing: 0,
    grounded: true,
    turn: 0,
  };
}

export function sceneWorld(snapshot: Omit<Snapshot, "commands"> | null, previewZ = 0): SceneWorld {
  const live = snapshot?.actors?.map(sceneActor);
  const target = live?.find((a) => a.id === "target") ?? stationary("target", previewZ);
  let player = live?.find((a) => a.id === "player");
  if (!player) {
    const path = snapshot?.travel;
    const distance = snapshot?.distance ?? 4.5;
    player = stationary("player", target.position.z + distance * METRES_PER_YARD);
    if (path && path.duration > 0) {
      player.velocity.z = ((path.to - path.from) / path.duration) * METRES_PER_YARD;
    }
  }
  const areas = snapshot?.areas?.map(sceneArea) ?? [];
  return { actors: live ?? [player, target], player, target, areas, casts: snapshot?.casts ?? [] };
}

export function sceneEvents(pending: CombatEvent[], snapshot: Snapshot | null, time: number): SceneEvent[] {
  if (!pending.length) return [];
  const pull = pending.findIndex((e) => e.kind === "phase" && e.phase === "start");
  const elapsed = snapshot?.elapsed;
  const offset = snapshot?.started && elapsed !== undefined ? elapsed - snapshot.t : 0;
  return pending.map((event, index) => {
    const eventTime = elapsed === undefined ? time : event.t + (index < pull ? 0 : offset);
    const contactTime = event.elapsed ?? eventTime;
    if (event.kind === "areaStarted" || event.kind === "areaEnded") {
      return { ...event, area: sceneArea(event.area), contactTime };
    }
    return { ...event, contactTime };
  });
}
