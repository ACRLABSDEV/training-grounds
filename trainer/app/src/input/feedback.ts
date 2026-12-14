import type { CommandInfo, DenyReason, PressResult, Snapshot } from "../../../contracts/engine";

export function pressMessage(command: CommandInfo, press: PressResult, state: Snapshot) {
  switch (command.id) {
    case "start_attack":
    case "stop_attack":
      return "Auto attack · " + (state.autoAttacking ? "on" : "off");
    case "stop_casting":
      if (state.heroicStrikeQueued) return "Stop · Heroic Strike still queued";
      if (state.cleaveQueued) return "Stop · Cleave still queued";
      return press.clearedSwing ? "Stop · queue cleared" : "Stop · nothing queued";
    case "heroic_strike":
    case "cleave": {
      const held = command.id === "heroic_strike" ? state.heroicStrikeQueued : state.cleaveQueued;
      return command.name + " · " + (held ? "queued" : "canceled");
    }
    default: return command.name + " · " + press.outcome;
  }
}

export function explain(reason: DenyReason, state: Snapshot, command?: CommandInfo,
  keys?: Map<string, string>, stopClears = true) {
  const id = command?.id ?? "";
  const seconds = (n: number) => n > 0 ? ` · ${n.toFixed(1)} s` : "";
  switch (reason) {
    case "gcd": return "Global cooldown" + seconds(state.gcd.remaining);
    case "cooldown": return state.castRemaining
      ? "Still casting" + seconds(state.castRemaining)
      : "On cooldown" + seconds(state.commands[id]?.cooldown.remaining ?? 0);
    case "rage": return `Not enough rage · needs ${command?.rageCost ?? 0}, has ${Math.floor(state.rage)}`;
    case "out_of_range": return id === "charge" || id === "intercept"
      ? "Out of range · needs 8–25 yd" : "Out of melee range";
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
