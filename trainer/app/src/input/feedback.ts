import type { CommandInfo, DenyReason, PressResult, Snapshot } from "../../../contracts/engine";

export function pressMessage(command: CommandInfo, press: PressResult, state: Snapshot, before?: Snapshot) {
  switch (command.id) {
    case "equip_immovable_object":
    case "equip_frostbite":
      return "Off hand · " + (state.equipment?.offHandName ?? command.name);
    case "start_attack":
    case "stop_attack":
      return "Auto attack · " + (state.autoAttacking ? "on" : "off");
    case "stop_casting": {
      const cast = before?.casts?.find((item) => item.actorId === "player");
      const interrupted = cast && !state.castRemaining ? cast.name + " canceled" : "";
      const queue = state.heroicStrikeQueued ? "Heroic Strike still queued"
        : state.cleaveQueued ? "Cleave still queued" : press.clearedSwing ? "queue cleared" : "";
      return "Stop · " + ([interrupted, queue].filter(Boolean).join(" · ") || "nothing queued");
    }
    case "slam":
      return command.name + " · " + (state.castRemaining && press.outcome === "cast" ? "casting" : press.outcome);
    case "heroic_strike":
    case "cleave": {
      const held = command.id === "heroic_strike" ? state.heroicStrikeQueued : state.cleaveQueued;
      return command.name + " · " + (held ? "queued" : "canceled");
    }
    default: return command.name + " · " + press.outcome;
  }
}

export function explain(reason: DenyReason, state: Snapshot, command?: CommandInfo,
  keys?: Map<string, string>, stopClears = true): string {
  const id = command?.id ?? "";
  const seconds = (n: number) => n > 0 ? ` · ${n.toFixed(1)} s` : "";
  switch (reason) {
    case "gcd": return "Global cooldown" + seconds(state.gcd.remaining);
    case "cooldown": return state.castRemaining
      ? "Still casting" + seconds(state.castRemaining)
      : "On cooldown" + seconds(state.commands[id]?.cooldown.remaining ?? 0);
    case "rage": return `Not enough rage · needs ${command?.rageCost ?? 0}, has ${Math.floor(state.rage)}`;
    case "out_of_range": {
      const dash = id === "charge" || id === "intercept";
      const min = command?.minRange ?? (dash ? 8 : 0);
      const max = command?.maxRange ?? (dash ? 25 : undefined);
      if (!max || (max === 5 && !min)) return "Out of melee range";
      return `Out of range · needs ${min ? min + "–" : ""}${max} yd`;
    }
    case "wrong_facing": return "Turn to face the target";
    case "moving": return command ? `Stand still to cast ${command.name}` : "Stand still to cast";
    case "shield_required": return "Equip a shield first";
    case "two_handed": return "A two-handed weapon occupies both hands";
    case "talent": return `${command?.name ?? "Ability"} requires a talent`;
    case "needs_kill": return "Victory Rush needs a recent kill";
    case "needs_defense": return "Block, dodge or parry to use Revenge";
    case "health": return state.playerHealth && state.playerHealth.current >= state.playerHealth.max
      ? "Already at full health" : "Not enough health";
    case "in_combat": return "Only out of combat";
    case "traveling": return "Already moving to the target";
    case "stance": return "Wrong stance";
    case "no_on_use": return "No on-use effect";
    case "swing_queued": {
      const held = state.cleaveQueued ? "Cleave" : "Heroic Strike";
      const next = keys?.get(command?.name ?? "") ?? command?.name ?? "try again";
      const stop = keys?.get("Stop Casting")?.replace("⇧", "Shift+");
      const change = stopClears ? (stop ? `Stop (${stop})` : "Stop") : "Wait for the swing";
      return `${held} queued · ${change}, then ${next}`;
    }
    case "not_modeled": return "Not modeled in the trainer";
    case "fight_over": return "Fight over";
    case "not_started": return "Start practice first";
    case "unavailable":
      if (id === "overpower") return "Wait for a dodge";
      if (id === "execute") return "Wait for execute range";
      if (id.endsWith("_stance")) return "Already in that stance";
      return "Unavailable with this build";
  }
}
