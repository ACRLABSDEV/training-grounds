import type { Snapshot } from "../../../contracts/engine";
import type { ProfileBind } from "../../../contracts/profile";
import { box, place } from "./layout";
import { track } from "./live";

const bearing = box(0.579, 0.667, 0.718, 0.74);
const equipment = box(0.647, 0.816, 0.961, 0.997);

export function direction(s: Snapshot) {
  const player = s.actors?.find((a) => a.id === "player");
  const target = s.actors?.find((a) => a.id === "target");
  if (!player || !target) return;
  const dx = target.position.x - player.position.x;
  const dz = target.position.z - player.position.z;
  if (dx === 0 && dz === 0) return 0;
  const delta = Math.atan2(dx, -dz) - player.facing;
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

const pointAtTarget = track<SVGSVGElement>((arrow, s, prior) => {
  if (prior?.actors && s.actors?.every((actor, i) => {
    const last = prior.actors![i];
    return last?.id === actor.id && actor.facing === last.facing &&
      actor.position.x === last.position.x && actor.position.z === last.position.z;
  })) return;
  arrow.style.transform = `rotate(${direction(s) ?? 0}rad)`;
});

export function Position({ s, binds, steering }: { s: Snapshot; binds?: ProfileBind[]; steering?: boolean }) {
  const angle = direction(s);
  const hand = s.equipment;
  const facing = s.facingTarget !== false;
  const side = s.inFront === undefined ? "" : s.inFront ? "Front" : "Behind";
  const left = angle !== undefined && angle < 0;
  const turn = (steering ? "Steer" : "Turn") + (left ? " left" : " right");
  const key = !facing && !steering && binds?.find((b) =>
    b.command === (left ? "TURNLEFT" : "TURNRIGHT") &&
    b.origin !== "client-default" && b.key.length === 1)?.key;
  const action = !facing ? turn : s.travel ? s.travel.kind : s.inMelee ? "Melee" : "Out of melee";
  const detail = s.inMelee ? side : s.distance?.toFixed(1) + " yd";
  return (
    <>
      {angle !== undefined && s.inMelee !== undefined && s.distance !== undefined && (
        <div
          className="bearing"
          style={place(bearing)}
          data-condition={!facing ? "turn" : s.inMelee ? "melee" : "range"}
        >
          <svg ref={pointAtTarget} viewBox="0 0 20 20" aria-hidden="true" style={{ transform: `rotate(${angle}rad)` }}>
            <path d="M10 1L18 18 10 14 2 18Z" fill="currentColor" stroke="#170d08" strokeWidth="1.25" />
          </svg>
          <b>{action}</b>
          {key && <kbd>{key}</kbd>}
          <span>{detail}</span>
        </div>
      )}
      {hand && (
        <div className="session-time equipment" style={place(equipment)}>
          {s.stance}
          <span>{hand.twoHanded ? "Two-handed" : hand.offHandName || "Off hand empty"}</span>
        </div>
      )}
    </>
  );
}
