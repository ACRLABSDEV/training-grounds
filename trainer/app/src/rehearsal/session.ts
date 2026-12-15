import type {
  GroundPoint, MotionInput, PressResult, Session, Snapshot, TrainerConfig, TrainerEngine,
} from "../../../contracts/engine";
import { mountGoal, mountPrompt } from "./Prompt";
import { recording } from "./recording";
import { denialReason } from "../screens/compare";
import type { DrillStep, RehearsalPlan } from "./plan";

const countIn = 2;
const neutral = { forward: 0, strafe: 0, turn: 0 };

type Result = {
  id: string;
  from: number;
  at?: number;
  queuedAt?: number;
  denial?: PressResult["reason"];
  early?: boolean;
  wrong?: boolean;
  completed?: number;
  late?: boolean;
  canceled?: boolean;
  passed?: boolean;
  tries: number;
  successes: number;
  best?: number;
  previousDelay?: number;
};

function attempt(
  session: Session, plan: RehearsalPlan, frame: Snapshot, end: (result?: Result) => void, timing?: number[],
) {
  const opener = plan.kind === "opener";
  const pause = plan.kind === "pause";
  const clock = (s: Snapshot) => opener ? s.elapsed ?? s.t : s.t;
  const result: Result = { id: plan.id, from: clock(frame), tries: 1, successes: 0 };
  let wait = countIn;
  let held: MotionInput | undefined = neutral;
  let candidate: { at: number; queued: boolean } | undefined;
  let moved = false;
  let done = false;
  let current = frame;
  let index = 0;
  let readyAt: number | undefined = pause ? undefined : result.from;
  let nextAttack: DrillStep = plan;
  let sentKey: string | undefined;
  const step = () => plan.steps?.[index] ?? nextAttack;
  const prompt = mountPrompt(plan, (key) => {
    if (done || result.at !== undefined) return;
    if (wait > 0) result.early = true;
    else if (!pause && key && key !== (sentKey ?? step().key) && plan.kind !== "contact") result.wrong = true;
    sentKey = undefined;
  });

  function updatePrompt() {
    if (!prompt || done) return;
    const show = (message: string, state: "ready" | "wait" | "warn") =>
      prompt.show(message, state, step(), index);
    if (pause) {
      const left = (plan.end - current.t).toFixed(1) + " s left";
      if (wait > 0) return show("Keep attacking for " + (plan.end - plan.at).toFixed(1) + " s · wait for Go", "wait");
      if (candidate) return show("Queued · " + left, "wait");
      if (readyAt != null) return show("Go · press now · " + left, "ready");
      return prompt.show("Wait for Go · " + left, "wait", {
        name: "Keep attacking", command: "wait", key: result.completed ? result.completed + (result.completed === 1 ? " cast" : " casts") : "Ready",
      });
    }
    if (result.early) return show("Too early · wait for Go", "warn");
    if (wait > 0) return show("Wait for Go", "wait");
    if (result.wrong) return show("Wrong key · try again", "warn");
    if (result.at !== undefined) return result.late ? show("Late · try again sooner", "warn") :
      show(plan.steps ? "Sequence complete" : "Well timed", "ready");
    if (result.denial) return show("Denied · " + denialReason(result.denial), "warn");
    if (candidate) return show(plan.kind === "swing" ? "Queued · wait for the swing" : "Queued · wait for the cast", "wait");
    if (plan.kind === "contact") return show(plan.command === "move"
      ? "Go · move forward until you’re in reach" : "Go · face the target in melee", "ready");
    if (readyAt === undefined) return show("Wait for Go", "wait");
    show("Go · press now", "ready");
  }
  updatePrompt();

  function steer(input: MotionInput) {
    moved ||= !!(input.forward || input.strafe || input.turn || input.facing !== undefined);
    session.motion?.(input);
  }

  function updateReadiness() {
    if (pause) {
      if (candidate) return;
      if (readyAt != null && current.t - readyAt > 1.5 + 1e-8) result.late = true;
      if (readyAt != null && current.commands[nextAttack.command]?.usable) return;
      readyAt = undefined;
      if (current.gcd.remaining > 1e-8 || current.finished || plan.end - current.t < 0.75) return;
      const commands = result.completed
        ? [session.advise(), "execute", "whirlwind", "bloodthirst"] : [plan.command];
      for (const command of commands) {
        if (!command || !current.commands[command]?.usable || command === "heroic_strike") continue;
        const action = plan.options?.find((item) => item.command === command);
        if (!action) continue;
        nextAttack = action;
        readyAt = current.t;
        return;
      }
      return;
    }
    if (readyAt !== undefined || result.at !== undefined || !plan.steps) return;
    const now = clock(current);
    if (now + 1e-8 >= (timing?.[index] ?? 0) && current.commands[step().command]?.usable) readyAt = now;
  }

  function credit(at: number) {
    if (!candidate || result.at !== undefined) return;
    if (pause) {
      result.completed = (result.completed ?? 0) + 1;
      candidate = undefined;
      readyAt = undefined;
      return;
    }
    if (candidate.queued && !plan.steps) result.queuedAt = candidate.at;
    result.late ||= readyAt !== undefined && candidate.at - readyAt > 0.75 + 1e-8;
    candidate = undefined;
    if (plan.steps) {
      result.completed = index + 1;
      if (result.completed < plan.steps.length) {
        index++;
        readyAt = undefined;
        updateReadiness();
        return;
      }
    }
    result.at = at;
  }

  function send(command: string, point?: GroundPoint): PressResult {
    if (!done && wait > 0) result.early = true;
    if (done || wait > 0) return { command, t: current.t, outcome: "denied", reason: "not_started" };
    const press = point ? session.pressAt!(command, point) : session.press(command);
    if (result.at !== undefined) return press;
    if (press.clearedSwing === plan.command) {
      result.canceled = true;
      candidate = undefined;
    } else if (command === step().command && (!pause || readyAt != null)) {
      sentKey = step().key;
      if (press.outcome === "denied") result.denial = press.reason;
      else if (!(plan.kind === "swing" && candidate)) {
        result.denial = undefined;
        result.canceled = false;
        candidate = { at: clock(current), queued: press.outcome === "queued" };
        if (plan.steps && !candidate.queued) {
          current = session.snapshot();
          credit(clock(current));
        }
      }
    } else if (!pause && !["start_attack", "stop_casting"].includes(command)) {
      result.wrong = true;
    }
    updatePrompt();
    return press;
  }

  const live: Session = {
    start() {},
    motion: session.motion && ((input) => {
      if (wait > 0) held = { ...input };
      else if (!done) steer(input);
    }),
    press: send,
    pressAt: session.pressAt && send,
    advance(seconds) {
      if (done) return [];
      const frozen = Math.min(wait, seconds);
      wait -= frozen;
      if (wait > 1e-9) {
        if (result.early) updatePrompt();
        return [];
      }
      wait = 0;
      if (held) {
        steer(held);
        held = undefined;
      }
      const until = result.at === undefined ? plan.end : Math.min(plan.end, result.at + 0.7);
      const events = session.advance(Math.max(0, Math.min(seconds - frozen, until - clock(current))));
      current = session.snapshot();
      const now = clock(current);
      if (result.at === undefined) {
        if (plan.kind === "contact") {
          if (moved && current.inMelee && current.facingTarget) {
            result.at = now;
            result.late = now - result.from > 0.75 + 1e-8;
          }
        } else {
          for (const event of events) {
            if ((event.kind !== "denied" && event.kind !== "cast") || event.command !== step().command) continue;
            if (event.kind === "denied") {
              result.denial = event.reason;
              candidate = undefined;
            } else if (candidate && event.queued === candidate.queued) {
              credit(opener ? event.elapsed ?? now : event.t);
            }
          }
          updateReadiness();
        }
      }
      done = current.finished || now >= plan.end - 1e-8 ||
        (result.at !== undefined && now >= result.at + 0.7 - 1e-8);
      if (pause && done && result.completed) {
        result.late ||= result.completed < 2 && plan.end - plan.at >= 5;
        result.at = now;
      }
      updatePrompt();
      return events;
    },
    snapshot: () => session.snapshot(),
    advise: () => session.advise(),
    finish() { throw Error("Practice attempts have no full-fight report."); },
    dispose() {
      prompt?.dispose();
      session.dispose();
      end(done ? result : undefined);
    },
  };

  return {
    live, plan, step,
    clearPrompt: prompt?.dispose,
    get count() { return Math.ceil(wait); },
    get done() { return done; },
    get remaining() { return Math.max(0, plan.end - clock(current)); },
  };
}

export function createRehearsal(engine: TrainerEngine) {
  let tape: ReturnType<typeof recording> | undefined;
  let active: ReturnType<typeof attempt> | undefined;
  let previouslyCast: string[] = [];
  let last: Result | undefined;
  let lastPlan: RehearsalPlan | undefined;
  const history = new Map<string, Result>();

  function reset() {
    active?.clearPrompt?.();
    tape?.clearGoal();
    tape = active = last = lastPlan = undefined;
    previouslyCast = [];
    history.clear();
  }

  function end(next?: Result) {
    if (next) lastPlan = active?.plan;
    active = undefined;
    previouslyCast = [];
    if (!next) return;
    const old = history.get(next.id);
    if (old?.at !== undefined) next.previousDelay = old.at - old.from;
    next.tries += old?.tries ?? 0;
    next.passed = next.at !== undefined && !next.early && !next.late && !next.wrong && !next.canceled;
    next.successes = (old?.successes ?? 0) + Number(next.passed);
    next.best = next.passed ? Math.min(old?.best ?? Infinity, next.at! - next.from) : old?.best;
    last = next;
    history.set(next.id, next);
  }

  return {
    reset,
    remind(goal: string) { tape?.remind(mountGoal(goal)); },
    record(session: Session, config: TrainerConfig, seed: number): Session {
      reset();
      tape = recording(engine, config, seed);
      return tape.capture(session);
    },
    begin(plan: RehearsalPlan): Session | undefined {
      if (!tape || active) return;
      let restored;
      try {
        restored = tape.restore(plan);
      } catch {
        return;
      }
      if (!restored) return;
      previouslyCast = restored.prior;
      active = attempt(restored.session, plan, restored.frame, end, restored.timing);
      return active.live;
    },
    get active() { return !!active; },
    get done() { return active?.done ?? false; },
    get count() { return active?.count ?? 0; },
    get remaining() { return active?.remaining ?? 0; },
    get previouslyCast() { return previouslyCast; },
    get hint() {
      return active ? "Practice · " + active.plan.name + " · " + active.plan.key : "";
    },
    get state() {
      if (!active) return last && { active: false, last };
      const { count, remaining, plan: { at, end } } = active;
      const { command, name, key } = active.plan.kind === "pause" ? active.step() : active.plan;
      return { active: true, count, remaining, command, name, key, at, end };
    },
    get last() { return last; },
    get lastPlan() { return lastPlan; },
    result: (id: string) => history.get(id),
  };
}
