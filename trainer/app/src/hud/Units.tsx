import { memo } from "react";
import type { ActorView, AuraView, Snapshot } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { useTargetHealth } from "../scene/feedback";
import { inCombat } from "./ability";
import { durationText } from "./Cues";
import { effectIcon } from "./effects";
import { box, layout, place, strip } from "./layout";
import { sameEffects, samePlayerHealth, trackRage } from "./live";
import { Picture } from "./Picture";

const Portrait = memo(function Portrait({
  dummy = false,
  level,
  combat,
}: {
  dummy?: boolean;
  level?: number;
  combat?: boolean;
}) {
  return (
    <div className={"portrait" + (dummy ? " dummy" : "")} data-combat={combat || undefined}>
      <Picture name={dummy ? "Target portrait" : "Warrior portrait"} />
      {!dummy && level !== undefined && (
        <svg className="portrait-trim" viewBox="0 0 80 80" aria-hidden="true">
          <path fill="#9f7a50" stroke="#29180d" strokeWidth="1.5" d="M4 42Q1 20 19 10L14 5L27 7Q42 1 55 9L65 6L60 13L71 20L57 17Q41 2 20 16L8 32ZM14 67Q26 76 52 66L68 63L60 68Q31 84 14 67Z" />
          <path fill="#4a2819" d="M8 28L15 16 17 19ZM25 8Q41 4 51 9L42 8ZM60 12L68 19L57 15ZM33 74L56 68 49 72Z" />
          <path fill="#ffe9a7" d="M14 15L20 10 30 9 20 13ZM37 72L56 67 50 70Z" />
        </svg>
      )}
      {level !== undefined && <b>{level}</b>}
      {combat && <Picture name="Combat" />}
    </div>
  );
});

type Rack = "buffs" | "plateDebuffs" | "targetDebuffs";
const target = box(
  layout.targetInfo.left,
  layout.targetFace.right,
  layout.targetFace.top,
  layout.targetFace.bottom,
);

function columnFor(rack: Rack, index: number, length: number) {
  if (rack === "buffs") return layout.buffs.count - length + index + 1;
  if (rack === "plateDebuffs") return [4, 5, 6, 3, 2, 1][index];
  return index + 1;
}

const Effects = memo(function Effects({ items, rack }: { items: AuraView[]; rack: Rack }) {
  const bounds = layout[rack];
  const rows = Math.max(1, Math.ceil(items.length / bounds.count));
  const gap = rack === "buffs" ? 1.5 : 0;
  const top = rack === "plateDebuffs" ? bounds.top - (rows - 1) * (bounds.bottom - bounds.top) : bounds.top;
  const bottom = top + rows * (bounds.bottom - bounds.top) + (rows - 1) * gap / 100;
  const grid = strip({ ...bounds, top, bottom });
  return (
    <div
      className={"effects " + rack}
      style={{ ...grid, rowGap: gap + "vh", gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {items.map((a, i) => {
        const row = Math.floor(i / bounds.count);
        const column = columnFor(rack, i % bounds.count, Math.min(bounds.count, items.length - row * bounds.count));
        return (
          <div
            key={a.id}
            aria-label={a.name}
            style={{ gridColumn: column, gridRow: rack === "plateDebuffs" ? rows - row : row + 1 }}
            data-setting={a.setting}
            title={a.name}
          >
            <Picture name={effectIcon(a.name, a.setting)} />
            {rack !== "targetDebuffs" && a.remaining !== null && (
              <b data-stacked={rack === "plateDebuffs" && a.stacks > 1 || undefined}>
                {durationText(a.remaining, rack === "buffs")}
              </b>
            )}
            {a.stacks > 1 && <span className="stacks">{a.stacks}</span>}
          </div>
        );
      })}
    </div>
  );
}, (a, b) => a.rack === b.rack && sameEffects(a.items, b.items));

function healthRatio(actor?: ActorView) {
  if (!actor || !(actor.maxHealth > 0)) return;
  return Math.max(0, Math.min(1, actor.health / actor.maxHealth));
}

type TargetHealth = ReturnType<typeof useTargetHealth.getState>;

function watchHealth(fill: HTMLElement | null) {
  if (!fill) return;
  const paint = (next: TargetHealth, before?: TargetHealth) => {
    if (next.health !== before?.health) fill.style.width = next.health * 100 + "%";
    if (next.bite !== before?.bite)
      fill.style.boxShadow = next.bite ? `inset -${next.bite / 17.28}vw 0 #ffcf6ac7` : "";
  };
  paint(useTargetHealth.getState());
  return useTargetHealth.subscribe(paint);
}

function watchTrace(trace: HTMLElement | null) {
  if (!trace) return;
  const paint = (next: TargetHealth, before?: TargetHealth) => {
    if (next.trail === before?.trail && next.health === before.health) return;
    trace.hidden = next.trail <= next.health;
    if (!trace.hidden) {
      trace.style.left = next.health * 100 + "%";
      trace.style.right = (1 - next.trail) * 100 + "%";
    }
  };
  paint(useTargetHealth.getState());
  return useTargetHealth.subscribe(paint);
}

function PlayerHealth({ s, small }: { s: Snapshot; small: boolean }) {
  const actor = s.actors?.find((actor) => actor.id === "player");
  const current = actor?.health ?? s.playerHealth?.current;
  const max = actor?.maxHealth ?? s.playerHealth?.max;
  if (current === undefined || !max)
    return <div aria-label="Health unavailable" className="unit-health" />;
  const ratio = healthRatio(actor) ?? Math.min(1, Math.max(0, current / max));
  const text = Math.round(current) + " / " + Math.round(max);
  return (
    <div
      className="unit-health"
      data-low={ratio < 0.3 || undefined}
      role="meter"
      aria-label="Player health"
      aria-valuenow={current}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <i style={{ width: ratio * 100 + "%" }} />
      {!small && <strong>{text}</strong>}
    </div>
  );
}

function Casts({ s, actor }: { s: Snapshot; actor: "player" | "target" }) {
  const time = s.phase === "prepull" ? s.elapsed ?? s.t : s.t;
  const active = s.casts?.filter((cast) =>
    cast.actorId === actor && cast.start <= time && time < cast.start + cast.duration);
  if (!active?.length) return null;
  return (
    <div className={"cast-list " + actor + "-casts"}>
      {active.map((cast) => {
        const progress = (time - cast.start) / cast.duration;
        const left = Math.ceil((cast.start + cast.duration - time) * 10) / 10;
        return (
          <div
            className="cast-bar"
            key={cast.id}
            data-interruptible={cast.interruptible}
            role="progressbar"
            aria-label={cast.name + (cast.interruptible ? " · Interruptible" : "")}
            aria-valuenow={Math.round(100 * progress)}
          >
            <i style={{ transform: "scaleX(" + progress + ")" }} />
            <b>{cast.name}</b>
            <span>{left.toFixed(1)}s</span>
          </div>
        );
      })}
    </div>
  );
}

const Player = memo(function Player({
  s,
  player,
  small = false,
}: {
  s: Snapshot;
  player: Profile["character"];
  small?: boolean;
}) {
  const combat = inCombat(s);
  return (
    <div
      className={small ? "target-of-target" : "player"}
      style={place(small ? layout.targetOfTarget : layout.player)}
    >
      <Portrait level={small ? undefined : player.level} combat={!small && combat} />
      <div className="unit-info">
        <b>{small && player.name.length > 8 ? player.name.slice(0, 8) + "..." : player.name}</b>
        <PlayerHealth s={s} small={small} />
        <div className="unit-rage">
          <i ref={trackRage} style={{ width: s.rage + "%" }} />
        </div>
      </div>
    </div>
  );
}, (a, b) => a.small === b.small && a.player.name === b.player.name && a.player.level === b.player.level &&
  inCombat(a.s) === inCombat(b.s) && samePlayerHealth(a.s, b.s));

export function Units({
  s,
  player,
  level,
  live,
  healthPct: sampledHealth,
  selected = true,
  marker,
  trace,
  executeFraction,
}: {
  s: Snapshot;
  player: Profile["character"];
  level: number;
  live?: boolean;
  healthPct?: number;
  selected?: boolean;
  marker?: 7 | 8;
  trace?: { trail: number; bite: number };
  executeFraction?: number;
}) {
  const foe = s.actors?.find((actor) => actor.id === "target");
  const self = s.actors?.find((actor) => actor.id === "player");
  const showTarget = s.actors ? !!foe : inCombat(s) || s.phase === "prepull";
  const name = foe?.name || "Training dummy";
  const actual = healthRatio(foe) ?? s.targetHealthPct;
  const healthPct = sampledHealth ?? actual;
  const targetAuras = foe?.auras ?? s.targetAuras;
  const percent = Math.ceil(actual * 100) + "%";
  const health = (
    <>
      <i ref={live ? watchHealth : undefined} style={live ? undefined : { width: healthPct * 100 + "%", boxShadow: trace?.bite ? `inset -${trace.bite / 17.28}vw 0 #ffcf6ac7` : undefined }} />
      {live ? <em ref={watchTrace} className="hit-trace" /> : trace && trace.trail > healthPct && (
        <em className="hit-trace" style={{ left: healthPct * 100 + "%", right: (1 - trace.trail) * 100 + "%" }} />
      )}
      {executeFraction !== undefined && executeFraction > 0 && executeFraction < 1 && (
        <em className="execute-mark" style={{ left: executeFraction * 100 + "%" }} />
      )}
    </>
  );
  return (
    <>
      {(!s.actors || self) && <>
        <Player s={s} player={player} />
        <Effects items={self?.auras ?? s.auras} rack="buffs" />
        <Casts s={s} actor="player" />
      </>}
      {showTarget && selected && (
        <>
          <div className="target" style={place(target)}>
            <div className="unit-info" style={place(layout.targetInfo, target)}>
              <b>{name}</b>
              <div className="unit-health">{health}<strong>{percent}</strong></div>
              <div className="unit-rage" />
            </div>
            <div className="target-face" style={place(layout.targetFace, target)}>
              <Portrait dummy level={level} />
            </div>
          </div>
          <Casts s={s} actor="target" />
          <Effects items={targetAuras} rack="targetDebuffs" />
          {(!s.actors || self) && <Player s={s} player={player} small />}
        </>
      )}
      {showTarget && (
        <>
          <Effects items={targetAuras} rack="plateDebuffs" />
          <div className="nameplate" data-selected={selected} style={place(layout.nameplate)}>
            {marker && (
              <em className="plate-marker" aria-label={marker === 7 ? "Cross marker" : "Skull marker"}>
                <Picture name={marker === 7 ? "Cross" : "Skull"} />
              </em>
            )}
            <b>{name}</b>
            <div aria-label={"Target health " + percent}>{health}</div>
            <span>{level}</span>
          </div>
        </>
      )}
    </>
  );
}
