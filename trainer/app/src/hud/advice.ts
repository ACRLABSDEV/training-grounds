import type { Snapshot, TrainerConfig } from "../../../contracts/engine";
import { activeShout, strongerShout } from "./effects";

type StackChange = { before: number; now: number; t: number };

export function sunderChange(s: Snapshot, last?: StackChange): StackChange {
  const now = s.targetAuras.find((a) => a.id === "sunder_armor")?.stacks ?? 0;
  if (!last || s.t < last.t) return { before: now, now, t: s.t };
  return now === last.now ? last : { before: last.now, now, t: s.t };
}

export function visibleAdvice(s: Snapshot, config: TrainerConfig, change: StackChange) {
  if (!s.started || s.finished || s.travel || s.gcd.remaining || s.castRemaining) return null;
  const { rotation: r } = config;
  const c = s.commands;
  const left = s.duration - s.t;
  const aligns = (id: string, duration: number) =>
    c[id]?.usable && (left <= duration || left > c[id].cooldown.total + duration / 2);
  const stacks = s.t - change.t < Number(r.reaction) ? change.before : change.now;
  if (r.sunderHelp && stacks < 5 && c.sunder_armor?.usable) return "sunder_armor";
  if (aligns("death_wish", 30)) return "death_wish";
  if (r.useRecklessness && aligns("recklessness", 15)) return "recklessness";

  const canSwap = (id: string, limit: number) =>
    c[id]?.reason === "stance" &&
    !c[id].cooldown.remaining &&
    c.battle_stance?.usable &&
    s.rage <= limit;
  if (
    r.useOverpower &&
    s.overpowerWindow > 0 &&
    5 - s.overpowerWindow >= Number(r.reaction) &&
    (c.overpower?.usable || (s.rage >= 5 && canSwap("overpower", Number(r.overpowerRageLimit))))
  )
    return "overpower";
  if (c.execute?.usable) return "execute";
  if (c.whirlwind?.usable) return "whirlwind";
  if (c.bloodthirst?.usable) return "bloodthirst";
  if (
    r.useRend &&
    !s.inExecute &&
    !s.targetAuras.some((a) => a.id === "rend") &&
    (c.rend?.usable || (s.rage >= 10 && canSwap("rend", Number(r.rendRageLimit))))
  )
    return "rend";

  const [arms, fury] = config.talents.split("-");
  const swapBack = s.stance === "battle" && c.berserker_stance?.usable;
  const retained = 10 + 5 * Number(arms[4] ?? 0);
  if (swapBack && Math.min(s.rage, retained) >= 25 && c.whirlwind?.cooldown.remaining === 0)
    return "whirlwind";
  const delay =
    c.whirlwind?.cooldown.remaining >= 1.5 &&
    (!Number(fury?.[17]) || c.bloodthirst?.cooldown.remaining >= 1.5);
  if (
    r.useHamstring &&
    config.buffs.windfury &&
    !s.inExecute &&
    c.hamstring?.usable &&
    (delay || !r.hamstringNeedsDelayCheck)
  )
    return "hamstring";
  if (c.reckless_swings?.usable) return "reckless_swings";
  if (
    delay &&
    Number(fury?.[11]) &&
    (c.berserker_rage?.usable || (swapBack && c.berserker_rage?.cooldown.remaining === 0))
  )
    return "berserker_rage";
  const shout = activeShout(s.auras, strongerShout(config));
  if (delay && r.ownBattleShout && c.battle_shout?.usable && (!shout || shout.remaining !== null && shout.remaining <= 10))
    return "battle_shout";
  return null;
}
