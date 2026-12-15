import { useMemo } from "react";
import type { AuraView, Snapshot } from "../../../contracts/engine";
import { useFrame } from "../controller";

type Frame = ReturnType<typeof useFrame.getState>;

export function cooldownSeconds(remaining: number) {
  return remaining > 0 ? Math.max(1, Math.ceil(remaining - 1e-7)) : 0;
}

export function useReadout(equal: (a: Snapshot, b: Snapshot) => boolean) {
  const select = useMemo(() => {
    let prior: Snapshot | null = null;
    return ({ snapshot }: Frame) => {
      if (!snapshot || !prior || (prior !== snapshot && !equal(prior, snapshot))) prior = snapshot;
      return prior;
    };
  }, [equal]);
  return useFrame(select);
}

export function track<T extends Element>(paint: (node: T, s: Snapshot, prior: Snapshot | null) => void) {
  return (node: T | null) => {
    if (!node) return;
    return useFrame.subscribe(({ snapshot }, previous) => {
      if (snapshot && snapshot !== previous.snapshot) paint(node, snapshot, previous.snapshot);
    });
  };
}

export const trackRage = (fill: HTMLElement | null) => {
  if (!fill) return;
  const current = useFrame.getState().snapshot;
  if (current) fill.style.width = current.rage + "%";
  return useFrame.subscribe(({ snapshot }, previous) => {
    if (snapshot && snapshot.rage !== previous.snapshot?.rage) fill.style.width = snapshot.rage + "%";
  });
};

export function samePlayerHealth(a: Snapshot, b: Snapshot) {
  const before = a.actors?.find((actor) => actor.id === "player");
  const after = b.actors?.find((actor) => actor.id === "player");
  return (before?.health ?? a.playerHealth?.current) === (after?.health ?? b.playerHealth?.current) &&
    (before?.maxHealth ?? a.playerHealth?.max) === (after?.maxHealth ?? b.playerHealth?.max);
}

export function sameEffects(a: AuraView[], b: AuraView[]) {
  return a === b || a.length === b.length && a.every((prior, i) => {
    const next = b[i];
    return prior.id === next.id && prior.name === next.name && prior.stacks === next.stacks &&
      prior.setting === next.setting && (prior.remaining === next.remaining ||
        prior.remaining !== null && next.remaining !== null && Math.ceil(prior.remaining) === Math.ceil(next.remaining));
  });
}

function effectsFor(s: Snapshot, id: "player" | "target") {
  return s.actors?.find((actor) => actor.id === id)?.auras ?? (id === "player" ? s.auras : s.targetAuras);
}

export function sameFrames(a: Snapshot, b: Snapshot) {
  if (a.phase !== b.phase || a.started !== b.started || a.finished !== b.finished ||
    a.casts?.length || b.casts?.length ||
    a.actors?.length !== b.actors?.length ||
    a.playerHealth?.current !== b.playerHealth?.current || a.playerHealth?.max !== b.playerHealth?.max ||
    Math.ceil(a.targetHealthPct * 100) !== Math.ceil(b.targetHealthPct * 100)) return false;
  if (!a.actors || !b.actors) return sameEffects(a.auras, b.auras) && sameEffects(a.targetAuras, b.targetAuras);
  return a.actors.every((actor, i) => {
    const next = b.actors![i];
    return actor.id === next.id && actor.name === next.name && actor.maxHealth === next.maxHealth &&
      (actor.health === next.health || actor.id === "target" &&
        Math.ceil(actor.health / actor.maxHealth * 100) === Math.ceil(next.health / next.maxHealth * 100)) &&
      sameEffects(actor.auras, next.auras);
  });
}

export function sameBars(a: Snapshot, b: Snapshot) {
  if (a.phase !== b.phase || a.started !== b.started || a.finished !== b.finished ||
    a.stance !== b.stance || Math.floor(a.rage) !== Math.floor(b.rage) || a.inMelee !== b.inMelee ||
    a.inExecute !== b.inExecute || (a.overpowerWindow > 0) !== (b.overpowerWindow > 0) ||
    a.autoAttacking !== b.autoAttacking || a.heroicStrikeQueued !== b.heroicStrikeQueued ||
    a.cleaveQueued !== b.cleaveQueued || !!a.gcd.remaining !== !!b.gcd.remaining ||
    !!a.castRemaining !== !!b.castRemaining || a.equipment?.offHandId !== b.equipment?.offHandId ||
    a.equipment?.shield !== b.equipment?.shield || a.equipment?.twoHanded !== b.equipment?.twoHanded ||
    a.equipment?.offHandName !== b.equipment?.offHandName || !!a.swing.off !== !!b.swing.off ||
    (a.targetHealthPct > 0) !== (b.targetHealthPct > 0) || (a.t >= a.duration) !== (b.t >= b.duration) ||
    !b.started && (a.moving !== b.moving || !!a.travel !== !!b.travel) ||
    !sameEffects(effectsFor(a, "player"), effectsFor(b, "player")) ||
    !sameEffects(effectsFor(a, "target"), effectsFor(b, "target"))) return false;
  for (const key in a.commands) {
    const before = a.commands[key], after = b.commands[key];
    if (!after || before.usable !== after.usable || before.reason !== after.reason ||
      before.underlyingReason !== after.underlyingReason || before.queueable !== after.queueable ||
      cooldownSeconds(before.cooldown.remaining) !== cooldownSeconds(after.cooldown.remaining)) return false;
  }
  return true;
}
