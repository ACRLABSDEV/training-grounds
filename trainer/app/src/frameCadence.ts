import type { MotionInput } from "../../contracts/engine";

type Driver = {
  frozen(): boolean;
  motion?(input: MotionInput): void;
  advance(seconds: number, release?: MotionInput): void;
  draw(seconds: number, exact: boolean): void;
};

const neutral = { forward: 0, strafe: 0, turn: 0 };

function axis(value: number) {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

function bounded(input: MotionInput) {
  const forward = axis(input.forward), strafe = axis(input.strafe), turn = axis(input.turn);
  const facing = Number.isFinite(input.facing) ? input.facing : undefined;
  if (forward === input.forward && strafe === input.strafe && turn === input.turn && facing === input.facing)
    return input;
  return { ...input, forward, strafe, turn, facing };
}

function clockTime(fallback: number) {
  const now = performance.now();
  return Number.isFinite(now) ? now : fallback;
}

export function renderScale(native: number) {
  const full = Math.min(native, 2);
  const gaps: number[] = [];
  const costs: number[] = [];
  let scale = full;
  let budget = 1000 / 60;
  let previous = 0;
  let slower = 0;
  let over = 0;
  let spare = 0;
  return (now: number, gpu: number | null | undefined) => {
    const gap = now - previous;
    previous = now;
    if (full <= 1.5 || gap < 3 || gap > 100) return scale;
    gaps.push(gap);
    if (gaps.length === 60) {
      gaps.sort((a, b) => a - b);
      const period = gaps[8];
      gaps.length = 0;
      slower = period > budget * 1.08 ? slower + 1 : 0;
      if (period < budget * 0.92 || slower >= 3) {
        budget = period;
        slower = over = spare = 0;
      }
    }
    const cost = gpu === null ? gap / 1.35 : gpu;
    if (cost === undefined || !Number.isFinite(cost) || cost <= 0) return scale;
    costs.push(cost);
    if (costs.length < 60) return scale;
    costs.sort((a, b) => a - b);
    const p95 = costs[56];
    costs.length = 0;
    const higher = Math.min(full, scale + 0.125);
    over = p95 > budget ? over + 1 : 0;
    const projected = p95 * (higher / scale) ** 2;
    spare = projected < budget ? spare + (projected < budget * 0.8 ? 2 : 1) : 0;
    if (over >= 2) {
      scale = Math.max(1.5, scale - 0.125);
      over = 0;
    } else if (spare >= (gpu === null ? 24 : 8)) {
      scale = higher;
      spare = 0;
    }
    return scale;
  };
}

export function frameCadence({ frozen, motion, advance, draw }: Driver) {
  let presented = clockTime(0);
  let stamp = presented;
  let held = neutral;
  let sampled = presented;
  let lateStarts: Partial<typeof neutral> | undefined;
  let forward = 0;
  let strafe = 0;
  let turn = 0;
  let dirty = false;
  let sent = false;
  let facing: number | undefined;
  let takeoff: MotionInput | undefined;

  function integrate(now: number) {
    const duration = now - sampled;
    forward += held.forward * duration;
    strafe += held.strafe * duration;
    turn += held.turn * duration;
    sampled = now;
  }

  function clear(now: number) {
    sampled = stamp = now;
    lateStarts = undefined;
    forward = strafe = turn = 0;
    dirty = sent = false;
    facing = takeoff = undefined;
  }

  function resetClock(next = held) {
    held = bounded(next);
    presented = clockTime(presented);
    clear(presented);
  }

  function before(now: number, drag = false) {
    if (!frozen() && !drag) stamp = Number.isFinite(now) ? now : sampled;
  }

  function lateTap(key: keyof typeof neutral, next: MotionInput) {
    if (held[key] === next[key]) return 0;
    const down = lateStarts?.[key];
    if (next[key] && sampled === presented && stamp < presented) (lateStarts ??= {})[key] = stamp;
    else if (lateStarts) delete lateStarts[key];
    return down === undefined ? 0 : held[key] * Math.max(0, Math.min(stamp, presented) - down);
  }

  function move(raw: MotionInput) {
    const input = bounded(raw);
    if (frozen()) {
      held = input;
      motion?.(input);
      return;
    }
    if (held.forward !== input.forward || held.strafe !== input.strafe || held.turn !== input.turn) {
      if (lateStarts || stamp < presented) {
        forward += lateTap("forward", input);
        strafe += lateTap("strafe", input);
        turn += lateTap("turn", input);
      }
      integrate(Math.max(sampled, stamp));
      held = input;
    }
    if (input.facing !== undefined) {
      facing = input.facing;
      turn = 0;
    }
    if (input.jump) takeoff ??= input;
    dirty = true;
    sent = false;
  }

  function flush() {
    if (!dirty || sent) return;
    motion?.({ forward: held.forward, strafe: held.strafe, turn: held.turn, facing, jump: !!takeoff });
    sent = true;
    facing = takeoff = undefined;
  }

  function frame(now: number) {
    if (frozen() || !Number.isFinite(now)) return;
    const end = now < presented || dirty && sampled >= now ? Math.max(sampled, clockTime(sampled)) : now;
    const duration = end - presented;
    if (!(duration > 0) || !Number.isFinite(duration)) return;
    let release: MotionInput | undefined;
    if (dirty) {
      integrate(end);
      const input = {
        forward: takeoff?.forward ?? axis(forward / duration), strafe: takeoff?.strafe ?? axis(strafe / duration),
        turn: axis(turn / duration), facing, jump: !!takeoff,
      };
      const partial = input.forward !== held.forward || input.strafe !== held.strafe || input.turn !== held.turn;
      if (!sent || partial) motion?.(input);
      if (partial)
        release = { forward: held.forward, strafe: held.strafe, turn: held.turn };
    }
    presented = end;
    clear(end);
    const dt = duration / 1000;
    try {
      advance(dt, release);
    } catch (error) {
      if (release) dirty = true;
      throw error;
    }
    draw(dt, false);
  }

  function step(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error("Expected non-negative seconds");
    flush();
    advance(seconds);
    draw(seconds, true);
    resetClock();
  }

  return { before, frame, resetClock, step, move, flush, pendingTurn: () => !!(turn || held.turn) };
}
