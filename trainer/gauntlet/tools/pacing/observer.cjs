"use strict";

function install(expected) {
  if (!window.__trainer?.ready || window.__nativePacing) throw Error("initial state");
  const api = window.__trainer;
  const now = () => performance.now();
  const start = now();
  const fields = [
    "rafMs", "arrivalMs", "attempt", "phase", "fightS", "elapsedS", "sceneS", "damage",
    "distanceYd", "facingRad", "turn", "strafe", "forward", "bits", "observerMs",
  ];
  const bits = { melee: 1, facing: 2, moving: 4, jumping: 8, execute: 16, charging: 32, queued: 64, attack: 128 };
  const rows = [], inputs = [], visibility = [], sizes = [], transitions = [], problems = new Set();
  const audio = [], cues = [], monitors = [];
  const entries = {};
  const hooks = [];
  const output = {
    start, fields, bits, rows, inputs, visibility, sizes, transitions, entries, audio, cues, reports: [], jumps: [], views: [],
    inputFields: ["expectedIndex", "eventMs", "observedMs", "trusted", "prevented"],
    audioFields: ["observedMs", "attempt", "sceneS", "contextS", "events", "playing",
      "running", "stalls", "dropped", "signalBlocks", "lastSignalS", "peak", "maxPeak"],
    cueFields: ["observedMs", "attempt", "index", "channel", "cue", "startS", "contactS",
      "contextS", "durationS", "eventS", "amount"],
    unmatched: { blankCode: 0, key: 0, wheel: 0, click: 0 },
  };
  function on(element, event, listen, capture = false) {
    element.addEventListener(event, listen, capture);
    hooks.push(() => element.removeEventListener(event, listen, capture));
  }
  function observe(kind, sanitize) {
    if (!PerformanceObserver.supportedEntryTypes.includes(kind)) return;
    const store = entries[kind] = [];
    const collect = list => {
      for (const item of list) store.push(sanitize(item));
    };
    const observer = new PerformanceObserver(list => collect(list.getEntries()));
    observer.observe({ type: kind, buffered: true, ...(kind === "event" && { durationThreshold: 16 }) });
    monitors.push(() => { collect(observer.takeRecords()); observer.disconnect(); });
  }
  const timing = e => [e.startTime, e.duration];
  observe("paint", e => [e.name === "first-contentful-paint" ? "content" : "paint", e.startTime]);
  observe("longtask", timing);
  observe("long-animation-frame", e => [
    e.startTime, e.duration, e.blockingDuration, e.renderStart, e.styleAndLayoutStart,
    e.paintTime ?? null, e.presentationTime ?? null,
    Array.from(e.scripts ?? [], script => [
      script.startTime, script.executionStart, script.duration, script.forcedStyleAndLayoutDuration, script.pauseDuration,
      ["event-listener", "user-callback", "resolve-promise", "reject-promise", "classic-script", "module-script"].indexOf(script.invokerType),
    ]),
  ]);
  const eventTimes = e => [
    e.startTime, e.duration, e.processingStart, e.processingEnd,
    ["keydown", "keyup", "click", "mousedown", "mouseup", "pointerdown", "pointerup"].indexOf(e.name),
  ];
  observe("event", eventTimes);
  observe("first-input", eventTimes);
  let ready = false, observing = true, attempt = 0, expectedIndex = 0, frame, resize;
  let prevPhase, lastAudio = -Infinity, lastMeter = -Infinity, lastCue = 0, lastDamage = 0;
  let lastInput = -Infinity;
  let cameraSample = 0;
  const cameraTimes = [.33, .56, .705];
  function screenState(reason) {
    const focus = document.hasFocus();
    const visible = document.visibilityState === "visible";
    const lock = !!document.pointerLockElement;
    visibility.push([now(), reason, visible, focus, lock]);
    if (!visible || !focus || lock) problems.add("renderer foreground lost");
  }
  screenState("attached");
  for (const event of ["blur", "focus", "pagehide"]) on(window, event, () => screenState(event));
  for (const event of ["visibilitychange", "pointerlockchange"]) on(document, event, () => screenState(event));
  for (const event of ["error", "unhandledrejection"]) on(window, event, () => problems.add(event));
  const input = e => {
    const index = expectedIndex;
    const type = e.type;
    const code = type === "click" ? "Click" : type === "wheel" ? "Wheel" : e.code;
    let candidate = -1;
    for (let i = index; i < Math.min(index + 6, expected.length); i++) {
      const entry = expected[i];
      if (entry[0] === type && entry[1] === code && entry[2] === e.metaKey) {
        candidate = i;
        break;
      }
    }
    if (candidate < 0 || e.repeat || e.altKey || e.ctrlKey || e.shiftKey || type === "wheel" && e.deltaY >= 0) {
      const group = type === "wheel" || type === "click" ? type : code ? "key" : "blankCode";
      output.unmatched[group]++;
      problems.add("unexpected input");
      return;
    }
    if (candidate !== index) problems.add("missing input");
    if (!e.isTrusted) problems.add("untrusted input");
    expectedIndex = candidate + 1;
    lastInput = now();
    if (type === "click") {
      attempt++;
      cameraSample = 0;
      lastCue = lastDamage = 0;
      lastMeter = -Infinity;
    }
    if (code === "Space" && type === "keydown") {
      const s = api.state();
      const tag = el => ["BODY", "BUTTON", "MAIN", "DIV", "CANVAS", "INPUT"].find(t => t === el?.tagName) ?? null;
      output.jumps.push({
        atMs: lastInput, attempt, target: tag(e.target), active: tag(document.activeElement),
        sound: e.target?.getAttribute?.("aria-label") === "Sound settings",
        grounded: s.actors?.find(a => a.id === "player")?.grounded, airborne: s.airborne,
      });
    }
    inputs.push([candidate, e.timeStamp, lastInput, e.isTrusted, e.defaultPrevented]);
  };
  for (const event of ["keydown", "keyup", "wheel", "click"]) on(window, event, input, true);
  function size() {
    const canvas = document.querySelector("#scene canvas");
    if (!canvas) {
      problems.add("no scene canvas");
      return;
    }
    const dims = [innerWidth, innerHeight, devicePixelRatio, canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height];
    sizes.push([now(), ...dims]);
    if (dims.join() !== "1728,1117,2,1728,1117,3456,2234") problems.add("non-native size");
  }
  function sound(t, s) {
    if (!api.audio || !attempt) return null;
    const sample = t - lastAudio >= 45 || s.t < 14 || s.damage !== lastDamage || t - lastInput < 70;
    if (!sample) return null;
    const a = api.audio();
    lastAudio = t;
    if (a.log.length < lastCue) problems.add("audio reset");
    if (!output.graph && a.running) {
      output.graph = { sampleRate: a.sampleRate, baseLatencyS: a.baseLatency, outputLatencyS: a.outputLatency };
    }
    for (; lastCue < a.log.length; lastCue++) {
      const note = a.log[lastCue], event = note.event;
      const channel = /^(damage|cast|denied|control|phase|state|effect)$/.test(event.kind) ? event.kind : "other";
      const cue = /^[a-z0-9_]{1,36}$/.test(note.kind) ? note.kind : null;
      cues.push([t, attempt, lastCue, channel, cue, note.startTime, note.contactTime,
        note.contextTime, note.duration, event.t, event.amount ?? null]);
    }
    if (t - lastMeter >= 39 || s.damage !== lastDamage) {
      const m = a.meter;
      audio.push([t, attempt, a.sceneTime, a.contextTime ?? null, a.log.length, a.voices, a.running,
        a.stalls, a.dropped, m?.audible ?? 0, m?.lastSignalTime ?? null, m?.peak ?? null, m?.maxPeak ?? null]);
      lastMeter = t;
    }
    return a.sceneTime;
  }
  function inspect(s) {
    if (s.standIns?.length) problems.add("stand-in");
    if (s.mode !== "manual" || s.autoPrepull !== false) problems.add("non-manual");
    if (s.phase === "prepull" && s.duration !== 180) problems.add("duration");
    if (s.phase === "results" && !output.reports.some(r => r.attempt === attempt)) {
      const r = api.report();
      if (!r) return;
      const casts = r.presses.filter(p => p.outcome === "cast");
      output.reports.push({
        attempt, observedMs: now(), manual: r.mode === "manual", seed: r.seed, seconds: r.tally.seconds,
        previousSeed: api.previousAttempt?.()?.seed ?? null,
        damage: r.tally.damage, dps: r.tally.dps, expectation: r.expectation?.dps?.mean,
        iterations: r.expectation?.iterations, findings: r.findings?.length, standIns: r.standIns?.length,
        presses: r.presses.length, casts: casts.length, execute: casts.filter(p => p.command === "execute").length,
        movements: r.timeline?.movement?.length, decisions: r.decisions?.length,
      });
    }
  }
  function observeFrame(timestamp) {
    if (!observing) return;
    const arrival = now();
    const s = ready ? api.state() : null;
    const phase = s?.phase ?? "loading";
    if (phase !== prevPhase) {
      transitions.push([arrival, attempt, phase, s?.t ?? null, s?.elapsed ?? null, s?.distance ?? null]);
      if (s) inspect(s);
      prevPhase = phase;
    }
    const player = s?.actors?.find(a => a.id === "player");
    if (phase === "fight" && s.t >= cameraTimes[cameraSample]) {
      const t = now();
      const scene = api.scene();
      output.views.push({
        attempt, atMs: arrival, s: s.t, requestedS: cameraTimes[cameraSample++],
        headingRad: scene.camera.heading, facingRad: player?.facing, phaseS: scene.time, costMs: now() - t,
      });
      if (scene.frozen) problems.add("clock frozen");
    }
    const jump = output.jumps.at(-1);
    if (jump && !jump.next) jump.next = { atMs: arrival, grounded: player?.grounded, airborne: s?.airborne };
    const c = s?.controls;
    const flags = s ? Number(!!s.inMelee) + 2 * !!s.facingTarget + 4 * !!s.moving + 8 * !!s.airborne +
      16 * !!s.inExecute + 32 * (s.travel?.kind === "charge") + 64 * !!s.heroicStrikeQueued +
      128 * !!s.autoAttacking : 0;
    const sceneTime = s ? sound(arrival, s) : null;
    lastDamage = s?.damage ?? 0;
    if (document.hidden) problems.add("hidden");
    rows.push([timestamp, arrival, attempt, phase, s?.t ?? null, s?.elapsed ?? null, sceneTime,
      s?.damage ?? null, s?.distance ?? null, player?.facing ?? null, c?.turn ?? 0, c?.strafe ?? 0,
      c?.forward ?? 0, flags, now() - arrival]);
    frame = requestAnimationFrame(observeFrame);
  }
  frame = requestAnimationFrame(observeFrame);
  function snapshot() {
    const s = ready ? api.state() : null;
    return {
      now: now(), ready, phase: s?.phase, seconds: s?.t, distance: s?.distance, damage: s?.damage,
      stance: s?.stance, attempts: attempt, inputs: inputs.length,
      problems: Array.from(problems), unmatched: { ...output.unmatched },
    };
  }
  function button(label) {
    if (!["Start practice", "Practice same seed"].includes(label)) return null;
    const el = Array.from(document.querySelectorAll("button")).find(
      b => b.textContent.trim() === label && !b.disabled && b.getClientRects().length,
    );
    if (!el) return null;
    const bounds = el.getBoundingClientRect();
    const x = Math.round(bounds.left + bounds.width / 2), y = Math.round(bounds.top + bounds.height / 2);
    if (!el.contains(document.elementFromPoint(x, y))) return null;
    return { x, y };
  }
  function graphics() {
    const gl = document.querySelector("#scene canvas")?.getContext("webgl2");
    if (!gl || gl.isContextLost()) {
      problems.add("no active WebGL2");
      return null;
    }
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
    const backend = ["SwiftShader", "Metal", "Vulkan", "Direct3D", "OpenGL"].find(v => renderer.includes(v)) ?? null;
    if (backend === "SwiftShader") problems.add("software WebGL");
    const stats = api.stats?.();
    const attrs = gl.getContextAttributes();
    const samples = gl.getParameter(gl.SAMPLES);
    if (!attrs?.antialias || samples < 2) problems.add("MSAA missing");
    if (gl.drawingBufferWidth !== 3456 || gl.drawingBufferHeight !== 2234) problems.add("resized buffer");
    return {
      webgl: 2, backend, angle: ext ? renderer.includes("ANGLE") : null, samples,
      antialias: attrs?.antialias, physical: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      timerExtension: gl.getSupportedExtensions()?.includes("EXT_disjoint_timer_query_webgl2") ?? null,
      gpuTimeMs: null, presentedFrames: null, drawCalls: stats?.drawCalls, triangles: stats?.triangles,
      textures: stats?.textures, estimatedTextureBytes: stats?.estimatedTextureBytes,
      productTailMs: stats?.frameTimesMs,
    };
  }
  function stop() {
    observing = false;
    cancelAnimationFrame(frame);
    hooks.forEach(fn => fn());
    monitors.forEach(fn => fn());
    resize?.disconnect();
    screenState("stopped");
    output.stop = now();
    if (ready) {
      size();
      inspect(api.state());
      output.graphics = graphics();
      if (api.scene().frozen !== false) problems.add("clock frozen");
    }
    if (expectedIndex !== expected.length || inputs.length !== expected.length) problems.add("unfinished inputs");
    output.problems = Array.from(problems);
    return output;
  }
  Object.defineProperty(window, "__nativePacing", { value: { button, snapshot, stop } });
  api.ready.then(() => {
    ready = true;
    output.ready = now();
    const canvas = document.querySelector("#scene canvas");
    if (!canvas) return problems.add("no scene canvas");
    size();
    resize = new ResizeObserver(size);
    resize.observe(canvas);
    on(canvas, "webglcontextlost", () => problems.add("WebGL context lost"));
    const timing = performance.getEntriesByType("navigation")[0];
    if (timing) output.page = {
      requestStart: timing.requestStart, responseStart: timing.responseStart, responseEnd: timing.responseEnd,
      interactive: timing.domInteractive, domContentLoaded: timing.domContentLoadedEventEnd, loaded: timing.loadEventEnd,
    };
    if (api.scene().frozen !== false) problems.add("clock frozen");
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(observeFrame);
  }).catch(() => problems.add("initialization"));
  return snapshot();
}

module.exports = { install };
