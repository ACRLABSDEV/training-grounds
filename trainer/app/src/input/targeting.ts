import type { CommandInfo, Snapshot, Vec3 } from "../../../contracts/engine";
import type { ScenePick } from "../../../contracts/scene";

export type TargetPick = ScenePick;
type Selection = "target" | null;
export type TargetMarker = 7 | 8;
type State = Pick<Snapshot, "actors" | "autoAttacking" | "finished" | "targetHealthPct">;
export type TargetResult = {
  handled: boolean;
  selected: Selection;
  marker: TargetMarker | null;
  attack?: boolean;
  ground?: Vec3;
  message?: string;
  denied?: boolean;
};

const directed = new Set([
  "charge", "intercept", "bloodthirst", "execute", "overpower", "hamstring", "rend", "sunder_armor",
  "taunt", "intimidating_shout", "pummel", "shield_bash", "revenge", "disarm", "mocking_blow",
  "spearing_strike", "victory_rush", "slam",
]);

export function needsTarget(command: Pick<CommandInfo, "id">) {
  return directed.has(command.id);
}

function enemy(state: State) {
  if (state.finished) return;
  if (!state.actors) return state.targetHealthPct > 0 ? "Training dummy" : undefined;
  return state.actors.find((actor) => actor.id === "target" && actor.health > 0)?.name;
}

export function createTargeting() {
  let selected: Selection = "target";
  let marker: TargetMarker | null = null;

  function result(fields: Partial<TargetResult>): TargetResult {
    return { handled: true, selected, marker, ...fields };
  }

  function acquire(state: State, attack = false) {
    const name = enemy(state);
    if (!name) {
      selected = null;
      return result({ denied: true, message: "No living enemy in the yard" });
    }
    selected = "target";
    return result(attack ? { attack: true } : { message: "Target · " + name });
  }

  function command(name: string, state: State): TargetResult {
    switch (name) {
      case "TARGETNEARESTENEMY":
        return acquire(state);
      case "TARGETNEARESTENEMYPLAYER":
        return result({ denied: true, message: "No enemy players in solo practice" });
      case "INTERACTTARGET":
        return result({
          denied: true,
          message: selected && enemy(state) ? "The training dummy has no interaction" : "No target selected",
        });
      case "TOGGLEPINGLISTENER":
      case "PINGATTACK":
      case "PINGWARNING":
        return result({ message: "No group to ping in solo practice" });
      case "start_attack":
        return acquire(state, true);
      case "CLEARTARGET":
        selected = null;
        return result({ message: "Target cleared", attack: state.autoAttacking ? false : undefined });
      default:
        return result({ handled: false });
    }
  }

  function mouseover(pick: TargetPick | undefined, state: State) {
    return !!pick?.target && pick.actorId !== "player" && !!enemy(state);
  }

  function mark(value: TargetMarker, hovered: boolean, state: State): TargetResult {
    if (!enemy(state)) return result({ denied: true, message: "No living enemy in the yard" });
    if (!selected && !hovered) return result({ denied: true, message: "No target selected" });
    marker = value;
    return result({ message: value === 7 ? "Target mark · Cross" : "Target mark · Skull" });
  }

  function click(button: number, pick: TargetPick | undefined, state: State): TargetResult {
    if ((button === 0 || button === 2) && mouseover(pick, state)) return acquire(state);
    return result({ handled: false });
  }

  function aim(pick: TargetPick | undefined, state: State): TargetResult {
    const ground = pick?.ground;
    if (state.finished) return result({ denied: true, message: "Practice has ended" });
    if (!ground || !Number.isFinite(ground.x) || !Number.isFinite(ground.z))
      return result({ denied: true, message: "Point at the ground in the yard" });
    return result({ ground: { x: ground.x, y: 0, z: ground.z } });
  }

  return {
    get selected() { return selected; },
    get marker() { return marker; },
    reset(value: Selection = "target", previousMarker: TargetMarker | null = null) {
      selected = value;
      marker = previousMarker;
    },
    command, click, mouseover, mark, aim,
  };
}
