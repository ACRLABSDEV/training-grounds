import { useLayoutEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useFrame, type App } from "../controller";
import type { DenyReason, Snapshot } from "../../../contracts/engine";
import { explain } from "../input/feedback";
import { keyName } from "../input/binds";
import { refusalWindow } from "../scene/feedbackRepeat";
import type { buttons } from "./Bars";

const refusal = {
  rage: ["RAGE", "NOT ENOUGH RAGE"],
  gcd: ["WAIT", "NOT READY"],
  cooldown: ["WAIT", "NOT READY"],
  stance: ["STANCE", "WRONG STANCE"],
  unavailable: ["N/A", "Unavailable with this build"],
  out_of_range: ["RANGE", "OUT OF RANGE"],
  swing_queued: ["BUSY", "SWING ALREADY QUEUED"],
  traveling: ["MOVE", "ALREADY MOVING"],
  in_combat: ["COMBAT", "ONLY OUT OF COMBAT"],
  no_on_use: ["N/A", "NO ON-USE EFFECT"],
  fight_over: ["END", "FIGHT OVER"],
  not_started: ["WAIT", "START PRACTICE FIRST"],
  not_modeled: ["N/A", "Not in the trainer"],
  wrong_facing: ["TURN", "Turn to face the target"],
  moving: ["STOP", "Stand still to use this"],
  shield_required: ["SHIELD", "Equip a shield first"],
  two_handed: ["2H", "A two-handed weapon occupies both hands"],
  talent: ["SPEC", "Requires a talent"],
  needs_kill: ["KILL", "Wait for a kill"],
  needs_defense: ["BLOCK", "Block, dodge or parry to use Revenge"],
  health: ["HP", "Check your health"],
} as const satisfies Record<DenyReason, readonly [string, string]>;

type Groups = ReturnType<typeof buttons>;
type Signal = {
  key: number;
  time: number;
  announced?: number;
  tapped?: number;
  reason?: DenyReason;
  sequence?: number;
  repeated?: boolean;
  settled?: boolean;
  clientOnly?: boolean;
  track?: boolean;
  detail?: string;
  heldUntil?: number;
  command?: string;
};

export function pressBrightness(age: number) {
  if (age < 0 || age >= 6 / 30) return;
  return age < 5 / 30 ? "bright" : "dim";
}

function depression(age: number) {
  if (age < 0 || age >= 5 / 60) return;
  return age < 2 / 60 ? "down" : "lift";
}

function buttonKey(app: App, slot: number) {
  for (const first of Object.values(app.profile.stancePages))
    if (slot >= first && slot < first + 12) return slot - first + 1;
  return slot;
}

function cleared(app: App, snapshot: Snapshot, command: string, reason: DenyReason) {
  if (reason === "swing_queued") return !snapshot.heroicStrikeQueued && !snapshot.cleaveQueued;
  const state = snapshot.commands[command];
  if (state?.usable || state?.queueable) return true;
  const queue = app.config.session.queueWindowMs / 1000;
  if (reason === "gcd") return snapshot.gcd.remaining <= queue;
  if (reason === "cooldown" && state?.queueable === undefined)
    return !snapshot.castRemaining && (state?.cooldown.remaining ?? 0) <= queue;
  return state && (state.underlyingReason ?? state.reason) !== reason;
}

function revise(app: App, signal: Signal, snapshot: Snapshot, now: number) {
  const { reason, command, time } = signal;
  if (!reason || !command || signal.settled) return signal;
  if (now <= time && reason !== "swing_queued") return signal;
  if (now >= time + refusalWindow || (!signal.clientOnly && cleared(app, snapshot, command, reason)))
    return { ...signal, settled: true };
  if (!signal.track) return signal;
  const detail = explain(reason, snapshot, app.lookup(command));
  return detail === signal.detail ? signal : { ...signal, detail };
}

export function pressFeedback(app: App) {
  const useSignals = create<Signal[]>(() => []);

  function watch(groups: Groups) {
    const cells = groups.flatMap((g) => g.cells);
    return useFrame.subscribe((frame, prev) => {
      const { snapshot: s, press } = frame;
      if (!s || s.finished || (prev.press && !press)) {
        if (useSignals.getState().length) useSignals.setState([], true);
        return;
      }
      if (s !== prev.snapshot) {
        const existing = useSignals.getState();
        const now = frame.elapsed ?? s.elapsed ?? s.t;
        if (existing.some((signal) => signal.reason && !signal.settled)) {
          const revised = existing.map((signal) => revise(app, signal, s, now));
          if (revised.some((signal, index) => signal !== existing[index]))
            useSignals.setState(revised, true);
        }
      }
      if (!press || press === prev.press) return;
      const { elapsed: time, sequence, result } = press;
      const command = app.lookup(result.command);
      const slot = press.slot ?? cells.find((c) => c.command?.id === result.command)?.slot;
      const signal: Signal = {
        key: slot ? buttonKey(app, slot) : 0,
        time,
        sequence,
        command: result.command,
        reason: result.reason,
        detail: result.reason === "not_modeled" && result.detail === explain(result.reason, s, command)
          ? undefined : result.detail,
        clientOnly: result.clientOnly,
        track:
          (result.reason === "gcd" || result.reason === "cooldown" || result.reason === "rage") &&
          result.detail === explain(result.reason, s, command),
      };
      const all = useSignals.getState();
      const last = all.at(-1);
      if (sequence !== undefined)
        signal.tapped = all.find((other) => other.sequence === sequence)?.tapped ?? time;
      if (press.repeat) {
        const cast = all.findLast((entry) => !entry.reason && entry.command === result.command);
        const touch = {
          key: signal.key,
          time: cast?.time ?? time,
          command: result.command,
          repeated: true,
          sequence,
          tapped: time,
        };
        useSignals.setState([...all.filter((entry) => entry.key !== signal.key), touch], true);
        return;
      }
      if (
        sequence !== undefined &&
        last?.sequence === sequence &&
        last.time === time &&
        last.reason &&
        !result.reason
      ) return;
      const prior = all.findLast((other) => other.command === signal.command);
      if (
        signal.reason && prior?.reason === signal.reason && !prior.settled &&
        time >= prior.time && time < prior.time + refusalWindow
      ) signal.announced = prior.announced ?? prior.time;
      if (result.outcome === "queued" && command && command.kind !== "attack") {
        signal.heldUntil = time + Math.max(
          command.onGcd ? s.gcd.remaining : 0,
          s.commands[command.id]?.cooldown.remaining ?? 0,
          s.castRemaining ?? 0,
        );
      }
      const keep = all.filter(
        (x) => x.key !== signal.key && (time - x.time < refusalWindow || (x.heldUntil ?? 0) > time),
      );
      if (signal.heldUntil !== undefined || (result.outcome === "cast" && command?.onGcd))
        for (const [i, other] of keep.entries())
          if (other.heldUntil !== undefined) keep[i] = { ...other, heldUntil: undefined };
      useSignals.setState([...keep, signal], true);
    });
  }

  return { useSignals, watch, press: app.pressSlot };
}

function answer(app: App, signal: Signal) {
  if (signal.reason === "unavailable") {
    if (signal.command === "execute") {
      const threshold = Math.round(100 * app.config.encounter.executeFraction) + "%";
      return [threshold, "Execute needs " + threshold + " health or less"];
    }
    if (signal.command === "overpower") return ["DODGE", "Wait for a dodge"];
    if (signal.command?.endsWith("_stance")) return ["IN", "Already in that stance"];
  }
  return signal.reason && refusal[signal.reason];
}

function indexButtons(pages: App["profile"]["stancePages"], signals: Signal[]) {
  const buttons = new Map<number, Signal>();
  const starts = Object.values(pages);
  for (const signal of signals) {
    buttons.set(signal.key, signal);
    if (signal.key < 1 || signal.key > 12) continue;
    for (const first of starts) buttons.set(first + signal.key - 1, signal);
  }
  return buttons;
}

export function readSignals(
  app: App,
  signals: Signal[],
  time: number,
  buttons = indexButtons(app.profile.stancePages, signals),
) {
  const last = signals.at(-1);
  const until = (last?.announced ?? last?.time ?? 0) + refusalWindow;
  const recent = last?.reason && !last.settled && time >= last.time && time < until ? last : undefined;
  return {
    held: signals.find((x) => x.heldUntil !== undefined && time >= x.time && time < x.heldUntil)
      ?.command,
    message: recent?.detail || (recent && answer(app, recent)?.[1]),
    opacity: recent ? Math.min(1, (until - time) / 0.2) : 0,
    forSlot(slot?: number) {
      if (!slot || !signals.length) return;
      const signal = buttons.get(slot);
      if (!signal || time < signal.time) return;
      const tap = signal.tapped === undefined ? undefined : depression(time - signal.tapped);
      if (signal.settled) return tap ? { tap } : undefined;
      const age = time - signal.time;
      return {
        tap,
        flash: pressBrightness(age) ?? (signal.repeated && age <= 0.4 ? "dim" : undefined),
        tag: age < refusalWindow ? answer(app, signal)?.[0] : undefined,
        held: signal.heldUntil !== undefined && time < signal.heldUntil,
      };
    },
  };
}

function feedbackClock(signals: Signal[]) {
  const last = signals.at(-1);
  const until = (last?.announced ?? last?.time ?? 0) + refusalWindow;
  const end = signals.reduce((latest, signal) =>
    Math.max(latest, signal.heldUntil ?? 0, signal.time + refusalWindow, (signal.tapped ?? 0) + 0.4), 0);
  let shown = -1;
  let finished = false;
  return ({ elapsed }: ReturnType<typeof useFrame.getState>) => {
    if (!last || elapsed === undefined) return;
    const now = Math.max(elapsed, last.time);
    if (now === shown || finished && now >= end) return shown;
    finished = now >= end;
    if (shown < 0 || now < shown ||
      last.reason && !last.settled && shown < until && now > until - 0.2 ||
      signals.some(({ time, tapped, settled, reason, repeated, heldUntil }) => {
        if (tapped !== undefined && depression(shown - tapped) !== depression(now - tapped)) return true;
        if (settled) return false;
        return pressBrightness(shown - time) !== pressBrightness(now - time) ||
          repeated && shown - time <= 0.4 && now - time > 0.4 ||
          reason && shown - time < refusalWindow && now - time >= refusalWindow ||
          heldUntil !== undefined && shown < heldUntil && now >= heldUntil;
      })) shown = now;
    return shown;
  };
}

function usePressedSlots(app: App, mode: string) {
  const [pressed, setPressed] = useState<ReadonlySet<number>>(() => new Set());
  useLayoutEffect(() => {
    if (mode !== "manual") return;
    const down = new Map<string, number>();
    function update() {
      const slots = new Set<number>();
      for (const key of down.values()) {
        if (key > 12) slots.add(key);
        else for (const first of Object.values(app.profile.stancePages)) slots.add(first + key - 1);
      }
      setPressed(slots);
    }
    function press(event: KeyboardEvent) {
      if (!event.defaultPrevented || event.repeat || event.isComposing) return;
      const signal = useFrame.getState().press;
      if (!signal?.slot || keyName(event) !== signal.key) return;
      down.set(event.code, buttonKey(app, signal.slot));
      update();
    }
    function release(event: KeyboardEvent) {
      if (down.delete(event.code)) update();
    }
    function clear() {
      if (!down.size) return;
      down.clear();
      update();
    }
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    window.addEventListener("keydown", press, options);
    window.addEventListener("keyup", release, options);
    window.addEventListener("blur", clear, { signal: controller.signal });
    document.addEventListener("visibilitychange", clear, { signal: controller.signal });
    return () => {
      controller.abort();
      clear();
    };
  }, [app, mode]);
  return pressed;
}

export function usePressFeedback(app: App, groups: Groups, mode: string, time: number) {
  const feedback = useMemo(() => pressFeedback(app), [app, mode]);
  const pressed = usePressedSlots(app, mode);
  const signals = feedback.useSignals();
  const elapsed = useFrame(useMemo(() => feedbackClock(signals), [signals]));
  const pages = app.profile.stancePages;
  const buttons = useMemo(() => indexButtons(pages, signals), [pages, signals]);
  useLayoutEffect(() => {
    if (mode !== "manual") return;
    return feedback.watch(groups);
  }, [feedback, groups, mode]);
  return {
    ...readSignals(app, signals, elapsed ?? time, buttons),
    pressed,
    press: mode === "manual" ? feedback.press : app.pressSlot,
  };
}
