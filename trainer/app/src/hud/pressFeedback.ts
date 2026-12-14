import { useLayoutEffect, useMemo } from "react";
import { create } from "zustand";
import { useFrame, type App } from "../controller";
import { keyName, slotNumber } from "../input/binds";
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
  "not modeled": ["N/A", "NOT MODELED"],
} as const;

type Groups = ReturnType<typeof buttons>;
type Signal = {
  key: number;
  time: number;
  reason?: keyof typeof refusal;
  detail?: string;
  heldUntil?: number;
  command?: string;
};

export function pressBrightness(age: number) {
  if (age < 0 || age >= 6 / 30) return;
  return age < 5 / 30 ? "bright" : "dim";
}

function buttonKey(app: App, slot: number) {
  for (const first of Object.values(app.profile.stancePages))
    if (slot >= first && slot < first + 12) return slot - first + 1;
  return slot;
}

export function pressFeedback(app: App) {
  const useSignals = create<Signal[]>(() => []);
  let physical: { slot: number; event?: KeyboardEvent } | undefined;

  function send(signal: Signal) {
    useSignals.setState(
      (all) => [
        ...all
          .filter(
            (x) =>
              x.key !== signal.key &&
              (signal.time - x.time < 1.2 || (x.heldUntil ?? 0) > signal.time),
          )
          .map((x) => (signal.heldUntil ? { ...x, heldUntil: undefined } : x)),
        signal,
      ],
      true,
    );
  }

  function select(slot: number, event?: KeyboardEvent) {
    const s = useFrame.getState().snapshot;
    if (!s || (!s.started && s.phase !== "prepull")) return;
    physical = { slot, event };
    const key = buttonKey(app, slot);
    const time = s.elapsed ?? s.t;
    const held = useSignals.getState().find((x) => x.key === key && (x.heldUntil ?? 0) > time);
    send({ key, time, heldUntil: held?.heldUntil, command: held?.command });
  }

  function keydown(event: KeyboardEvent) {
    const key = keyName(event);
    const bind = key && app.profile.binds.find((b) => b.key === key);
    const s = useFrame.getState().snapshot;
    if (!bind || !s) return;
    const slot = slotNumber(bind.command, app.profile.stancePages, s.stance);
    if (slot !== null) select(slot, event);
  }

  function watch(groups: Groups) {
    const cells = groups.flatMap((g) => g.cells);
    return useFrame.subscribe((frame, prev) => {
      const { snapshot: s, log } = frame;
      if ((prev.snapshot?.heroicStrikeQueued && !s?.heroicStrikeQueued) ||
          (prev.snapshot?.cleaveQueued && !s?.cleaveQueued)) {
        useSignals.setState((all) => all.filter((x) => x.reason !== "swing_queued"), true);
      }
      const denied = frame.refusal !== prev.refusal ? frame.refusal : undefined;
      if (!denied && prev.log === log) return;
      if (!s || (!s.started && s.phase !== "prepull") || (!log.length && !denied)) {
        physical = undefined;
        useSignals.setState([], true);
        return;
      }
      const line = log.at(-1)?.replace(/^(Prep\s+)?-?\d+\.\d+\s+/, "") ?? "";
      const [name, result, ...detail] = line.split(" · ");
      if (
        !denied &&
        !["cast", "queued", "canceled"].includes(result) &&
        !Object.hasOwn(refusal, result)
      )
        return;
      const command = app.lookup(denied?.command ?? name);
      const label = command?.name ?? denied?.command ?? name;
      const cell = cells.find((c) => c.name === label) ?? cells.find((c) => c.action === label);
      const current = physical?.event?.eventPhase === 0 ? undefined : physical?.slot;
      const slot = current ?? cell?.slot ?? Number(label.match(/^Empty slot (\d+)$/)?.[1]);
      if (!slot && !denied) return;
      const signal: Signal = { key: slot ? buttonKey(app, slot) : 0, time: s.elapsed ?? s.t };
      const reason = denied?.reason === "not_modeled" ? "not modeled" : (denied?.reason ?? result);
      if (Object.hasOwn(refusal, reason)) {
        signal.reason = reason as keyof typeof refusal;
        signal.command = command?.id ?? denied?.command;
        signal.detail = denied ? denied.detail : detail.join(" · ") || undefined;
      }
      if (
        !denied &&
        result === "queued" &&
        command &&
        command.kind !== "attack" &&
        command.name !== "Heroic Strike"
      ) {
        signal.command = command.id;
        signal.heldUntil =
          signal.time +
          Math.max(
            command.onGcd ? s.gcd.remaining : 0,
            s.commands[command.id]?.cooldown.remaining ?? 0,
          );
      }
      send(signal);
    });
  }

  return {
    useSignals,
    watch,
    keydown,
    press(slot: number) {
      select(slot);
      try {
        app.pressSlot(slot);
      } finally {
        physical = undefined;
      }
    },
  };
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

export function readSignals(app: App, signals: Signal[], time: number) {
  const last = signals.at(-1);
  const recent = last?.reason && time >= last.time && time < last.time + 1.2 ? last : undefined;
  return {
    held: signals.find((x) => x.heldUntil !== undefined && time >= x.time && time < x.heldUntil)
      ?.command,
    message: recent?.detail || (recent && answer(app, recent)?.[1]),
    opacity: recent ? Math.min(1, (recent.time + 1.2 - time) / 0.2) : 0,
    forSlot(slot?: number) {
      if (!slot || !signals.length) return;
      const key = buttonKey(app, slot);
      const signal = signals.find((x) => x.key === key);
      if (!signal || time < signal.time) return;
      const age = time - signal.time;
      return {
        flash: pressBrightness(age),
        tag: age < 1.2 ? answer(app, signal)?.[0] : undefined,
        held: signal.heldUntil !== undefined && time < signal.heldUntil,
      };
    },
  };
}

export function usePressFeedback(app: App, groups: Groups, mode: string, time: number) {
  const feedback = useMemo(() => pressFeedback(app), [app, mode]);
  const signals = feedback.useSignals();
  useLayoutEffect(() => {
    if (mode !== "manual") return;
    window.addEventListener("keydown", feedback.keydown, true);
    const stop = feedback.watch(groups);
    return () => {
      stop();
      window.removeEventListener("keydown", feedback.keydown, true);
    };
  }, [feedback, groups, mode]);
  return {
    ...readSignals(app, signals, time),
    press: mode === "manual" ? feedback.press : app.pressSlot,
  };
}
