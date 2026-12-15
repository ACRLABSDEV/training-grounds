import * as T from "three";
import type { CombatEvent, Snapshot } from "../../../contracts/engine";
import type { Loadout, MotionSample, SceneDiagnostics, SceneEvent, SceneFrame, SceneSetup, Stage } from "../../../contracts/scene";
import { soundscape } from "../audio";
import { animation } from "./animation";
import { loadAssets } from "./assets";
import { camera } from "./camera";
import { effects } from "./effects";
import { environment } from "./environment";
import { feedback } from "./feedback";
import { contextAttributes, render } from "./render";
import { adaptiveBuffer, contact, diagnostics } from "./stageDiagnostics";
import { picker } from "./stagePick";
import { measure } from "./stats";
import { target } from "./target";
import { sceneActor, sceneEvents, sceneWorld } from "./travel";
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
  const equipment = setup.assets.model("weapons");
  const assets: SceneSetup["assets"] = {
    ...setup.assets,
    model: key => key === "weapons" ? equipment : setup.assets.model(key),
  };
  const [yard, fighter, items] = await Promise.all([environment(setup), warrior({ ...setup, loadout, assets }), equipment]);
  const player = animation({ ...setup, warrior: fighter });
  const cast = { ...setup, warrior: fighter, animation: player, controlled: true };
  const opponent = await target(cast);
  if (renderer) {
    for (const clip of fighter.clips) player.pose(clip.name, 0);
    player.reset?.();
    for (const clip of opponent.clips) opponent.play(clip.name);
    opponent.reset?.();
  }
  const previewZ = opponent.root.position.z;
  const roots = { player: fighter.root, target: opponent.root };
  const absent = new Map<T.Group, boolean>();
  const initial = sceneWorld(null, previewZ);
  let world = initial;
  function restoreVisibility() {
    for (const [root, wasVisible] of absent) root.visible = wasVisible;
    absent.clear();
  }
  function place() {
    if (absent.size) restoreVisibility();
    for (const { id, position, facing } of world.actors) {
      const root = roots[id];
      root.position.copy(position);
      const yaw = (id === "player" ? Math.PI : 0) - facing;
      if (root.rotation.y !== yaw) root.rotation.y = yaw;
    }
  }
  place();
  const subjects = { ...cast, target: opponent, environment: yard };
  const view = camera(subjects);
  const visible = { ...subjects, camera: view.camera };
  const fx = effects(visible);
  const text = feedback(visible);
  const sound = await soundscape(player, setup.assets);
  const output = render(visible);
  let buffer: ReturnType<typeof adaptiveBuffer> | undefined;
  let frameStamp: number | undefined;
  const actors = { warrior: player, target: opponent };
  const metrics = measure(scene, renderer);
  const standIn = () => !renderer || yard.standIn || fighter.standIn || opponent.standIn;
  let poses: SceneDiagnostics["poses"] = {};
  let time = 0;
  let dt = 0;
  let frozen = false;
  let hudVisible = true;
  let selected = true;
  let preview = false;
  let endingStart: number | undefined;
  const endingDuration = 0.6;
  const remaining = () => Math.max(0, endingDuration - (time - (endingStart ?? time)));
  let snapshot: Snapshot | null = null;
  let closing: Snapshot | undefined;
  const quiet: readonly SceneEvent[] = [];
  const pending: CombatEvent[] = [];
  const recent: SceneEvent[] = [];
  const pendingMotion: MotionSample[] = [];
  let motion: MotionSample[] | undefined;

  function setSnapshot(state: Snapshot | null) {
    if (snapshot === state) return;
    snapshot = state;
    world = state ? sceneWorld(state, previewZ) : initial;
    closing = state?.finished ? { ...state, finished: false } : undefined;
  }

  function draw(nextTime = time) {
    dt = Math.max(0, nextTime - time);
    time = nextTime;
    place();
    const events = pending.length ? sceneEvents(pending, snapshot, time) : quiet;
    pending.length = 0;
    let count = 0;
    while (count < pendingMotion.length && pendingMotion[count].time <= time) ++count;
    motion = count ? pendingMotion.splice(0, count) : undefined;
    let end = false;
    for (const event of events) {
      if (event.kind !== "phase") continue;
      if (event.phase === "start") endingStart = undefined;
      if (event.phase === "end") end = true;
    }
    if (snapshot?.finished || end) endingStart ??= snapshot?.elapsed ?? time;
    const frame: SceneFrame = {
      dt,
      time,
      world,
      motion,
      selected,
      endingStart,
      endingDuration,
      snapshot,
      frozen,
      hudVisible,
      events: end ? events.filter(e => e.kind !== "phase" || e.phase !== "end") : events,
    };
    yard.update(frame);
    fighter.update(frame);
    player.update(frame);
    if (player.contacts.length) {
      recent.push(...player.contacts);
      if (recent.length > 64) recent.splice(0, recent.length - 64);
    }
    opponent.update(frame);
    view.update(frame);
    for (const { id } of initial.actors) {
      if (world.actors.includes(world[id])) continue;
      const root = roots[id];
      absent.set(root, root.visible);
      root.visible = false;
    }
    sound.update(frame);
    const overlay = closing && remaining() > 0 ? { ...frame, snapshot: closing } : frame;
    fx.update(overlay);
    text.update(overlay);
    if (!renderer) {
      fighter.root.updateMatrixWorld();
      opponent.root.updateMatrixWorld();
    }
    if (!buffer || frozen || frameStamp === undefined) return output.update(frame);
    buffer.begin(frameStamp);
    try {
      output.update(frame);
    } finally {
      buffer.end();
    }
  }
  function step(seconds: number, state: Snapshot | null) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Expected non-negative seconds");
    const ending = state?.finished && snapshot?.finished;
    setSnapshot(state);
    if (ending) {
      if (remaining() > 0) draw(time + Math.min(remaining(), seconds));
    } else if (state?.finished && state.elapsed !== undefined) {
      draw(Math.max(state.elapsed, Math.min(state.elapsed + endingDuration, time + seconds)));
    } else {
      draw(state?.elapsed ?? time + seconds);
    }
  }
  let width = 0;
  let height = 0;
  let scale = 0;
  const display = setup.canvas.ownerDocument?.defaultView;
  function resize() {
    const { clientWidth, clientHeight } = container;
    const ratio = display?.devicePixelRatio ?? 1;
    if (!clientWidth || !clientHeight || (width === clientWidth && height === clientHeight && scale === ratio)) return;
    width = clientWidth;
    height = clientHeight;
    scale = ratio;
    view.camera.aspect = clientWidth / clientHeight;
    view.camera.updateProjectionMatrix();
    buffer?.dispose();
    output.resize(clientWidth, clientHeight);
    buffer = renderer && ratio > 1.5 ? adaptiveBuffer(renderer, width, height) : undefined;
    if (frozen || !snapshot) draw();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  if (renderer) {
    const strikes: SceneEvent[] = [
      { kind: "damage", source: "mh_white", label: "Main hand", outcome: "crit", hand: "main", amount: 1, t: 0, contactTime: 0 },
      { kind: "damage", source: "oh_white", label: "Off hand", outcome: "dodge", hand: "off", amount: 0, t: 0, contactTime: 0 },
    ];
    for (const command of ["whirlwind", "bloodthirst", "sunder_armor", "execute"])
      strikes.push({ kind: "cast", command, queued: false, t: 0, contactTime: 0 });
    for (const strike of strikes) {
      const preview: SceneFrame = {
        time: 0, dt: 0, world: initial, snapshot: null, events: [strike], hudVisible: false, frozen: true,
      };
      player.update(preview);
      opponent.update(preview);
      fx.update(preview);
      const contact = player.contacts[0]?.contactTime ?? 0;
      const impact = { ...preview, time: contact, dt: contact, events: [] };
      player.update(impact);
      opponent.update(impact);
      fx.update(impact);
      fx.reset();
      opponent.reset?.();
      player.reset?.();
    }
    const maps = new Set<T.Texture>();
    function collect(node: T.Object3D) {
      if (!(node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Sprite || node instanceof T.Line)) return;
      for (const material of [node.material].flat()) {
        for (const value of Object.values(material)) {
          if (value instanceof T.Texture && value.image && !value.isRenderTargetTexture) maps.add(value);
        }
      }
    }
    scene.traverse(collect);
    items?.scene.traverse(collect);
    for (const texture of maps) renderer.initTexture(texture);
    await renderer.compileAsync(scene, view.camera);
    if (items) await renderer.compileAsync(items.scene, view.camera, scene);
  }

  return {
    get standIn() {
      return standIn();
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
    pressed(press) {
      player.pressed?.(press);
      sound.pressed?.(press);
      fx.pressed?.(press);
    },
    pick: picker(setup.canvas, view.camera, roots, view.playerDepth),
    select(id) {
      selected = id === "target";
    },
    show(event) {
      pending.push(event);
    },
    sample(state) {
      const { elapsed, travel, airborne, phase, finished } = state;
      if (elapsed === time) return view.sample?.(state);
      if (elapsed === undefined || !(elapsed > (pendingMotion.at(-1)?.time ?? time))) return;
      view.sample?.(state);
      const live = state.actors?.find(actor => actor.id === "player");
      const player = live ? sceneActor(live) : sceneWorld(state, previewZ).player;
      pendingMotion.push({ time: elapsed, player, travel, airborne, phase, finished });
    },
    home(on, first) {
      setSnapshot(on ? null : first ?? null);
      pending.length = recent.length = pendingMotion.length = 0;
      motion = undefined;
      poses = {};
      selected = true;
      preview = false;
      endingStart = undefined;
      time = 0;
      place();
      view.home(on);
      player.reset?.();
      opponent.reset?.();
      text.reset();
      fx.reset();
      sound.reset();
      if (!snapshot) draw();
    },
    zoom: view.zoom,
    look(input) {
      return view.look?.(input);
    },
    resetCamera() {
      restoreVisibility();
      view.resetCamera?.();
      if (frozen) draw();
    },
    frame(dt, state) {
      if (!frozen) step(dt, state);
    },
    step,
    stepPreview(seconds) {
      draw(time + seconds);
    },
    run(tick) {
      let failures = 0;
      function loop(now: number) {
        requestAnimationFrame(loop);
        try {
          if (display && scale !== display.devicePixelRatio) resize();
          metrics.tick(now);
          frameStamp = now;
          tick(now);
          failures = 0;
        } catch (error) {
          ++failures;
          if (failures === 1) console.error("Training frame skipped", error);
          if (failures === 1 || failures === 3)
            container.dispatchEvent?.(new CustomEvent("trainingframeerror", { detail: failures }));
        } finally {
          frameStamp = undefined;
        }
      }
      requestAnimationFrame(loop);
    },
    hooks: {
      ...sound.hooks,
      scene() {
        return diagnostics(subjects, view, world, recent, { time, dt, motion, frozen, poses, standIn: standIn() });
      },
      contact(hand) {
        const socket = fighter.sockets[hand === "main" ? "hand_r" : "hand_l"];
        return socket && fighter.root.visible ? contact(socket, opponent.root, view.camera, time) : null;
      },
      view(nameOrParams) {
        restoreVisibility();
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
      },
      pose(who, clip, seconds) {
        actors[who].pose(clip, seconds);
        poses[who] = { clip, seconds };
        draw();
      },
      play(who, clip) {
        actors[who].play(clip);
        delete poses[who];
        preview = true;
        draw();
      },
      fire(event) {
        preview = true;
        pending.push({ ...event, elapsed: time });
        draw();
      },
      stats: metrics.stats,
    },
  };
}
