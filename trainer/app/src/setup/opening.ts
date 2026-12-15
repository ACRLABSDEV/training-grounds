import type { Stance, TrainerConfig, TrainerEngine } from "../../../contracts/engine";
import type { App } from "../controller";
import { slotNumber } from "../input/binds";
import { primaryAction, resolveSlot } from "../input/macros";
import { movementBinds } from "../input/movement";

export const mouseDefaults = "Trainer defaults let you drag to orbit or steer, hold both mouse buttons to run and hold the right button while turning to strafe.";

export function scriptedOpening(engine: TrainerEngine, config: TrainerConfig) {
  const session = engine.createSession(config, 1, "autopilot");
  try {
    const initial = session.snapshot();
    const steps: { time: number; command: string }[] = [];
    if (initial.phase === "prepull") {
      for (const event of session.advance(5)) {
        if (event.kind !== "cast") continue;
        steps.push({ time: event.elapsed ?? event.t, command: event.command });
        if (["charge", "intercept", "walk"].includes(event.command)) break;
      }
    }
    return { steps, rage: initial.rage };
  } finally {
    session.dispose();
  }
}

export function keyName(key: string) {
  return key.replace("ALT-", "Alt+").replace("SHIFT-", "Shift+").replace("CTRL-", "Ctrl+")
    .replace("META-", "Cmd+").replace("MOUSEWHEELUP", "Wheel up").replace("MOUSEWHEELDOWN", "Wheel down")
    .replace("SPACE", "Space").replace("`", "Backtick").replace(/-$/, "Minus");
}

export function practiceKeys(app: App, combat: boolean, stance: Stance = app.setup.current.snapshot.stance) {
  const { profile } = app;
  const { lookup, equipped, snapshot, slots } = app.setup.current;
  const keys = new Map<string, string>();
  for (const bind of profile.binds) {
    const slot = slotNumber(bind.command, profile.stancePages, stance);
    if (slot == null || !slots[slot]) continue;
    const { steps } = resolveSlot(profile, slots[slot], {
      stance, combat, equipped, offHandName: snapshot.equipment?.offHandName,
    });
    const mark = steps.find((step) => step.mark && !step.skip);
    if (mark && !keys.has(mark.action)) keys.set(mark.action, keyName(bind.key));
    const name = primaryAction(steps);
    const command = name && lookup(name);
    if (!command || command.stances && !command.stances.includes(stance) || keys.has(command.id)) continue;
    keys.set(command.id, keyName(bind.key));
  }
  return keys;
}

export function movementKeys(app: App) {
  const movement = movementBinds(app.profile);
  const key = (command: string) => {
    const bind = movement.find((bind) => bind.command === command) ??
      app.profile.binds.find((bind) => bind.command === command);
    return bind ? keyName(bind.key) : "Unbound";
  };
  return {
    forward: key("MOVEFORWARD"), back: key("MOVEBACKWARD"), left: key("TURNLEFT"), right: key("TURNRIGHT"),
    strafeLeft: key("STRAFELEFT"), strafeRight: key("STRAFERIGHT"), jump: key("JUMP"), autorun: key("TOGGLEAUTORUN"),
    zoomIn: key("CAMERAZOOMIN"), zoomOut: key("CAMERAZOOMOUT"), target: key("TARGETNEARESTENEMY"),
    defaults: movement.filter((bind) => bind.origin === "default").map((bind) => keyName(bind.key)),
    confirmed: movement.filter((bind) => bind.origin === "owner-confirmed").map((bind) => keyName(bind.key)),
  };
}
