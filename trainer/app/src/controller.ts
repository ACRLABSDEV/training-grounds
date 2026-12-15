import { create } from "zustand";
import { toast } from "sonner";
import type {
  TrainerEngine,
  Session,
  SessionReport,
  Expectation,
  Finding,
  MotionInput,
  Snapshot,
  PressResult,
  PressRoute,
  DenyReason,
} from "../../contracts/engine";
import type { Profile, ProfileSlot } from "../../contracts/profile";
import type { LookInput, Stage } from "../../contracts/scene";
import { frameCadence } from "./frameCadence";
import { recentLog } from "./hud/log";
import { capture, slotNumber, type PhysicalInput } from "./input/binds";
import { movement, movementBinds } from "./input/movement";
import { createTargeting, needsTarget, type TargetMarker, type TargetResult } from "./input/targeting";
import { explain, pressMessage } from "./input/feedback";
import { liveEquipment, resolveSlot, shouldHoldWheel, type BarProfile, type Step } from "./input/macros";
import { passiveSpell, recordUnboundUses, supplies, unavailableUse } from "./input/uses";
import { createRehearsal, type RehearsalPlan } from "./rehearsal";
import { actionKeys } from "./screens/compare";
import { createSetup } from "./setup/config";
import { referenceKey } from "./setup/reference";
import { repeatTracker } from "./scene/feedbackRepeat";
import { stage } from "./scene/stage";

type Mode = SessionReport["mode"];
type Phase = "start" | "countdown" | "fight" | "results";
type Result = SessionReport & {
  expectation: Expectation;
  findings: Finding[];
  inputLog: string[];
  standIns: string[];
};
type PreviousAttempt = Pick<SessionReport, "seed" | "mode" | "config" | "tally" | "replay">;
function sameAttempt(result: Result, other: Pick<PreviousAttempt, "seed" | "mode" | "config">) {
  return result.mode === "manual" && other.mode === "manual" && result.seed === other.seed &&
    !result.replay && !result.expectation.replay && !result.findings.some((f) => f.id === "replay") &&
    referenceKey(result.config) === referenceKey(other.config);
}
type PressSource = { slot?: number; key?: string; sequence?: number };
type PressSignal = PressSource & { elapsed: number; result: PressResult; repeat?: boolean };
type RoutedPress = { result: PressResult; route?: PressRoute };
function attachRoutes(report: SessionReport, submitted: RoutedPress[], releases: RoutedPress[]) {
  const byId = new Map<number, RoutedPress>();
  for (const input of submitted) {
    if (input.result.historyId !== undefined) byId.set(input.result.historyId, input);
  }
  function attach(rows: PressResult[], recorded: RoutedPress[], release: boolean) {
    for (const [i, row] of rows.entries()) {
      const input = row.historyId !== undefined ? byId.get(row.historyId)
        : rows.length === recorded.length ? recorded[i] : undefined;
      if (!input?.route || input.result.command !== row.command) continue;
      const matches = release && row.historyId !== undefined ? input.result.outcome === "queued"
        : input.result.outcome === row.outcome && input.result.reason === row.reason;
      if (matches) row.route = input.route;
    }
  }
  attach([...(report.timeline?.prepPresses ?? []), ...report.presses], submitted, false);
  attach(report.timeline?.deniedAtRelease ?? [], releases, true);
}
type Frame = {
  snapshot: Snapshot | null;
  selected?: "target" | null;
  marker?: TargetMarker | null;
  steering?: boolean;
  count: number;
  log: string[];
  refusal?: PressResult;
  press?: PressSignal;
  advised?: string | null;
  elapsed?: number;
  ending?: Stage["ending"];
};
type Review = { result: Result; previous?: PreviousAttempt };
export const usePhase = create<{ phase: Phase; mode: Mode; review?: Review }>(() => ({
  phase: "start",
  mode: "manual",
}));
export const useFrame = create<Frame>(() => ({
  snapshot: null,
  count: 0,
  log: [],
}));

type Settings = ReturnType<typeof createSetup>["current"];
function loadout({ config, equipped }: Settings, snapshot?: Snapshot) {
  const current = snapshot?.equipment;
  if (!current) {
    return { gear: config.gear, twoHand: equipped.includes("Two-Hand"), shield: equipped.includes("Shields") };
  }
  const gear = config.gear.filter((piece) => piece.slot !== "offHand");
  if (current.offHandId) {
    const item = config.gear.find((piece) => piece.slot === "offHand" && piece.id === current.offHandId);
    gear.push(item ?? { slot: "offHand", id: current.offHandId, enchant: 0 });
  }
  return { gear, twoHand: current.twoHanded, shield: current.shield };
}

export async function controller(engine: TrainerEngine, profile: Profile, sample: boolean) {
  const setup = createSetup(engine, profile, location.search);
  setup.prime(setup.current.config);
  const container = document.getElementById("scene")!;
  const scene = await stage(container, loadout(setup.current));
  const app = createPractice(engine, profile, sample, scene, location.search, setup);
  container.addEventListener("trainingframeerror", event => {
    const id = "training-frame";
    if ((event as CustomEvent<number>).detail === 1) {
      toast.error("A frame was skipped. Retrying now.", { id });
      return;
    }
    try {
      app.back();
      toast.error("Practice stopped after repeated errors. Start another pull from Setup.", { id });
    } catch (error) {
      console.error("Could not restore Setup", error);
      toast.error("Practice stopped. Reload the trainer to try again.", {
        id, duration: Infinity, action: { label: "Reload", onClick: () => location.reload() },
      });
    }
  });
  function skip(event: Event) {
    if (!app.ending()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!(event instanceof KeyboardEvent && event.repeat)) app.skipEnding();
  }
  window.addEventListener("keydown", skip, true);
  window.addEventListener("click", skip, true);
  app.attach(window);
  scene.run(app.frame);
  return {
    app,
    hooks: {
      ...scene.hooks,
      freeze(on: boolean) {
        scene.hooks.freeze(on);
        app.resetClock();
      },
    },
  };
}

type Scene = Pick<Stage, "standIn" | "noGL" | "frame" | "show" | "zoom" | "home"> &
  Partial<Pick<Stage, "frozen" | "equip" | "step" | "stepPreview" | "ending" | "previewing" |
    "look" | "pick" | "select" | "pressed" | "resetCamera" | "sample">>;

const elapsed = (s: Pick<Snapshot, "elapsed" | "t">) => s.elapsed ?? s.t;

export function createPractice(
  engine: TrainerEngine,
  profile: Profile,
  sample: boolean,
  scene: Scene,
  search: string,
  setup = createSetup(engine, profile, search),
) {
  let launch: Settings | undefined;
  const settings = () => launch ?? setup.current;
  const bindings = new Map(profile.binds.map(({ key, command }) => [key, {
    command,
    battle: slotNumber(command, profile.stancePages, "battle"),
    defensive: slotNumber(command, profile.stancePages, "defensive"),
    berserker: slotNumber(command, profile.stancePages, "berserker"),
  }] as const).reverse());
  const forward = movementBinds(profile).find((bind) => bind.command === "MOVEFORWARD")?.key;
  let catalogue = settings().lookup;
  const commandNames = new Map<string, ReturnType<typeof catalogue>>();
  const equipmentNames = new Map<string, string | undefined>();
  function refreshCatalogue() {
    const next = settings().lookup;
    if (catalogue === next) return;
    catalogue = next;
    commandNames.clear();
    equipmentNames.clear();
  }
  function lookup(name: string) {
    refreshCatalogue();
    if (!commandNames.has(name)) commandNames.set(name, catalogue(name));
    return commandNames.get(name);
  }
  function equipmentName(name: string) {
    refreshCatalogue();
    if (!equipmentNames.has(name)) equipmentNames.set(name, catalogue.equipmentName(name));
    return equipmentNames.get(name);
  }
  const supply = supplies(profile);
  const targeting = createTargeting();
  let cursor: { x: number; y: number } | undefined;
  const pick = () => cursor && scene.pick?.(cursor.x, cursor.y);
  const rehearsal = createRehearsal(engine);
  let savedResults: { frame: Frame; counts: Profile["itemCounts"] } | undefined;
  const barProfile: BarProfile = {
    ...profile, lookup, equipmentName,
    get remainingItems() { return supply.counts; },
    get slots() { return settings().slots; },
    get hud() { return settings().hud; },
    get character() { return { ...profile.character, race: settings().race }; },
  };
  const actions = new Map<ProfileSlot, { commands: Step[]; multiple: boolean }>();
  let page: { stance: Snapshot["stance"]; combat: boolean; equipped: string[]; hand?: Snapshot["equipment"] } | undefined;
  function resolveAction(action: ProfileSlot, state: Snapshot) {
    const hand = state.equipment;
    if (!page || page.stance !== state.stance || page.combat !== state.started ||
        page.hand?.offHandName !== hand?.offHandName || page.hand?.shield !== hand?.shield ||
        page.hand?.twoHanded !== hand?.twoHanded) {
      page = { stance: state.stance, combat: state.started, equipped: liveEquipment(settings().equipped, state), hand };
      actions.clear();
    }
    const prior = actions.get(action);
    if (prior) return prior;
    let pointed = false;
    const { steps } = resolveSlot(barProfile, action, {
      stance: page.stance, combat: page.combat, equipped: page.equipped, offHandName: hand?.offHandName,
      get mouseover() {
        pointed = true;
        return targeting.mouseover(pick(), state);
      },
    });
    const plan = { commands: steps.filter(step => !passiveSpell(step.action)), multiple: steps.length > 1 };
    if (!pointed) actions.set(action, plan);
    return plan;
  }
  let keyLayout = settings().lookup;
  let reviewKeys = actionKeys(barProfile, lookup, settings().equipped);
  const standIns = [
    engine.synthetic ? "stand-in engine" : "",
    sample ? "sample profile" : "",
    scene.standIn ? "stand-in art" : "",
    scene.noGL ? "WebGL unavailable" : "",
  ].filter(Boolean);
  let session: Session | null = null;
  let result: Result | null = null;
  let reviewTask: ReturnType<typeof setTimeout> | undefined;
  let cancelReview: (() => void) | undefined;
  let analyst: Worker | undefined;
  function prepareAnalyst() {
    if (analyst || !setup.fields.length || engine.synthetic || typeof Worker === "undefined") return;
    try {
      analyst = new Worker(new URL("./screens/coaching.worker.ts", import.meta.url), { type: "module" });
      analyst.onerror = discardAnalyst;
    } catch {
      discardAnalyst();
    }
  }
  function discardAnalyst() {
    analyst?.terminate();
    analyst = undefined;
  }
  prepareAnalyst();
  let waiting = false;
  let previous: PreviousAttempt | undefined;
  let returningFromResults = false;
  let finalSnapshot: Snapshot | null = null;
  let current: Snapshot | null = null;
  let changed = false;
  const directDenials: PressResult[] = [];
  let inputLog: string[] = [];
  const recent = recentLog();
  const clientDenials: { index: number; prep: boolean; press: PressResult }[] = [];
  const submitted: RoutedPress[] = [];
  const releases: RoutedPress[] = [];
  let swingKeys: ReturnType<typeof actionKeys> | undefined;
  let sequence = 0;
  let clearPointer = () => {};
  const queued = new Map<string, PressRoute>();
  const repeats = repeatTracker();
  const phase = () => usePhase.getState().phase;
  const manual = () => usePhase.getState().mode === "manual";
  const active = () => !!session && !finalSnapshot;
  const ending = () => !!session && !!finalSnapshot;
  function snapshot() {
    if (finalSnapshot) return finalSnapshot;
    if (changed && session) {
      current = session.snapshot();
      changed = false;
    }
    return current;
  }
  let orbitRelease: LookInput | undefined;
  const controls = movement(profile, (input) => {
    if (session && manual() && !finalSnapshot) move(input);
  }, (input) => {
    if (!input.left && !input.right && scene.frozen === false && !useFrame.getState().steering && pendingTurn()) {
      orbitRelease = input;
      return;
    }
    orbitRelease = undefined;
    return scene.look?.(input);
  });

  function sendMotion(input: MotionInput) {
    if (!session || !manual() || finalSnapshot) return;
    if (session.motion) {
      session.motion(input);
    } else {
      const state = snapshot();
      if (state?.phase !== "prepull" || state.travel && state.travel.kind !== "walk") return;
      if ((state.travel?.kind === "walk") === (input.forward > 0)) return;
      session.press("walk");
    }
    changed = true;
  }

  function appendLog(text: string, state: Snapshot, t?: number, preparation = state.phase === "prepull",
    denial?: { command: string; reason: DenyReason; at: number; repeat: boolean }) {
    if (text.endsWith(" · queued") && inputLog.at(-1)?.endsWith("  " + text)) return useFrame.getState().log;
    const time = preparation ? "Prep " + (t ?? elapsed(state)).toFixed(1) : (t ?? state.t).toFixed(1);
    const line = time + "  " + text;
    inputLog.push(line);
    if (denial?.repeat) return useFrame.getState().log;
    const at = denial?.at ?? elapsed(state);
    return recent.append(line, at, preparation ? 5 : 4, denial);
  }
  function close() {
    clearTimeout(reviewTask);
    reviewTask = undefined;
    cancelReview?.();
    cancelReview = undefined;
    waiting = false;
    session?.dispose();
    session = null;
    changed = false;
    directDenials.length = 0;
    clearPointer();
    cursor = undefined;
    controls.reset();
    orbitRelease = undefined;
    queued.clear();
    repeats.reset();
  }
  function start(mode: Mode, nextSeed?: number) {
    close();
    rehearsal.reset();
    savedResults = undefined;
    returningFromResults = false;
    launch = { ...setup.current, config: structuredClone(setup.current.config) };
    setup.prime(launch.config);
    prepareAnalyst();
    if (keyLayout !== launch.lookup) {
      keyLayout = launch.lookup;
      reviewKeys = actionKeys(barProfile, lookup, launch.equipped);
    }
    const seed = (nextSeed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
    previous = result && phase() === "results" && nextSeed !== undefined &&
      sameAttempt(result, { mode, seed, config: launch.config })
      ? structuredClone({ mode, seed, config: result.config, tally: result.tally })
      : undefined;
    result = null;
    const next = engine.createSession(launch.config, seed, mode);
    open(mode === "manual" ? rehearsal.record(next, launch.config, seed) : next, mode);
  }
  function rehearse(plan: RehearsalPlan) {
    if (phase() !== "results" || !result || !launch || session) return false;
    const next = rehearsal.begin(plan);
    if (!next) return false;
    savedResults = { frame: useFrame.getState(), counts: supply.counts };
    open(next, "manual");
    return true;
  }
  function open(next: Session, mode: Mode) {
    session = next;
    finalSnapshot = null;
    supply.reset();
    targeting.reset();
    for (const command of rehearsal.previouslyCast) supply.cast(lookup(command)?.name);
    inputLog = [];
    recent.reset();
    clientDenials.length = 0;
    page = undefined;
    swingKeys = rehearsal.active ? undefined : reviewKeys;
    submitted.length = 0;
    releases.length = 0;
    sequence = 0;
    const initial = session.snapshot();
    const live = initial.phase === "prepull";
    if (!live && !initial.started) session.start();
    const state = live ? initial : session.snapshot();
    current = state;
    scene.equip?.(loadout(settings(), state));
    scene.home(false, state);
    const hint = forward ? "Prepare · Hold " + forward + " to approach" : "Prepare · Move into range to pull";
    useFrame.setState({
      snapshot: state, selected: targeting.selected, marker: targeting.marker, steering: false,
      count: rehearsal.count, elapsed: elapsed(state),
      log: rehearsal.active ? [rehearsal.hint] : live && mode === "manual" ? [hint] : [],
      refusal: undefined, press: undefined, advised: undefined, ending: undefined,
    });
    usePhase.setState({ phase: mode === "autopilot" ? "countdown" : "fight", mode, review: undefined });
    if (live) advance(0);
    scene.step?.(0, snapshot());
    resetClock(controls.state());
  }
  function completeRehearsal() {
    if (!savedResults) return;
    close();
    const { frame, counts } = savedResults;
    savedResults = undefined;
    supply.restore(counts);
    targeting.reset(frame.selected, frame.marker);
    scene.select?.(targeting.selected);
    finalSnapshot = frame.snapshot;
    useFrame.setState(frame, true);
    usePhase.setState({ phase: "results", review: result ? { result, previous } : undefined });
  }
  function prepareReview(): void {
    if (!session || result || cancelReview) return;
    clearTimeout(reviewTask);
    reviewTask = undefined;
    const owner = session;
    const report = session.finish();
    attachRoutes(report, submitted, releases);
    for (const { index, prep, press } of clientDenials) {
      if (prep) {
        if (report.timeline) (report.timeline.prepPresses ??= []).splice(index, 0, press);
        continue;
      }
      report.presses.splice(index - (report.timeline?.prepPresses?.length ?? 0), 0, press);
      const { reason } = press;
      if (reason) report.deniedByReason[reason] = (report.deniedByReason[reason] ?? 0) + 1;
    }
    function ready(expectation: Expectation, findings: Finding[]) {
      if (owner !== session) return;
      cancelReview?.();
      cancelReview = undefined;
      findings.push(...recordUnboundUses(barProfile, expectation.perFight.uses, reviewKeys));
      result = { ...report, expectation, findings, inputLog, standIns };
      if (previous && !sameAttempt(result, previous)) previous = undefined;
      if (waiting) return finish();
      usePhase.setState({ review: { result, previous } });
    }
    function analyze(expectation: Expectation) {
      if (owner !== session) return;
      const fallback = () => ready(expectation, engine.analyze(report, expectation));
      const worker = analyst;
      if (!worker) return fallback();
      const timer = setTimeout(fallback, 5000);
      cancelReview = () => {
        clearTimeout(timer);
        discardAnalyst();
      };
      worker.onmessage = ({ data }) => {
        if (!data.findings) return fallback();
        clearTimeout(timer);
        cancelReview = undefined;
        worker.onmessage = null;
        worker.onerror = discardAnalyst;
        ready(expectation, data.findings);
      };
      worker.onerror = fallback;
      try {
        const url = new URL("./engine/forever_trainer_engine.js", document.baseURI).href;
        const timeline = report.timeline && { ...report.timeline, history: undefined };
        worker.postMessage({ url, report: { ...report, timeline }, expectation, offset: 0, samples: 0 });
      } catch {
        fallback();
      }
    }
    if (scene.frozen !== false || !setup.fields.length || engine.synthetic || typeof Worker === "undefined") {
      const expectation = setup.expectation(report.config);
      return ready(expectation, engine.analyze(report, expectation));
    }
    const key = referenceKey(report.config);
    const cached = setup.estimates.get(key);
    if (cached) return analyze(cached);
    cancelReview = setup.preview(report.config, key, reply =>
      analyze("result" in reply ? reply.result : setup.expectation(report.config)));
  }
  function finish() {
    if (!session) return;
    if (!result) {
      waiting = true;
      return prepareReview();
    }
    close();
    const review = usePhase.getState().review ?? { result, previous };
    usePhase.setState({ phase: "results", review });
    if (finalSnapshot) useFrame.setState({ snapshot: finalSnapshot, ending: undefined });
  }
  function refused(command: string, reason: DenyReason, state: Snapshot, source?: PressSource,
    t = state.t, at = elapsed(state), detail?: string, clientOnly = false) {
    const info = lookup(command);
    if (!detail && reason === "swing_queued")
      swingKeys ??= actionKeys(barProfile, lookup, liveEquipment(settings().equipped, state));
    const keys = reason === "swing_queued" ? swingKeys : undefined;
    const message = detail ?? explain(reason, state, info, keys, settings().config.session.stopCastingClearsQueue);
    const refusal: PressResult = { command, reason, detail: message, outcome: "denied", t };
    if (clientOnly) refusal.clientOnly = true;
    const repeat = repeats.observe(refusal, at);
    const preparation = state.phase === "prepull";
    const log = appendLog((info?.name ?? command) + " · " + (reason === "not_modeled" ? "not modeled" : message),
      state, preparation ? at : t, preparation, { command, reason, at, repeat });
    useFrame.setState({ refusal, press: { ...source, elapsed: at, result: refusal, repeat }, log });
    scene.show({ kind: "denied", command, reason, detail: message, t, elapsed: at, repeat });
    return refusal;
  }
  function clientDenied(command: string, reason: DenyReason, state: Snapshot, source: PressRoute, detail?: string) {
    const prep = state.phase === "prepull";
    const at = elapsed(state);
    const denied = refused(command, reason, state, source, prep ? at : state.t, at, detail, true);
    clientDenials.push({ index: submitted.length + clientDenials.length, prep, press: { ...denied, route: source } });
  }
  function accepted(press: PressResult, route: PressRoute, after?: Snapshot) {
    if (!session) return;
    submitted.push({ result: press, route });
    if (scene.frozen !== false) return advance(0, undefined, press, route);
    const before = current!;
    if (press.reason) {
      if (!engine.synthetic) {
        directDenials.push(press);
        refused(press.command, press.reason, before, route);
      }
      return;
    }
    current = after ?? session.snapshot();
    changed = false;
    if (current.equipment?.offHandId !== before.equipment?.offHandId) {
      swingKeys = undefined;
      scene.equip?.(loadout(settings(), current));
    }
  }
  function advance(seconds: number, release?: MotionInput, pressed?: PressResult, source?: PressRoute) {
    if (!session || finalSnapshot) return;
    const before = current!;
    let preparing = before.phase === "prepull";
    const scripted = phase() === "countdown" || settings().config.session.autoPrepull;
    const events = session.advance(seconds, !!release);
    if (release && session.motion) {
      const sample = session.motionFrame?.() ?? session.snapshot();
      if (!sample.finished) {
        scene.sample?.(sample);
        session.motion(release);
      }
    }
    const state = session.snapshot();
    current = state;
    changed = false;
    const swapped = state.equipment?.offHandId !== before.equipment?.offHandId;
    if (swapped) swingKeys = undefined;
    for (const event of events) {
      if (event.kind === "phase" && event.phase === "start") preparing = false;
      if (event.kind === "cast") supply.cast(lookup(event.command)?.name);
      const at = event.elapsed ?? (preparing ? event.t : event.t + elapsed(state) - state.t);
      if (event.kind === "denied") {
        if (directDenials[0]?.command === event.command) {
          directDenials.shift();
          continue;
        }
        const direct = pressed?.outcome === "denied" && event.command === pressed.command;
        const origin = direct ? source : queued.get(event.command);
        const denied = refused(event.command, event.reason, state, origin, event.t, at, event.detail);
        if (!direct) {
          releases.push({ result: denied, route: origin });
          queued.delete(event.command);
        }
        continue;
      }
      if (event.kind === "cast" && (event.queued || scripted && event.command !== pressed?.command && (preparing || event.t === 0))) {
        const log = appendLog((lookup(event.command)?.name ?? event.command) + " · cast", state, event.t, preparing);
        if (event.queued) {
          const result: PressResult = { command: event.command, outcome: "cast", t: event.t };
          repeats.release(result, at);
          useFrame.setState({ log, press: { ...queued.get(event.command), elapsed: at, result } });
          queued.delete(event.command);
        } else useFrame.setState({ log });
      }
      scene.show(event);
    }
    if (rehearsal.done) return completeRehearsal();
    if (phase() === "countdown" && state.started) usePhase.setState({ phase: "fight" });
    if (swapped) scene.equip?.(loadout(settings(), state));
    if (state.finished || state.t >= state.duration) {
      finalSnapshot = state;
      clearPointer();
      controls.reset();
    }
    if (scene.frozen !== false) showSnapshot(state);
  }
  function applyMotion() {
    flush();
    return snapshot();
  }
  function showSnapshot(state: Snapshot) {
    if (!session) return;
    const last = useFrame.getState();
    const advised = manual() && state.started && !finalSnapshot ? session.advise() : null;
    useFrame.setState({
      snapshot: finalSnapshot ? { ...state, finished: false } : state,
      selected: targeting.selected, count: rehearsal.count, elapsed: elapsed(state),
      steering: finalSnapshot ? false : last.steering,
      advised,
    });
  }
  function skipEnding() {
    if (ending() && scene.ending) finish();
  }
  function publishTarget() {
    const { selected, marker } = targeting;
    const prev = useFrame.getState();
    if (prev.selected !== selected) scene.select?.(selected);
    if (prev.selected !== selected || prev.marker !== marker) useFrame.setState({ selected, marker });
  }
  function select(result: TargetResult, state: Snapshot, command: string, key?: string, route?: PressRoute) {
    if (!session || !result.handled) return;
    publishTarget();
    if (result.denied) {
      clientDenied(command, "unavailable", state, route ?? {
        key, sequence: ++sequence, step: 1, stance: state.stance, source: "target",
      }, result.message);
    } else {
      if (result.attack === false) {
        repeats.reset();
        const press = session.press("stop_attack");
        if (!press.reason) scene.pressed?.(press);
        accepted(press, { key, sequence: ++sequence, step: 1, stance: state.stance, source: "target" });
      }
      if (result.message) useFrame.setState({ refusal: undefined, log: appendLog(result.message, state) });
    }
  }
  function pressSlot(slot: number, key?: string) {
    if (!session || !active() || !manual() || rehearsal.count) return;
    flush();
    const before = current?.started && !current.castRemaining && scene.frozen === false ? current : snapshot()!;
    const action = barProfile.slots[slot];
    const path = {
      slot, key, stance: before.stance, macro: action?.type === "macro" ? action.name : undefined,
      source: key ? "key" : "slot",
    } as const;
    if (!action) {
      clientDenied("Empty slot " + slot, "not_modeled", before, { ...path, sequence: ++sequence, step: 1 });
      return;
    }
    const { commands, multiple } = resolveAction(action, before);
    if (!commands.length) return;
    const activation = ++sequence;
    const previousRefusal = useFrame.getState().refusal;
    for (const [index, { action: name, skip, target, mark }] of commands.entries()) {
      if (!active()) break;
      const source: PressRoute = { ...path, sequence: activation, step: index + 1 };
      if (mark) {
        const state = snapshot()!;
        select(targeting.mark(mark, target === "mouseover", state), state, name, key, source);
        continue;
      }
      if (skip) {
        const command = name.split(/\s/)[0];
        const detail = "Skipped " + command;
        if (current?.phase === "prepull") {
          clientDenied(command, "not_modeled", current, source, detail);
          continue;
        }
        scene.show({ kind: "denied", t: before.t, command, reason: "not_modeled", detail, elapsed: elapsed(before) });
        useFrame.setState({ refusal: undefined, log: appendLog(detail, before) });
        continue;
      }
      const command = lookup(name);
      const state = current!;
      if (name === "startattack" || command?.id === "start_attack") {
        const result = targeting.command("start_attack", state);
        publishTarget();
        if (result.denied) {
          clientDenied("start_attack", "unavailable", state, source, result.message);
          continue;
        }
      }
      const unavailable = unavailableUse(command?.name ?? name, settings().config, barProfile);
      if (unavailable) {
        clientDenied(command?.id ?? name, "unavailable", state, source, unavailable);
        continue;
      }
      if (!command) {
        if (name === "startattack") continue;
        const item = equipmentName(name);
        clientDenied(item ?? name, item ? "no_on_use" : "not_modeled", state, source);
        continue;
      }
      if (!targeting.selected && !target && needsTarget(command)) {
        clientDenied(command.id, "unavailable", state, source, "Select an enemy first");
        continue;
      }
      if (command.id === "start_attack" && state.autoAttacking && multiple &&
        (state.started || state.travel || (state.distance ?? Infinity) > 5)) continue;
      if (shouldHoldWheel(key, command, state, settings().config.session)) {
        const held = useFrame.getState().press;
        if (held?.result.command === command.id && held.result.outcome === "queued")
          useFrame.setState({ refusal: undefined, press: { ...held, ...source, elapsed: elapsed(state), repeat: true } });
        continue;
      }
      let press: PressResult;
      if (target === "cursor") {
        const { ground, message } = targeting.aim(pick(), state);
        if (!ground || !session.pressAt) {
          clientDenied(command.id, "unavailable", state, source, message ?? "Ground targeting unavailable");
          continue;
        }
        press = session.pressAt(command.id, { x: ground.x, z: ground.z });
      } else {
        press = session.press(command.id);
      }
      if (press.reason) {
        if (engine.synthetic) refused(command.id, press.reason, state, source);
        accepted(press, source);
        continue;
      }
      const after = session.snapshot();
      if (press.clearedSwing) queued.delete(press.clearedSwing);
      if (press.outcome === "queued" && !(command.id === "heroic_strike" && state.heroicStrikeQueued))
        queued.set(command.id, source);
      repeats.observe(press, elapsed(after));
      if (state.autoAttacking === false && after.autoAttacking && command.id !== "start_attack")
        appendLog("Auto attack · on", state);
      const { refusal } = useFrame.getState();
      useFrame.setState({
        ...(press.outcome === "queued" ? { snapshot: state, elapsed: elapsed(state) } : {}),
        refusal: refusal === previousRefusal ? undefined : refusal,
        press: { ...source, elapsed: elapsed(after), result: press },
        log: appendLog(pressMessage(command, press, after, state), after),
      });
      scene.pressed?.(press);
      accepted(press, source, after);
    }
  }
  function pressKey(name: string) {
    if (ending()) return skipEnding();
    if (!session) return;
    const key = name.toUpperCase();
    if (manual() && controls.press(key)) return;
    const bind = bindings.get(key);
    if (key === "Z" && !bind) return scene.resetCamera?.();
    if (key !== "ESCAPE" && (!bind || bind.command === "NONE")) return;
    const slot = current && bind?.[current.stance];
    if (slot != null) return pressSlot(slot, key);
    const state = applyMotion();
    if (!state || !active()) return;
    if (key === "ESCAPE" && !bind && manual() && !controls.busy() && !state.moving && !state.travel && !rehearsal.count)
      return select(targeting.command("CLEARTARGET", state), state, "CLEARTARGET", key);
    if (!bind || bind.command === "NONE") return;
    if (bind.command.startsWith("CAMERAZOOM")) {
      scene.zoom(bind.command === "CAMERAZOOMOUT");
      return;
    }
    if (!manual() || rehearsal.count) return;
    const result = targeting.command(bind.command, state);
    if (result.handled) return select(result, state, bind.command, key);
    clientDenied(bind.command, "not_modeled", state, {
      key, sequence: ++sequence, step: 1, stance: state.stance, source: "key",
    });
  }
  function releaseKey(name: string) {
    controls.release(name.toUpperCase());
  }
  const { before, frame, step, resetClock, move, flush, pendingTurn } = frameCadence({
    frozen: () => !!scene.frozen,
    motion: sendMotion,
    advance,
    draw,
  });
  const physical: PhysicalInput = {
    before,
    bound: (key) => bindings.has(key),
    movement: (key) => manual() && !!controls.binding(key),
    release: releaseKey,
    cursor(x, y) {
      if (Number.isFinite(x) && Number.isFinite(y)) cursor = { x, y };
    },
    click(button) {
      const state = snapshot();
      if (!state || !active() || !manual() || rehearsal.count) return;
      select(targeting.click(button, pick(), state), state, "TARGETNEARESTENEMY");
    },
    mouse(input) {
      const steering = !!useFrame.getState().steering;
      if (steering && !input.right) {
        applyMotion();
        if (current) scene.sample?.(current);
      }
      controls.mouse(input);
      if (input.right !== steering) useFrame.setState({ steering: input.right });
    },
    cancel() {
      cursor = undefined;
      controls.reset();
      if (useFrame.getState().steering) useFrame.setState({ steering: false });
    },
  };
  function draw(dt: number, exact: boolean) {
    const render = exact && scene.step ? scene.step : scene.frame;
    if (!session) {
      if (exact && scene.stepPreview && (phase() === "start" || scene.previewing)) scene.stepPreview(dt);
      else if (phase() === "start") scene.frame(dt, null);
      return;
    }
    if (scene.frozen === false && !useFrame.getState().ending) showSnapshot(current!);
    render(dt, snapshot());
    if (orbitRelease) {
      scene.look?.(orbitRelease);
      orbitRelease = undefined;
    }
    if (!finalSnapshot) return;
    const beat = scene.ending;
    if (!beat || beat.remaining <= 1e-9) return finish();
    if (scene.frozen === false && !result && !cancelReview && reviewTask === undefined)
      reviewTask = setTimeout(prepareReview, 0);
    useFrame.setState({ ending: beat, elapsed: beat.endingStart + beat.endingDuration - beat.remaining });
  }
  return {
    frame,
    ending, skipEnding,
    active, resetClock: () => {
      flush();
      resetClock(controls.state());
    },
    attach(target: Window) {
      clearPointer = capture(active, pressKey, target, physical);
    },
    profile: barProfile,
    setup,
    get returningFromResults() { return returningFromResults; },
    get config() { return settings().config; },
    get warnings() { return settings().warnings; },
    lookup,
    get equipped() { return liveEquipment(settings().equipped, snapshot()); },
    standIns,
    start,
    rehearsal,
    rehearse,
    pressKey,
    releaseKey,
    releaseForward() { releaseKey("W"); },
    pressSlot,
    back() {
      returningFromResults = phase() === "results" && !!result;
      close();
      rehearsal.reset();
      savedResults = undefined;
      previous = undefined;
      result = null;
      targeting.reset();
      supply.reset();
      launch = undefined;
      finalSnapshot = null;
      current = null;
      scene.home(true);
      useFrame.setState({
        snapshot: null, selected: undefined, marker: undefined, steering: false,
        ending: undefined, elapsed: undefined, press: undefined, advised: undefined,
      });
      usePhase.setState({ phase: "start", review: undefined });
    },
    step,
    fastForward: step,
    state() {
      const s = snapshot();
      const current = usePhase.getState();
      return {
        ...s, mode: current.mode, ending: scene.ending, controls: controls.state(),
        selected: targeting.selected, marker: targeting.marker,
        rehearsal: rehearsal.state,
        phase: ending() ? "ending" : current.phase === "fight" && s?.phase === "prepull" ? "prepull" : current.phase,
        snapshot: s, standIns, autoPrepull: settings().config.session.autoPrepull,
      };
    },
    report: () => phase() === "results" ? result : null,
    previousAttempt: () => phase() === "results" ? previous : undefined,
  };
}

export type App = ReturnType<typeof createPractice>;
