import { create } from "zustand";
import type {
  TrainerEngine,
  Session,
  SessionReport,
  Expectation,
  Finding,
  Snapshot,
  PressResult,
  CombatEvent,
  DenyReason,
} from "../../contracts/engine";
import type { Profile } from "../../contracts/profile";
import { mockEngine } from "./engine/mockEngine";
import { capture, slotNumber } from "./input/binds";
import { explain, pressMessage } from "./input/feedback";
import { resolveSlot, type BarProfile } from "./input/macros";
import { recordUnboundUses } from "./input/uses";
import { actionKeys } from "./screens/compare";
import { createSetup } from "./setup/config";
import { stage } from "./scene/stage";
import type { Stage } from "../../contracts/scene";

type Mode = SessionReport["mode"];
type Phase = "start" | "countdown" | "fight" | "results";
type Result = SessionReport & {
  expectation: Expectation;
  findings: Finding[];
  inputLog: string[];
  standIns: string[];
};
export const usePhase = create<{ phase: Phase; mode: Mode }>(() => ({
  phase: "start",
  mode: "manual",
}));
export const useFrame = create<{ snapshot: Snapshot | null; count: number; log: string[]; refusal?: PressResult; ending?: Stage["ending"] }>(() => ({
  snapshot: null,
  count: 0,
  log: [],
}));

function loadout({ config, equipped }: ReturnType<typeof createSetup>["current"]) {
  return { gear: config.gear, twoHand: equipped.includes("Two-Hand"), shield: equipped.includes("Shields") };
}

export async function controller(engine: TrainerEngine, profile: Profile, sample: boolean) {
  const setup = createSetup(engine, profile, location.search);
  const scene = await stage(document.getElementById("scene")!, loadout(setup.current));
  const app = createPractice(engine, profile, sample, scene, location.search, setup);
  function skip(event: Event) {
    if (!app.ending()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!(event instanceof KeyboardEvent && event.repeat)) app.skipEnding();
  }
  window.addEventListener("keydown", skip, true);
  window.addEventListener("click", skip, true);
  capture(app.active, app.pressKey, window, app.releaseForward);
  scene.run(app.frame);
  return { app, hooks: scene.hooks };
}

type Scene = Pick<Stage, "standIn" | "noGL" | "frame" | "show" | "zoom" | "home"> &
  Partial<Pick<Stage, "frozen" | "equip" | "stepPreview" | "ending" | "previewing">>;

export function createPractice(
  engine: TrainerEngine,
  profile: Profile,
  sample: boolean,
  scene: Scene,
  search: string,
  setup = createSetup(engine, profile, search),
) {
  const lookup = (name: string) => setup.current.lookup(name);
  const barProfile: BarProfile = {
    ...profile, lookup,
    equipmentName: (name) => setup.current.lookup.equipmentName(name),
    get slots() { return setup.current.slots; },
    get hud() { return setup.current.hud; },
    get character() { return { ...profile.character, race: setup.current.race }; },
  };
  const standIns = [
    engine === mockEngine ? "stand-in engine" : "",
    sample ? "sample profile" : "",
    scene.standIn ? "stand-in art" : "",
    scene.noGL ? "WebGL unavailable" : "",
  ].filter(Boolean);
  let session: Session | null = null,
    result: Result | null = null,
    forward = false,
    seed = 0;
  let last = performance.now();
  let finalSnapshot: Snapshot | null = null;
  let inputLog: string[] = [],
    unsupported: PressResult[] = [];
  const phase = () => usePhase.getState().phase;
  function log(text: string, t?: number, preparation = useFrame.getState().snapshot?.phase === "prepull") {
    if (text.endsWith(" · queued") && inputLog.at(-1)?.endsWith("  " + text)) return;
    const s = useFrame.getState().snapshot;
    const time = preparation ? "Prep " + (t ?? s?.elapsed ?? 0).toFixed(1) : (t ?? s?.t ?? 0).toFixed(1);
    const line = time + "  " + text;
    inputLog.push(line);
    useFrame.setState({ log: inputLog.slice(s?.phase === "prepull" ? -5 : -4) });
  }
  function start(mode: Mode, nextSeed = Math.floor(Math.random() * 0xffffffff)) {
    session?.dispose();
    finalSnapshot = null;
    seed = nextSeed >>> 0;
    session = engine.createSession(setup.current.config, seed, mode);
    result = null;
    inputLog = [];
    unsupported = [];
    forward = false;
    scene.equip?.(loadout(setup.current));
    scene.home(false);
    const live = session.snapshot().phase === "prepull";
    if (!live) session.start();
    useFrame.setState({ snapshot: session.snapshot(), count: 0, log: [], refusal: undefined, ending: undefined });
    usePhase.setState({ phase: mode === "autopilot" ? "countdown" : "fight", mode });
    if (live) {
      useFrame.setState({ log: ["Prepare · W to approach or 2 to dash"] });
      advance(0);
    }
    last = performance.now();
  }
  function finish() {
    if (!session) return;
    const report = session.finish();
    session.dispose();
    session = null;
    if (unsupported.length) {
      report.presses = [...report.presses, ...unsupported].sort((a, b) => a.t - b.t);
      for (const { reason } of unsupported) {
        if (reason) report.deniedByReason[reason] = (report.deniedByReason[reason] ?? 0) + 1;
      }
    }
    const expectation = engine.expectation(report.config, engine === mockEngine ? 32 : 500, seed);
    const findings = engine.analyze(report, expectation);
    const keys = actionKeys(barProfile, lookup, setup.current.equipped);
    findings.push(...recordUnboundUses(barProfile, expectation.perFight.uses, keys));
    result = { ...report, expectation, findings, inputLog, standIns };
    usePhase.setState({ phase: "results" });
    if (finalSnapshot) useFrame.setState({ snapshot: finalSnapshot, ending: undefined });
  }
  function refused(command: string, reason: DenyReason, state: Snapshot, t = state.t) {
    const info = lookup(command);
    const keys = reason === "swing_queued" ? actionKeys(barProfile, lookup, setup.current.equipped) : undefined;
    const detail = explain(reason, state, info, keys, setup.current.config.session.stopCastingClearsQueue);
    const refusal: PressResult = { command, reason, detail, outcome: "denied", t };
    useFrame.setState({ refusal });
    scene.show({ kind: "denied", command, reason, detail, t });
    const message = reason === "not_modeled" ? "not modeled" : detail;
    log((info?.name ?? command) + " · " + message);
    return refusal;
  }
  function advance(seconds: number, fast = false, pressed?: string) {
    if (!session) return;
    const before = useFrame.getState().snapshot;
    let preparing = before?.phase === "prepull";
    const scripted = phase() === "countdown" || setup.current.config.session.autoPrepull;
    const events: CombatEvent[] = [];
    if (fast && preparing && !before?.elapsed && (!inputLog.length || scripted)) {
      if (scripted) {
        if (!before?.travel) events.push(...session.advance(3.6));
        const path = session.snapshot().travel;
        if (path?.kind === "walk") events.push(...session.advance(path.duration));
      } else {
        session.start();
      }
    }
    events.push(...session.advance(seconds));
    const snapshot = session.snapshot();
    for (const [index, event] of events.entries()) {
      if (event.kind === "phase" && event.phase === "start") preparing = false;
      if (event.kind === "denied") {
        refused(event.command, event.reason, snapshot, event.t);
        continue;
      }
      if (event.kind === "cast" && (event.queued || scripted && event.command !== pressed && (preparing || event.t === 0))) {
        log((lookup(event.command)?.name ?? event.command) + " · cast", event.t, preparing);
      }
      if (!fast || !snapshot.finished && index >= events.length - 6) scene.show(event);
    }
    if (phase() === "countdown" && snapshot.started) usePhase.setState({ phase: "fight" });
    if (snapshot.finished || snapshot.t >= snapshot.duration) finalSnapshot = snapshot;
    useFrame.setState({ snapshot: finalSnapshot ? { ...snapshot, finished: false } : snapshot, count: 0 });
    if (finalSnapshot && !("ending" in scene)) finish();
  }
  function ending() {
    const beat = scene.ending;
    return !!session && (!!finalSnapshot || !!beat && !scene.previewing && beat.remaining <= beat.endingDuration);
  }
  function skipEnding() {
    if (!ending()) return;
    const s = useFrame.getState().snapshot!;
    if (!finalSnapshot) advance(s.duration - s.t, true);
    finish();
  }
  function checkEnding() {
    if (!session || !scene.ending) return;
    useFrame.setState({ ending: scene.ending });
    if (finalSnapshot && scene.ending.remaining <= 0) finish();
  }
  function pressSlot(slot: number) {
    if (ending()) return;
    if (!session || phase() !== "fight" || usePhase.getState().mode !== "manual") return;
    const action = barProfile.slots[slot];
    if (!action) {
      refused("Empty slot " + slot, "not_modeled", session.snapshot());
      return;
    }
    const before = session.snapshot();
    const { steps } = resolveSlot(barProfile, action, {
      stance: before.stance,
      combat: before.started,
      equipped: setup.current.equipped,
    });
    useFrame.setState({ refusal: undefined });
    for (const { action: name, skip } of steps) {
      if (skip) {
        const command = name.split(/\s/)[0];
        const detail = "Skipped " + command;
        scene.show({ kind: "denied", t: before.t, command, reason: "not_modeled", detail });
        log(detail);
        continue;
      }
      const command = lookup(name);
      if (!command) {
        if (name === "startattack") continue;
        const item = setup.current.lookup.equipmentName(name);
        const denied = refused(item ?? name, item ? "no_on_use" : "not_modeled", before);
        if (before.started) unsupported.push(denied);
        continue;
      }
      const state = useFrame.getState().snapshot!;
      if (command.id === "start_attack" && state.autoAttacking && steps.length > 1 &&
        (state.started || state.travel || (state.distance ?? Infinity) > 5)) continue;
      const press = session.press(command.id);
      if (press.reason && engine === mockEngine) refused(command.id, press.reason, before);
      if (!press.reason) {
        const after = session.snapshot();
        if (state.autoAttacking === false && after.autoAttacking && command.id !== "start_attack")
          log("Auto attack · on");
        log(pressMessage(command, press, after));
      }
      advance(0, false, command.id);
    }
    useFrame.setState({ snapshot: session.snapshot() });
  }
  function pressKey(key: string) {
    if (ending()) return skipEnding();
    const bind = profile.binds.find((b) => b.key === key.toUpperCase());
    const snapshot = useFrame.getState().snapshot;
    if (!snapshot || !session) return;
    if ((key === "W" && !bind || bind?.command === "TOGGLEAUTORUN") && usePhase.getState().mode === "manual") {
      forward = key === "W";
      if (!forward || snapshot.travel?.kind !== "walk") {
        const press = session.press("walk");
        if (!press.reason) log(snapshot.travel ? "Stopped" : "Moving to target");
        advance(0, false, "walk");
      }
      return;
    }
    if (!bind) return;
    if (bind.command.startsWith("CAMERAZOOM")) return scene.zoom(bind.command === "CAMERAZOOMOUT");
    const slot = slotNumber(bind.command, profile.stancePages, snapshot.stance);
    if (slot !== null) pressSlot(slot);
    else if (bind.command !== "NONE") refused(bind.command, "not_modeled", snapshot);
  }
  function frame(now: number) {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    if (session && !scene.frozen && !finalSnapshot) advance(dt);
    scene.frame(Math.min(dt, 0.1), finalSnapshot ?? useFrame.getState().snapshot);
    checkEnding();
  }
  return {
    frame,
    ending, skipEnding,
    active: () => !!session && !ending(),
    profile: barProfile,
    setup,
    get config() { return setup.current.config; },
    get warnings() { return setup.current.warnings; },
    lookup,
    get equipped() { return setup.current.equipped; },
    standIns,
    start,
    pressKey,
    releaseForward() {
      if (forward && session && session.snapshot().travel?.kind === "walk" && !session.snapshot().started) {
        session.press("walk");
        log("Stopped");
        advance(0);
      }
      forward = false;
    },
    pressSlot,
    back() {
      session?.dispose();
      finalSnapshot = null;
      session = null;
      scene.home(true);
      useFrame.setState({ snapshot: null, ending: undefined });
      usePhase.setState({ phase: "start" });
    },
    fastForward(seconds: number) {
      if (!Number.isFinite(seconds) || seconds < 0) throw Error("Expected non-negative seconds");
      if ((!session || finalSnapshot || scene.frozen && scene.previewing) && scene.stepPreview) scene.stepPreview(seconds);
      else {
        advance(seconds, true);
        scene.frame(0.016, finalSnapshot ?? useFrame.getState().snapshot);
      }
      checkEnding();
      last = performance.now();
    },
    state() {
      const s = finalSnapshot ?? useFrame.getState().snapshot;
      const current = usePhase.getState();
      return { ...s, ...current, ending: scene.ending, phase: ending() ? "ending" : current.phase === "fight" && s?.phase === "prepull" ? "prepull" : current.phase, snapshot: s, standIns };
    },
    report: () => result,
  };
}

export type App = ReturnType<typeof createPractice>;
