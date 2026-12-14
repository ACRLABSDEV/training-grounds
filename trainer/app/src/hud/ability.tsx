import type { CommandInfo, Snapshot, Timer } from "../../../contracts/engine";
import "./ability.css";

export type Activity = {
  mode?: string;
  fury?: string;
  held?: string;
  advised?: string | null;
};

const talents: Record<string, number> = { "Reckless Swings": 9, "Death Wish": 12, Bloodthirst: 17 };

export function inCombat(s: Snapshot) {
  return !s.finished && (s.phase ? s.phase === "fight" : s.started);
}

const melee = new Set([
  "Bloodthirst",
  "Whirlwind",
  "Execute",
  "Overpower",
  "Hamstring",
  "Rend",
  "Sunder Armor",
]);

function beyondRange(command: CommandInfo, s: Snapshot) {
  if (s.commands[command.id]?.reason === "out_of_range") return true;
  if (command.name === "Charge" || command.name === "Intercept")
    return s.distance !== undefined && (s.distance < 8 || s.distance > 25);
  return melee.has(command.name) && ((s.distance ?? 0) > 5 || (inCombat(s) && !!s.travel));
}

function availability(
  name: string,
  command: CommandInfo | undefined,
  s: Snapshot,
  activity: Activity,
  distant: boolean,
) {
  if (!name) return "empty";
  if (name.toLowerCase() === s.stance + " stance") return "active";
  if (name === "Heroic Strike" && s.heroicStrikeQueued) return "queued";
  if (name === "Cleave" && s.cleaveQueued) return "queued";
  if (!command) return "not modeled";
  if (command.id === activity.held) return "queued";
  const state = s.commands[command.id];
  if (!state || state.reason === "swing_queued") return "unavailable";
  if (state.cooldown.remaining > 0) return "cooling";
  if (distant) return "out_of_range";
  if (name === "Overpower" && s.overpowerWindow <= 0) return "unavailable";
  if (name === "Execute" && !s.inExecute) return "unavailable";
  if (state.usable) return "ready";
  if (command.stances && !command.stances.includes(s.stance)) return "stance";
  if (
    activity.fury !== undefined &&
    Object.hasOwn(talents, name) &&
    !Number(activity.fury[talents[name]])
  )
    return "unavailable";
  if (
    state.reason &&
    state.reason !== "gcd" &&
    !(activity.mode === "autopilot" && state.reason === "unavailable")
  )
    return state.reason;
  if (s.rage < (command.rageCost ?? 0)) return "rage";
  return state.reason === "gcd" || activity.mode === "autopilot" ? "ready" : "unavailable";
}

export function angle(timer?: Timer) {
  if (!timer?.total || timer.remaining <= 0) return 0;
  return Math.min(360, (360 * timer.remaining) / timer.total);
}

export function ability(
  name: string,
  command: CommandInfo | undefined,
  s: Snapshot,
  activity: Activity,
) {
  const distant = !!command && beyondRange(command, s);
  const state = availability(name, command, s, activity, distant);
  const own =
    command && state !== "active" && !(state === "queued" && command.kind === "attack")
      ? s.commands[command.id]?.cooldown
      : undefined;
  const sweep = angle(own) || (command?.onGcd ? angle(s.gcd) : 0);
  const opportunity =
    (name === "Overpower" && s.overpowerWindow > 0) || (name === "Execute" && s.inExecute);
  const highlight =
    command && activity.advised === command.id
      ? "advised"
      : opportunity
        ? "opportunity"
        : undefined;
  return { state, distant, sweep, seconds: Math.ceil(own?.remaining ?? 0), highlight };
}

export function describe(state: string, sweep: number) {
  switch (state) {
    case "ready":
      return sweep ? "ready after GCD" : "ready";
    case "rage":
      return "not enough rage";
    case "stance":
      return "wrong stance";
    default:
      return state.replaceAll("_", " ");
  }
}

export function Sweep({ degrees }: { degrees: number }) {
  if (!degrees) return null;
  return (
    <i
      className="sweep"
      aria-hidden="true"
      style={{ background: `conic-gradient(transparent ${360 - degrees}deg, #00000080 0)` }}
    />
  );
}
