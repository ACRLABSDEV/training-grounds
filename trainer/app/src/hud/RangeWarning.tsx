import { memo, useState } from "react";
import type { Snapshot } from "../../../contracts/engine";
import { useFrame } from "../controller";

const oval = "M4.5 0C7.4 0 9 1.8 9 4.5S7.1 9 4.5 9 0 7.3 0 4.5 1.8 0 4.5 0ZM4.3 1.2C2.9 1.2 2.2 2.5 2.2 4.3S3 7.8 4.7 7.8C6.1 7.8 6.8 6.5 6.8 4.7S6 1.2 4.3 1.2Z";
const stem = "M0 9L.8 8V2L.1 1.1 2.9 .2V1.6Q4.3 0 6 0C8 0 8.8 1.2 8.8 3V8L9.6 9H6L6.7 8V3.4Q6.7 .3 2.9 2.8V8L3.7 9Z";

const Lettering = memo(function Lettering() {
  return (
    <svg viewBox="0 0 108 20" role="status" aria-label="Out of melee range">
      <title>OUT OF RANGE</title>
      <g fillRule="evenodd" strokeLinejoin="round">
        <path d="M9 3C13 3 15.4 5.5 15.4 9.1S12.6 15.2 9 15.2 2.6 12.8 2.6 9.1 5.1 3 9 3ZM8.6 4.4C6.2 4.4 5 6.5 5 8.8 5 12 6.7 13.8 9.4 13.8 11.8 13.8 13 11.8 13 9.5 13 6.5 11.3 4.4 8.6 4.4Z" />
        <path transform="translate(26.6 15) rotate(180)" d={stem} />
        <path d="M27.7 7.2V6.6L31 3.4V6.2H34L33.6 7.5H31V12.3Q31 14.6 34 13.2L34.3 14Q29 17 29 12.8V7.5Z" />
        <path transform="translate(39 6)" d={oval} />
        <path d="M49 7.5V6.7L50.4 6.1Q50.4 1.5 56 2.2V4Q52.4 2.6 52.4 6.2H55.2L54.7 7.5H52.4V14L53.5 15H49.5L50.4 14V7.5Z" />
        <path d="M59.5 15L60.2 14V8L59.5 7 62.3 6.2V8Q64.2 5.5 66.4 6.3L66 8.4Q64.5 7.5 62.3 9.3V14L63.5 15Z" />
        <path d="M67.1 8.6L67.5 6.9Q73.9 4.1 74 9.2V13.7L75 14.6 72.5 15.1 72 13.9Q70.8 15.2 69 15.2C65.5 15.2 65 10.4 72 9.5V9Q72 5.9 67.1 8.6ZM72 10.6Q68.6 11.1 68.6 12.7T72 12.8Z" />
        <path transform="translate(76 6)" d={stem} />
        <path d="M95.6 6L95 7.5 93.6 7.4C96.6 12.4 89.4 11.4 89.4 12.6 89.4 13.7 95.4 11.9 95.4 15.3 95.4 19.1 86.3 19.9 86.3 16.7Q86.3 15.4 88.2 14.2Q86.4 12.9 88.9 11.6C84.9 10.7 86.4 5 91 6.1ZM90.4 7.1C88.3 7.1 88.6 10.8 90.7 10.8 92.9 10.8 92.7 7.1 90.4 7.1ZM89.4 14.6C86.1 17.5 93.5 17.8 93.5 15.9Q93.5 14.6 89.4 14.6Z" />
        <path d="M104.3 10.4H98.4Q98.8 15.1 104 12.9V14C100 17 96.2 14.2 96.2 10.6 96.2 5.3 104.3 3.6 104.3 10.4ZM98.4 9.2H102.3C102.1 6.4 98.9 6.3 98.4 9.2Z" />
        <circle cx="106.3" cy="14" r="1.2" />
      </g>
    </svg>
  );
});

function Notice({ now }: { now: number }) {
  const refusal = useFrame(({ press }) => press?.result.reason === "out_of_range" ? press : undefined);
  const denied = refusal?.elapsed;
  const [start, setStart] = useState(now);
  if (now < start) setStart(now);
  else if (denied !== undefined && denied > start && denied <= now) setStart(denied);
  const age = now - start;
  if (age >= 2.4) return null;
  return (
    <div
      className="range-warning"
      data-refusal={refusal && (refusal.result.detail === "Out of melee range" ? "melee" : "specific")}
      style={{ opacity: Math.min(1, (2.4 - age) / 0.55) }}
    >
      <Lettering />
    </div>
  );
}

export function RangeWarning({ s }: { s: Snapshot }) {
  const near = s.inMelee ?? (s.distance === undefined || s.distance <= 5);
  if (near || s.finished) return null;
  const actors = s.actors;
  const live = actors
    ? ["target", "player"].every((id) => actors.some((actor) => actor.id === id && actor.health > 0))
    : s.targetHealthPct > 0;
  return live ? <Notice now={s.elapsed ?? s.t} /> : null;
}
