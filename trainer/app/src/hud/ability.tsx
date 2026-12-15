import type { CommandInfo, DenyReason, Snapshot, Timer } from "../../../contracts/engine";
import { useMemo } from "react";
import { cooldownSeconds, track } from "./live";
import "./ability.css";

export type Activity = {
  mode?: string;
  fury?: string;
  held?: string;
  advised?: string | null;
  interrupt?: CommandInfo;
  stopClearsQueue?: boolean;
};

const talents: Record<string, number> = { "Reckless Swings": 9, "Death Wish": 12, Bloodthirst: 17 };

export function inCombat(s: Snapshot) {
  return !s.finished && (s.phase ? s.phase === "fight" : s.started);
}

export function practiceComplete(s: Snapshot) {
  return s.finished || s.t >= s.duration;
}

const legacyMelee = new Set([
  "Bloodthirst",
  "Whirlwind",
  "Execute",
  "Overpower",
  "Hamstring",
  "Rend",
  "Sunder Armor",
]);

function beyondRange(command: CommandInfo, s: Snapshot, reason?: DenyReason) {
  if (reason === "out_of_range") return true;
  if (s.inMelee !== undefined) return false;
  if (command.name === "Charge" || command.name === "Intercept")
    return s.distance !== undefined && (s.distance < 8 || s.distance > 25);
  return legacyMelee.has(command.name) && ((s.distance ?? 0) > 5 || (inCombat(s) && !!s.travel));
}

function availability(
  name: string,
  command: CommandInfo | undefined,
  s: Snapshot,
  activity: Activity,
  distant: boolean,
  reason?: DenyReason,
) {
  if (!name) return "empty";
  if (name === "Heroic Strike" && s.heroicStrikeQueued) return "queued";
  if (name === "Cleave" && s.cleaveQueued) return "queued";
  if (!command || reason === "not_modeled") return "not modeled";
  if (name.toLowerCase() === s.stance + " stance") return "active";
  if (command.id === activity.held) return "queued";
  const state = s.commands[command.id];
  if (!state) return "not modeled";
  if (reason === "no_on_use") return "passive";
  if (reason === "swing_queued") return "unavailable";
  if (
    command.id === "stop_casting" &&
    s.autoAttacking === false &&
    !s.castRemaining &&
    !(activity.stopClearsQueue && (s.heroicStrikeQueued || s.cleaveQueued))
  ) return "stopped";
  if (distant) return "out_of_range";
  if (reason === "wrong_facing") return reason;
  if (state.cooldown.remaining > 0) return "cooling";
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
    reason &&
    reason !== "gcd" &&
    !(activity.mode === "autopilot" && reason === "unavailable")
  )
    return reason;
  if (s.rage < (command.rageCost ?? 0)) return "rage";
  return state.reason === "gcd" || activity.mode === "autopilot" ? "ready" : "unavailable";
}

export function angle(timer?: Timer) {
  if (!timer?.total || timer.remaining <= 0) return 0;
  return Math.min(360, (360 * timer.remaining) / timer.total);
}

function sweepAngle(own?: Timer, global?: Timer) {
  return angle((own?.remaining ?? 0) > (global?.remaining ?? 0) ? own : global);
}

export function ability(
  name: string,
  command: CommandInfo | undefined,
  s: Snapshot,
  activity: Activity,
) {
  const lock = command && s.commands[command.id];
  const reason = lock?.underlyingReason ?? lock?.reason;
  const distant = !!command && beyondRange(command, s, reason);
  const state = availability(name, command, s, activity, distant, reason);
  const short =
    !lock?.usable &&
    state !== "queued" &&
    state !== "unavailable" &&
    state !== "not modeled" &&
    state !== "talent" &&
    (command?.rageCost ?? 0) > s.rage;
  const own =
    command && state !== "active" && !(state === "queued" && command.kind === "attack")
      ? lock?.cooldown
      : undefined;
  const global = command?.onGcd ? s.gcd : undefined;
  const sweep = sweepAngle(own, global);
  const queueable = !!lock?.queueable && !lock.usable && state !== "queued" && state !== "active";
  const opportunity =
    (name === "Overpower" && s.overpowerWindow > 0) || (name === "Execute" && s.inExecute);
  const highlight =
    command && activity.advised === command.id && (state === "ready" || state === "stance")
      ? "advised"
      : opportunity
        ? "opportunity"
        : undefined;
  return { state, distant, sweep, short, seconds: cooldownSeconds(own?.remaining ?? 0), highlight, queueable };
}

export function describe(state: string, sweep: number, name?: string) {
  switch (state) {
    case "ready":
      return sweep ? "ready after GCD" : "ready";
    case "aim":
      return "point at the ground in the yard";
    case "mouseover":
      return "select or point at a living target";
    case "select":
      return "select a living target";
    case "rage":
      return "not enough rage";
    case "stance":
      return "wrong stance";
    case "not modeled":
      return "not in practice";
    case "passive":
      return "no on-use effect";
    case "stopped":
      return "auto attack is off and nothing is queued";
    case "needs_kill":
      return "needs a recent kill";
    case "needs_defense":
      return "block, dodge or parry first";
    case "wrong_facing":
      return "turn to face the target";
    case "moving":
      return "stop moving to cast";
    case "traveling":
      return "wait for travel to finish";
    case "shield_required":
      return "requires a shield";
    case "two_handed":
      return "both hands occupied";
    case "health":
      return "health requirement";
    case "talent":
      return "requires a talent";
    case "in_combat":
      return "only out of combat";
    case "unavailable":
      return name === "Overpower" ? "wait for a dodge" : name === "Execute" ? "outside execute range" : "unavailable";
    default:
      return state.replaceAll("_", " ");
  }
}

export function LockMark({ state, name }: { state: string; name: string }) {
  if (state === "stance") {
    return (
      <svg className="lock-mark stance" viewBox="0 0 16 14" aria-hidden="true">
        <path d="M1 4L8 1L15 4V7L8 4L1 7ZM1 10L8 7L15 10V13L8 10L1 13Z"
          stroke="#241106" strokeWidth="2.4" strokeLinejoin="round" paintOrder="stroke" />
      </svg>
    );
  }
  if (state === "out_of_range") {
    return (
      <svg className="lock-mark range" viewBox="0 0 16 12" aria-hidden="true">
        <path d="M1 6L6 1V4H10V1L15 6L10 11V8H6V11Z" fill="#ff8265" stroke="#240716"
          strokeWidth="2.5" strokeLinejoin="round" paintOrder="stroke" />
      </svg>
    );
  }
  if (state === "unavailable" && (name === "Execute" || name === "Overpower")) {
    return (
      <svg className="lock-mark waiting" viewBox="0 0 12 14" aria-hidden="true">
        <path fill="#1e1427" stroke="#1e1427" strokeWidth="2" d="M1 1H11V4L8 7L11 10V13H1V10L4 7L1 4Z" />
        <path fill="#fff0a1" d="M1 1H11V3H10V4L7 7L10 10V11H11V13H1V11H2V10L5 7L2 4V3H1ZM3 11H9L6 8Z" />
      </svg>
    );
  }
  const mark =
    state === "wrong_facing" ? "turn" :
    state === "aim" || state === "mouseover" || state === "select" ? "aim" :
    state === "health" ? "health" :
    state === "shield_required" ? "shield" : undefined;
  if (!mark) return null;
  return <i className={"lock-mark " + mark} aria-hidden="true" />;
}

function shadow(degrees: number) {
  const edge = 360 - degrees;
  return `conic-gradient(transparent ${edge}deg, #ffe4ae9e 0 ${edge + 3}deg, #00000080 0)`;
}

type SweepProps = { degrees: number; command?: CommandInfo; own?: boolean };

function Arc({ degrees, command, own }: SweepProps) {
  const active = degrees > 0;
  const update = useMemo(() => {
    if (!command || !active) return;
    const angleFor = (frame: Snapshot) => sweepAngle(
      own ? frame.commands[command.id]?.cooldown : undefined,
      command.onGcd ? frame.gcd : undefined,
    );
    return track<HTMLElement>((node, s, prior) => {
      if (practiceComplete(s)) return;
      const next = angleFor(s);
      if (!prior || next !== angleFor(prior)) node.style.background = shadow(next);
    });
  }, [command, own, active]);
  return (
    <i
      ref={update}
      className="sweep"
      aria-hidden="true"
      style={active ? { background: shadow(degrees) } : undefined}
    />
  );
}

export function Sweep(props: SweepProps) {
  return props.command?.onGcd || props.degrees > 0 ? <Arc {...props} /> : null;
}
