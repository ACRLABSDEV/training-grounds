import type { PressResult } from "../../../contracts/engine";

export const refusalWindow = 1.2;

const controls = new Set([
  "heroic_strike",
  "cleave",
  "start_attack",
  "stop_attack",
  "stop_casting",
  "walk",
]);

function canRepeat(command: string) {
  return !controls.has(command) && !command.endsWith("_stance") && !command.startsWith("equip_");
}

export function repeatTracker() {
  let last: { command: string; elapsed: number } | undefined;
  return {
    reset() {
      last = undefined;
    },
    release({ command }: PressResult, elapsed: number) {
      if (canRepeat(command)) last = { command, elapsed };
    },
    observe({ command, outcome, reason, clearedSwing }: PressResult, elapsed: number) {
      if (
        last?.command === command &&
        outcome === "denied" &&
        (reason === "gcd" || reason === "cooldown") &&
        elapsed > last.elapsed &&
        elapsed <= last.elapsed + 0.4 + 1e-9
      ) {
        return true;
      }
      last =
        outcome === "cast" && !clearedSwing && canRepeat(command)
          ? { command, elapsed }
          : undefined;
      return false;
    },
  };
}
