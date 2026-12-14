import * as T from "three";
import type { CombatEvent, Snapshot } from "../../../contracts/engine";
import type { Loadout, SceneFrame, SceneSetup, Stage } from "../../../contracts/scene";
import { soundscape } from "../audio";
import { animation } from "./animation";
import { loadAssets } from "./assets";
import { camera } from "./camera";
import { effects } from "./effects";
import { environment } from "./environment";
import { feedback } from "./feedback";
import { contextAttributes, render } from "./render";
import { measure } from "./stats";
import { target } from "./target";
import { warrior } from "./warrior";

export async function stage(container: HTMLElement, loadout: Loadout): Promise<Stage> {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", contextAttributes);
  const renderer = gl ? new T.WebGLRenderer({ canvas, context: gl }) : null;
  if (renderer) container.append(canvas);
  const scene = new T.Scene();
  const assets = await loadAssets(renderer);
  return assemble({ container, canvas, renderer, scene, assets }, loadout);
}

export async function assemble(setup: SceneSetup, loadout: Loadout): Promise<Stage> {
  const { container, renderer, scene } = setup;
  const [yard, fighter] = await Promise.all([environment(setup), warrior({ ...setup, loadout })]);
  const player = animation({ ...setup, warrior: fighter });
  const cast = { ...setup, warrior: fighter, animation: player };
  const opponent = await target(cast);
  const world = { ...cast, target: opponent, environment: yard };
  const view = camera(world);
  const visible = { ...world, camera: view.camera };
  const fx = effects(visible);
  const text = feedback(visible);
  const sound = await soundscape(player, setup.assets);
  const output = render(visible);
  const modules = [yard, fighter, player, sound, opponent, view, fx, text, output];
  const actors = { warrior: player, target: opponent };
  const metrics = measure(scene, renderer);
  let time = 0;
  let frozen = false;
  let hudVisible = true;
  let preview = false;
  let endingStart: number | undefined;
  let lastStrike = 0;
  const endingDuration = 2.1;
  const remaining = () => Math.max(0, endingDuration - (time - (endingStart ?? time)));
  let snapshot: Snapshot | null = null;
  const pending: CombatEvent[] = [];

  function draw(dt = 0) {
    time += dt;
    const events = pending.splice(0).map((event) => ({ ...event, contactTime: time }));
    if (events.some(e => e.kind === "phase" && e.phase === "start")) {
      endingStart = undefined;
      lastStrike = 0;
    }
    const end = snapshot?.finished || events.some(e => e.kind === "phase" && e.phase === "end");
    const frame: SceneFrame = {
      dt,
      time,
      endingStart,
      endingDuration,
      snapshot,
      frozen,
      hudVisible,
      events: end ? events.filter(e => e.kind !== "phase" || e.phase !== "end") : events,
    };
    for (const module of modules) {
      const keepHud = (module === fx || module === text) && remaining() > 0;
      module.update(keepHud && snapshot?.finished ? { ...frame, snapshot: { ...snapshot, finished: false } } : frame);
      if (module !== player || endingStart !== undefined || (!events.length && !end)) continue;
      let landed = false;
      for (const hit of player.contacts) {
        if (hit.kind !== "damage" || hit.amount <= 0 || hit.outcome === "tick") continue;
        lastStrike = Math.max(lastStrike, hit.contactTime);
        landed = true;
      }
      const terminal = landed && snapshot?.started && snapshot.duration - snapshot.t <
        Math.min(snapshot.gcd.remaining, snapshot.swing.main.remaining, snapshot.swing.off?.remaining ?? Infinity);
      if (end || terminal) frame.endingStart = endingStart = Math.max(time, lastStrike);
    }
  }
  function resize() {
    const { clientWidth, clientHeight } = container;
    view.camera.aspect = clientWidth / clientHeight;
    view.camera.updateProjectionMatrix();
    output.resize(clientWidth, clientHeight);
    draw();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  return {
    get standIn() {
      return !renderer || yard.standIn || fighter.standIn || opponent.standIn;
    },
    noGL: !renderer,
    get frozen() {
      return frozen;
    },
    get previewing() {
      return preview;
    },
    get ending() {
      return endingStart === undefined ? undefined : { endingStart, endingDuration, remaining: remaining() };
    },
    equip: fighter.equip,
    show(event) {
      pending.push(event);
    },
    home(on) {
      snapshot = null;
      preview = false;
      endingStart = undefined;
      lastStrike = 0;
      time = 0;
      view.home(on);
      text.reset();
      fx.reset();
      sound.reset();
      draw();
    },
    zoom: view.zoom,
    frame(dt, state) {
      snapshot = state;
      draw(!frozen && (preview || (state && (!state.finished || remaining() > 0))) ? dt : 0);
    },
    stepPreview: draw,
    run(tick) {
      function loop(now: number) {
        metrics.tick(now);
        tick(now);
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    },
    hooks: {
      ...sound.hooks,
      view(nameOrParams) {
        view.view(nameOrParams);
        draw();
      },
      hud(visible) {
        hudVisible = visible;
        document.getElementById("root")!.style.visibility = visible ? "" : "hidden";
        draw();
      },
      freeze(on) {
        frozen = on;
        draw();
      },
      pose(who, clip, seconds) {
        actors[who].pose(clip, seconds);
        draw();
      },
      play(who, clip) {
        actors[who].play(clip);
        preview = true;
        draw();
      },
      fire(event) {
        preview = true;
        pending.push(event);
        draw();
      },
      stats: metrics.stats,
    },
  };
}
