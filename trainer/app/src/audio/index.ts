import type { AnimationModule, SceneAssets, SceneFrame } from "../../../contracts/scene";
import { catalog, isBed, type Bank, type Stereo } from "./catalog";
import { mountControls, type Preview } from "./controls";
import { bed, example, sequence } from "./examples";
import { graph, toBuffers, type Buffers, type Mixer } from "./graph";
import { outputMeter } from "./meter";
import { offline, type RenderInput } from "./offline";
import { soundtrack, variations, type Note, type Started } from "./score";
import { readSettings, saveSettings, type Settings } from "./settings";

function prepare() {
  return new Promise<Buffers>((resolve, reject) => {
    const worker = new Worker(new URL("./synthesis.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<Bank<Stereo>>) => {
      worker.terminate();
      try {
        resolve(toBuffers(event.data));
      } catch (reason) {
        reject(reason);
      }
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(event.error);
    };
  }).catch(async () => {
    const { synthesizeBank } = await import("./synthesize");
    return toBuffers(synthesizeBank());
  });
}

function playback() {
  let settings = readSettings();
  let saved = true;
  let ctx: AudioContext | undefined;
  let activated = false;
  let output: ReturnType<typeof outputMeter> | undefined;
  let buffers: Buffers | undefined;
  let mixer: Mixer | undefined;
  let preview: Mixer | undefined;
  let playing: Preview | undefined;
  let requested: Preview | undefined;
  let previewTimer = 0, resumeTimer = 0;
  let stalled = false, stalls = 0, clockSample = -1, clockChanged = 0;
  let silentSince = -1;
  let error = "";
  let display = () => {};
  let now = 0, dropped = 0, fighting = false, visible = true;
  let log: Started[] = [];
  const take = variations(0x45d8a3c1);
  const volume = () => settings.muted ? 0 : settings.volume;
  const running = () => activated && ctx?.state === "running" && !stalled;
  const waiting: Note[] = [];

  function play(note: Note) {
    if (mixer && running()) log.push(mixer.start(note));
    else if (activated && ctx && !error) waiting.push(note);
    else dropped++;
  }

  function connect() {
    if (ctx && buffers && !mixer) mixer = graph(ctx, buffers, volume(), output?.input);
    if (running() && mixer) {
      if (!mixer.voices)
        for (const note of sequence(bed, "state")) play({ ...note, startTime: now, contactTime: now });
      for (const note of waiting) {
        if (now - note.startTime <= 0.017) play({ ...note, startTime: now });
        else dropped++;
      }
      waiting.length = 0;
      if (requested) audition(requested);
    }
    display();
  }

  function load() {
    return prepare().then((bank) => {
      buffers = bank;
      if (!ctx && !activated) {
        try {
          void openDevice().suspend().catch(() => {});
        } catch {
          reconnect();
        }
      }
      connect();
      return bank;
    }).catch(() => {
      error = "Could not prepare sound.";
      display();
    });
  }
  let ready = load();

  function interrupt(message: string) {
    requested = undefined;
    dropped += waiting.length;
    waiting.length = 0;
    clearTimeout(previewTimer);
    preview?.discard();
    preview = playing = undefined;
    mixer?.discard(true);
    mixer?.adjust(volume());
    error = message;
    display();
  }

  function blocked() {
    if (ctx?.state === "running") return;
    stalled = false;
    clockSample = -1;
    interrupt("Audio is blocked. Allow sound in this browser.");
  }

  function checkClock() {
    if (!activated) return;
    output?.sample();
    if (!ctx || ctx.state !== "running" || !buffers || (!volume() && !stalled)) {
      clockSample = -1;
      silentSince = -1;
      return;
    }
    const sample = ctx.currentTime;
    const wall = performance.now();
    if (sample === clockSample) {
      if (!stalled && wall - clockChanged >= 150) {
        stalled = true;
        stalls++;
        interrupt("Audio paused. Check your sound output or retry.");
      }
      return;
    }
    clockChanged = wall;
    clockSample = sample;
    if (mixer && !preview && volume() && output && sample - output.read().lastSignalTime >= 0.12) {
      if (silentSince < 0) silentSince = sample;
      if (!stalled && sample - silentSince >= 0.3) {
        stalled = true;
        stalls++;
        interrupt("No signal at the sound output. Retry to reconnect.");
      }
      return;
    }
    silentSince = -1;
    if (stalled) {
      stalled = false;
      error = "";
      connect();
    }
  }

  function reconnect() {
    if (!ctx) return;
    ctx.onstatechange = null;
    mixer?.discard();
    void ctx.close().catch(() => {});
    ctx = output = mixer = undefined;
    stalled = false;
    silentSince = -1;
    error = "";
  }

  function openDevice() {
    mixer = undefined;
    preview = playing = undefined;
    clockSample = -1;
    ctx = new AudioContext({ latencyHint: "interactive" });
    output = outputMeter(ctx);
    ctx.onstatechange = () => {
      if (!activated) return;
      if (running()) {
        error = "";
        clearTimeout(resumeTimer);
        connect();
      } else blocked();
    };
    return ctx;
  }

  function resume(event?: Event) {
    if (event && !event.isTrusted) return;
    if (stalled && event?.isTrusted) {
      const usingPanel = event.target instanceof Element && event.target.closest(".trainer-sound")
        && (!(event instanceof KeyboardEvent) || ["Enter", " ", "Escape"].includes(event.key));
      if (!usingPanel) reconnect();
    }
    if (activated && ctx?.state === "running") return;
    activated = true;
    try {
      const device = !ctx || ctx.state === "closed" ? openDevice() : ctx;
      device.resume().catch(blocked);
      if (running()) {
        error = "";
        connect();
      } else {
        clearTimeout(resumeTimer);
        resumeTimer = window.setTimeout(blocked, 650);
      }
    } catch {
      blocked();
    }
  }

  window.addEventListener("pointerdown", resume, true);
  window.addEventListener("keydown", resume, true);
  window.addEventListener("click", resume, true);
  window.setInterval(checkClock, 40);

  function change(next: Settings) {
    settings = next;
    saved = saveSettings(next);
    if (!preview) mixer?.adjust(volume());
    else preview.adjust(volume());
    display();
  }

  function stop() {
    requested = undefined;
    clearTimeout(previewTimer);
    if (!preview) return;
    preview.stop();
    preview = playing = undefined;
    mixer?.adjust(volume());
    display();
  }

  function audition(kind: Preview) {
    if (fighting) return;
    if (!ctx || !buffers || !running()) {
      requested = kind;
      resume();
      return;
    }
    stop();
    mixer?.adjust(0);
    preview = graph(ctx, buffers, volume(), output?.input);
    const base = ctx.currentTime + 0.045;
    playing = kind;
    for (const note of example(kind)) {
      if (kind !== "mix") note.variant = take(kind);
      log.push(preview.start({ ...note, startTime: now + note.startTime, contactTime: now + note.contactTime },
        base + note.startTime));
    }
    const length = kind === "mix" ? 10 : isBed(kind) ? buffers[kind][0].duration : catalog[kind].seconds;
    const stopAt = base + length;
    preview.stop(stopAt - 0.04, 0.04);
    previewTimer = window.setTimeout(() => {
      preview = playing = undefined;
      mixer?.adjust(volume());
      display();
    }, 1000 * (stopAt - ctx.currentTime));
    display();
  }

  async function mount() {
    const render = mountControls();
    display = () => render({
      saved, settings, ready: !!buffers, running: running(), stalled, error, fighting, playing,
      change, stop, play: audition, retry() {
        if (stalled) reconnect();
        if (!buffers) ready = load();
        error = "";
        resume();
        display();
      },
    }, visible);
    display();
    await ready;
  }

  function reset() {
    stop();
    if (mixer?.voices) {
      mixer.stop();
      mixer = undefined;
    }
    waiting.length = 0;
    log = [];
    dropped = now = stalls = 0;
    output?.reset();
    silentSince = -1;
    fighting = false;
    connect();
  }

  function advance(frame: SceneFrame) {
    now = frame.time;
    const active = !!frame.snapshot && !frame.snapshot.finished;
    if (active !== fighting || visible !== frame.hudVisible) {
      fighting = active;
      visible = frame.hudVisible;
      if (!visible || fighting) stop();
      display();
    }
  }

  const hooks = {
    audio() {
      return {
        state: ctx?.state ?? "idle", running: running(), ready: !!buffers, blocked: !!error && !stalled,
        stalled, stalls, error, meter: output?.read(),
        sceneTime: now, contextTime: ctx?.currentTime, sampleRate: ctx?.sampleRate, baseLatency: ctx?.baseLatency,
        outputLatency: ctx?.outputLatency, settings: { ...settings }, saved, playing, dropped,
        voices: (mixer?.voices ?? 0) + (preview?.voices ?? 0), log: log.slice(),
      };
    },
    async renderAudio(input?: RenderInput, master?: number) {
      const bank = await ready;
      if (!bank) throw Error(error);
      const recorded = log.filter((entry) => entry.event.kind !== "preview");
      return offline(bank, input ?? (recorded.length ? recorded : "mix"), master ?? volume());
    },
  };
  return { reset, play, mount, advance, hooks };
}

const device = typeof window !== "undefined" && window.document?.body ? playback() : undefined;

export async function soundscape(player: AnimationModule, assets: SceneAssets) {
  const clips = assets.manifest.warriorClips?.clips as Parameters<typeof soundtrack>[1];
  const score = soundtrack((note) => device?.play(note), clips);
  await device?.mount();
  return {
    hooks: device?.hooks,
    pressed: score.pressed,
    reset() {
      score.reset();
      device?.reset();
    },
    update(frame: SceneFrame) {
      if (!device) return;
      device.advance(frame);
      score.update(frame, player.contacts, player.footfalls);
    },
  };
}

declare module "../../../contracts/scene" {
  interface SceneHooks {
    audio?: ReturnType<typeof playback>["hooks"]["audio"];
    renderAudio?: ReturnType<typeof playback>["hooks"]["renderAudio"];
  }
}
