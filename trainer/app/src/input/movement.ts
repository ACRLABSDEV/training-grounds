import type { MotionInput } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import type { LookInput } from "../../../contracts/scene";

const confirmed = {
  Q: "TURNLEFT",
  E: "TURNRIGHT",
  A: "STRAFELEFT",
  D: "STRAFERIGHT",
} as const;
const defaults = {
  W: "MOVEFORWARD",
  S: "MOVEBACKWARD",
  SPACE: "JUMP",
} as const;
const actions = new Set<string>([...Object.values(defaults), ...Object.values(confirmed), "TOGGLEAUTORUN"]);

export function movementBinds(profile: Pick<Profile, "binds">) {
  const imported = (key: string) => profile.binds.find((bind) => bind.key === key);
  return [
    ...Object.entries({ ...defaults, ...confirmed })
      .filter(([key]) => !imported(key))
      .map(([key, command]) => ({
        key, command, origin: key in confirmed ? "owner-confirmed" as const : "default" as const,
      })),
    ...profile.binds.filter((bind) => imported(bind.key) === bind && actions.has(bind.command))
      .map(({ key, command, origin }) => ({
        key, command, origin: origin === "bindings-file" ? "saved" as const :
          origin === "client-default" ? "default" as const : "owner-confirmed" as const,
      })),
  ];
}

function physicalKey(key: string) {
  return key.replace(/^(?:(?:SHIFT|CTRL|ALT|META)-)+/, "");
}

export function movement(
  profile: Pick<Profile, "binds">,
  send: (input: MotionInput) => void,
  look: (input: LookInput) => number | undefined,
) {
  const binds = new Map(movementBinds(profile).map(({ key, command }) => [key, command]));
  const assigned = new Set(profile.binds.map(({ key }) => key));
  const held = new Map<string, string>();
  let autorun = false;
  let left = false;
  let right = false;
  const keys = new Set<string>();
  let axes = { forward: 0, strafe: 0, turn: 0 };
  function updateAxes() {
    keys.clear();
    for (const command of held.values()) keys.add(command);
    const turn = Number(keys.has("TURNRIGHT")) - Number(keys.has("TURNLEFT"));
    const strafe = Number(keys.has("STRAFERIGHT")) - Number(keys.has("STRAFELEFT"));
    axes = {
      forward: Number(autorun || (left && right) || keys.has("MOVEFORWARD")) - Number(keys.has("MOVEBACKWARD")),
      strafe: Math.sign(strafe + (right ? turn : 0)),
      turn: right ? 0 : turn,
    };
  }
  function binding(chord: string) {
    return binds.get(chord) ?? (!assigned.has(chord) ? binds.get(physicalKey(chord)) : undefined);
  }
  function press(chord: string) {
    const key = physicalKey(chord);
    const command = binding(chord);
    if (!command) return false;
    if (command === "JUMP") {
      send({ ...axes, jump: true });
    } else {
      if (command === "TOGGLEAUTORUN") autorun = !autorun;
      else {
        if (command === "MOVEFORWARD" || command === "MOVEBACKWARD") autorun = false;
        held.set(key, command);
      }
      updateAxes();
      send(axes);
    }
    return true;
  }
  function release(key: string) {
    if (!held.delete(physicalKey(key))) return false;
    updateAxes();
    send(axes);
    return true;
  }
  function mouse(input: LookInput) {
    const edge = input.left !== left || input.right !== right;
    const prior = axes;
    if (edge && input.left && input.right) autorun = false;
    left = input.left;
    right = input.right;
    if (edge) updateAxes();
    const facing = look(input);
    if (right && facing !== undefined && Number.isFinite(facing)) send({ ...axes, facing });
    else if (prior.turn !== axes.turn || prior.strafe !== axes.strafe || prior.forward !== axes.forward) send(axes);
  }
  function reset() {
    if (left || right) look({ left: false, right: false, dx: 0, dy: 0 });
    left = right = autorun = false;
    held.clear();
    updateAxes();
    send(axes);
  }
  return {
    press, release, mouse, reset, binding,
    busy: () => !!held.size || autorun || left || right,
    state: () => ({ ...axes, autorun, left, right }),
  };
}
