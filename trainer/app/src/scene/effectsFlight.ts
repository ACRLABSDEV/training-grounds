import { Vector3 } from "three";
import type { PressResult } from "../../../contracts/engine";
import type { SceneEvent } from "../../../contracts/scene";
import { Brush, type Point, gold, white } from "./effectsBrush";
import { around, chip, dust } from "./effectsGround";
import { blast } from "./effectsStrike";
import { projectile } from "./effectsWarrior";
import { METRES_PER_YARD } from "./travel";

type Flight = { event: SceneEvent; start: number; from?: Point; ground?: Point };
type Aim = { point: Point; t: number; source: string };

function detonate(b: Brush, p: Point, t: number) {
  const a = 1 - t * t;
  const reach = t * (2 - t);
  b.poolLight(p, 2.13, 0xff6e14, a * 0.55);
  b.ring(p, 0.25 + 1.47 * reach, 0.13, gold, a * 0.69);
  b.ring(p, 0.27 + 1.47 * reach, 0.057, white, a * 0.91);
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const r = 0.38 + reach * (1.26 + 0.27 * Math.sin(i * 3.77));
    dust(b, around(b, p, angle, r), 0.18 + 0.39 * reach, a * 0.92, i);
    chip(b, p, angle, r + 0.34 * t, 0.42 + 0.19 * Math.sin(i * 8), t, 0.065, a, gold);
  }
  blast(b, around(b, p, 0, 0, 0.39 + 0.47 * t), t);
}

export function projectiles(b: Brush) {
  const pending = new Map<string, Point>();
  const active: Flight[] = [];
  let aim: Aim | undefined;

  function pressed({ ground, command, outcome }: PressResult) {
    if (outcome === "denied") return;
    if (!ground) pending.delete(command);
    else pending.set(command, new Vector3(ground.x * METRES_PER_YARD, 0.052, ground.z * METRES_PER_YARD));
  }

  function receive(event: SceneEvent, time: number) {
    if (event.kind === "cast") {
      const point = pending.get(event.command);
      if (!point) return;
      pending.delete(event.command);
      const source = event.command === "thorium_grenade" ? event.command : "explosive";
      aim = { point, t: event.t, source };
    }
    if (event.kind !== "damage" || !/^(explosive|thorium_grenade)$/.test(event.source)) return;
    const ground = aim?.t === event.t && aim.source === event.source ? aim.point : undefined;
    aim = undefined;
    active.push({ event, start: Math.max(time, event.contactTime - 0.14), ground });
  }

  function draw(time: number, hand: Point, target?: Point) {
    for (let i = active.length - 1; i >= 0; i--) {
      const flight = active[i];
      const { event, start, ground } = flight;
      const age = time - event.contactTime;
      if (age >= 0) {
        if (!ground || age >= 0.43) active.splice(i, 1);
        else detonate(b, ground, age / 0.43);
      } else if (time >= start) {
        flight.from ??= hand.clone();
        const destination = ground ?? target;
        if (destination)
          projectile(b, flight.from, destination, (time - start) / (event.contactTime - start));
      }
    }
  }

  return {
    pressed,
    receive,
    draw,
    aimed: (event: SceneEvent) => active.some(f => f.event === event && f.ground),
    reset() {
      pending.clear();
      active.length = 0;
      aim = undefined;
    },
  };
}
