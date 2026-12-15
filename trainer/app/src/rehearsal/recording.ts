import type {
  CombatEvent, GroundPoint, MotionInput, Session, SessionReport, Snapshot, TrainerConfig, TrainerEngine,
} from "../../../contracts/engine";
import { scriptedOpening } from "../setup/opening";
import { canResume, type RehearsalPlan } from "./plan";

type Frame = { seconds: number; t: number; stamp: string; events?: string };
type Call = Frame | { command: string; result: string; point?: GroundPoint } | { motion: MotionInput } | "start";
type MotionFrame = Omit<Snapshot, "commands">;

function stamp(s: MotionFrame) {
  const player = s.actors?.find((actor) => actor.id === "player");
  return [
    s.elapsed, s.t, s.started, s.finished, s.rage, s.stance, s.damage, s.attackPower, s.gcd.remaining,
    s.swing.main.remaining, s.swing.off?.remaining, s.overpowerWindow, s.castRemaining, s.inExecute,
    s.heroicStrikeQueued, s.cleaveQueued, s.autoAttacking, s.equipment?.offHandId, s.playerHealth?.current,
    player?.position.x, player?.position.y, player?.position.z, player?.facing, s.inMelee, s.facingTarget,
  ].join("/");
}

function eventsOf(events: CombatEvent[]) {
  return events.length ? JSON.stringify(events) : undefined;
}

function matchesPrefix(call: Frame, events: CombatEvent[], frame: Snapshot) {
  const all: CombatEvent[] = call.events ? JSON.parse(call.events) : [];
  const prefix = all.filter((event) => (event.elapsed ?? event.t) <= (frame.elapsed ?? frame.t));
  return prefix.length === events.length && events.every((event, index) => {
    const expected = prefix[index];
    if (Math.abs((event.elapsed ?? event.t) - (expected.elapsed ?? expected.t)) > 1e-8 ||
        Math.abs(event.t - expected.t) > 1e-8) return false;
    return JSON.stringify({ ...event, elapsed: expected.elapsed, t: expected.t }) === JSON.stringify(expected);
  });
}

export function recording(engine: TrainerEngine, config: TrainerConfig, seed: number) {
  const original = structuredClone(config);
  const calls: Call[] = [];
  let finished: SessionReport | undefined;
  let dismiss: (() => void) | undefined;
  function clearGoal() {
    dismiss?.();
    dismiss = undefined;
  }

  function capture(session: Session): Session {
    let full: Snapshot | undefined;
    let partial: MotionFrame | undefined;
    function invalidate() {
      full = partial = undefined;
    }
    function snapshot() {
      return full ??= session.snapshot();
    }
    function motionFrame() {
      if (full) return full;
      return partial ??= session.motionFrame?.() ?? snapshot();
    }
    function send(command: string, point?: GroundPoint) {
      invalidate();
      const press = point ? session.pressAt!(command, point) : session.press(command);
      calls.push({ command, result: JSON.stringify(press), point: point && { ...point } });
      return press;
    }
    return {
      start() {
        invalidate();
        calls.push("start");
        session.start();
      },
      motion: session.motion && ((input) => {
        invalidate();
        calls.push({ motion: { ...input } });
        session.motion!(input);
      }),
      press: send,
      pressAt: session.pressAt && send,
      advance(seconds, intermediate) {
        invalidate();
        const events = session.advance(seconds);
        const frame = intermediate && !events.length ? motionFrame() : snapshot();
        if (dismiss && frame.started && frame.t >= 5) clearGoal();
        calls.push({ seconds, t: frame.started ? frame.t : -1, stamp: stamp(frame), events: eventsOf(events) });
        return events;
      },
      motionFrame,
      snapshot,
      advise: () => session.advise(),
      finish() {
        clearGoal();
        invalidate();
        return finished = session.finish();
      },
      dispose() {
        clearGoal();
        session.dispose();
      },
    };
  }

  function beforeHandoff(index: number, plan: RehearsalPlan) {
    if (plan.kind !== "pause" && (plan.testedAt === undefined || plan.testedAt <= plan.at)) return false;
    for (let i = index + 1; i < calls.length; i++) {
      const next = calls[i];
      if (typeof next === "object" && "seconds" in next) return next.t <= plan.at + 1e-8;
    }
    return false;
  }

  function restore(plan: RehearsalPlan) {
    if (!finished || finished.timeline !== plan.timeline || finished.seed !== seed ||
        finished.mode !== "manual" || finished.replay) return;
    const session = engine.createSession(original, seed, "manual");
    const prior: string[] = [];
    let keep = false;
    try {
      if (plan.kind === "opener") {
        session.advance(0);
        const frame = session.snapshot();
        if (frame.phase !== "prepull" || !frame.commands[plan.command]?.usable) return;
        const { steps } = scriptedOpening(engine, original);
        const timing = steps.map((step) => step.time);
        keep = true;
        return { session, prior, frame, timing };
      }
      let last: Frame | undefined;
      for (const [index, call] of calls.entries()) {
        if (call === "start") {
          session.start();
        } else if ("motion" in call) {
          if (!session.motion) return;
          session.motion(call.motion);
        } else if ("command" in call) {
          const press = call.point ? session.pressAt?.(call.command, call.point) : session.press(call.command);
          if (!press || JSON.stringify(press) !== call.result) return;
        } else {
          const split = call.t > plan.at + 0.05 || call.t >= plan.end;
          let seconds = call.seconds;
          if (split) {
            const previous = session.snapshot();
            if (last && stamp(previous) !== last.stamp) return;
            const remaining = previous.started ? plan.at - previous.t :
              (plan.timeline.pullAt ?? 0) + plan.at - (previous.elapsed ?? 0);
            seconds = Math.min(seconds, Math.max(0, remaining + 1e-8));
          }
          const events = session.advance(seconds);
          if (!split && eventsOf(events) !== call.events) return;
          for (const event of events) if (event.kind === "cast") prior.push(event.command);
          if (call.t + 1e-8 >= plan.at) {
            const frame = session.snapshot();
            if (split ? !matchesPrefix(call, events, frame) : stamp(frame) !== call.stamp) return;
            if ((split || !beforeHandoff(index, plan)) && canResume(plan, frame)) {
              keep = true;
              return { session, prior, frame };
            }
            if (split) return;
          }
          last = call;
        }
      }
    } finally {
      if (!keep) session.dispose();
    }
  }

  return { capture, restore, clearGoal, remind(close?: () => void) {
    clearGoal();
    dismiss = close;
  } };
}
