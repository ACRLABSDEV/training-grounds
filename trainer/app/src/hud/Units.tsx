import type { AuraView, Snapshot } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { inCombat } from "./ability";
import { durationText } from "./Cues";
import { alertDebuffs, box, layout, place, strip } from "./layout";
import { Picture } from "./Picture";

function Portrait({
  dummy = false,
  level,
  combat,
}: {
  dummy?: boolean;
  level?: number;
  combat?: boolean;
}) {
  return (
    <div className={"portrait" + (dummy ? " dummy" : "")}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        {dummy ? (
          <>
            <path fill="#7f4324" d="M0 60V49L18 44V20H43V44L60 49V60Z" />
            <path
              fill="#e4ae65"
              stroke="#291714"
              strokeWidth="2"
              d="M11 18L47 15 50 30 42 44 23 47 12 39Z"
            />
            <path fill="#b6774b" d="M36 19L47 18 49 30 41 44 26 46 35 36Z" />
            <path
              stroke="#481616"
              strokeWidth="3"
              d="M17 25L24 32M17 32L24 25M34 24L41 31M34 31L41 24M21 38L29 40 38 36"
            />
            <path fill="#54697a" d="M8 21L10 13Q28 -7 47 10L52 18Z" />
            <path fill="#d4a565" d="M7 17L51 14V19L7 23ZM19 46L41 43 31 57Z" />
            <path fill="#bedae4" d="M13 14Q16 5 29 5L23 12Z" />
          </>
        ) : (
          <>
            <path fill="#1a2c36" d="M0 59L5 38 29 31 56 41 60 60Z" />
            <path fill="#9e5238" d="M12 15L36 8 46 15 46 24 52 31 46 32 43 40 35 45 17 33Z" />
            <path fill="#e7a269" d="M27 17L43 15 45 26 50 30 42 31 41 38 29 34Z" />
            <path fill="#231518" d="M7 40Q0 24 10 12Q23 -4 41 6L51 18 26 16 21 31 14 27Z" />
            <path stroke="#271918" strokeWidth="3" d="M35 23L44 25" />
            <path fill="#c12d2b" d="M10 29L38 38 49 35 41 49 24 53Z" />
            <path
              fill="#507a8a"
              stroke="#d8ac5e"
              strokeWidth="3"
              d="M-4 54L7 36 20 36 33 48 17 63Z"
            />
            <path fill="#c3e0ec" d="M5 47L11 39 22 43Z" />
          </>
        )}
      </svg>
      {level !== undefined && <b>{level}</b>}
      {combat && <Picture name="Reckless Swings" />}
    </div>
  );
}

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

function Effects({ items, rack, alert }: { items: AuraView[]; rack: Rack; alert?: boolean }) {
  const bounds = alert ? alertDebuffs : layout[rack];
  const visible = items.slice(0, bounds.count);
  return (
    <div className={"effects " + rack} style={strip(bounds)}>
      {visible.map((a, i) => {
        const column = columnFor(rack, i, visible.length);
        return (
          <div key={a.id} aria-label={a.name} style={{ gridColumn: column, gridRow: 1 }}>
            <Picture name={a.name} />
            {rack !== "targetDebuffs" && a.remaining !== null && (
              <b>{durationText(a.remaining, rack === "buffs")}</b>
            )}
            {a.stacks > 1 && <span className="stacks">{a.stacks}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Player({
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
        <div aria-label="Health not modeled" className="unit-health" />
        <div className="unit-rage">
          <i style={{ width: s.rage + "%" }} />
        </div>
      </div>
    </div>
  );
}

export function Units({
  s,
  player,
  level,
  healthPct = s.targetHealthPct,
  trace,
  alert,
}: {
  s: Snapshot;
  player: Profile["character"];
  level: number;
  healthPct?: number;
  trace?: { trail: number; bite: number };
  alert?: boolean;
}) {
  const health = (
    <>
      <i style={{ width: healthPct * 100 + "%", boxShadow: trace?.bite ? `inset -${trace.bite / 17.28}vw 0 #ffcf6ac7` : undefined }} />
      {trace && trace.trail > healthPct && (
        <em className="hit-trace" style={{ left: healthPct * 100 + "%", right: (1 - trace.trail) * 100 + "%" }} />
      )}
    </>
  );
  return (
    <>
      <Player s={s} player={player} />
      <Effects items={s.auras} rack="buffs" />
      {inCombat(s) && (
        <>
          <div className="target" style={place(target)}>
            <div className="unit-info" style={place(layout.targetInfo, target)}>
              <b>Training dummy</b>
              <div className="unit-health">{health}</div>
              <div className="unit-rage" />
            </div>
            <div className="target-face" style={place(layout.targetFace, target)}>
              <Portrait dummy level={level} />
            </div>
          </div>
          <Effects items={s.targetAuras} rack="targetDebuffs" />
          <Player s={s} player={player} small />
          <Effects items={s.targetAuras} rack="plateDebuffs" alert={alert} />
          <div className="nameplate" style={place(layout.nameplate)}>
            <b>Training dummy</b>
            <div>{health}</div>
            <span>{level}</span>
          </div>
        </>
      )}
    </>
  );
}
