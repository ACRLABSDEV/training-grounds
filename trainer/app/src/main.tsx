import type { SceneHooks } from "../../contracts/scene";
import { Component, memo, useDeferredValue, useLayoutEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { controller, type App, usePhase } from "./controller";
import { loadEngine } from "./engine/wasmEngine";
import { loadProfile } from "./profile/load";
import { Start } from "./screens/Start";
import { Results } from "./screens/Results";
import { Hud } from "./hud/Hud";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./ui.css";
import "./style.css";

const presentationStyles = `
  @property --dash { syntax: "<number>"; inherits: false; initial-value: 0; }
  @property --glow { syntax: "<number>"; inherits: false; initial-value: 0; }
  @property --plate-x { syntax: "<number>"; inherits: false; initial-value: 0.5; }
  @property --plate-y { syntax: "<number>"; inherits: false; initial-value: 0; }
  @property --crest-y { syntax: "<number>"; inherits: false; initial-value: 0; }
  @property --plate-visible { syntax: "<number>"; inherits: false; initial-value: 0; }
  .hud { container-type: size; }
  .hud, .hud :is(.bar, .cluster, .effects, .session-progress, .bearing) { contain: layout style; }
  .hud :is(.action, .sweep) { contain: strict; }
  .hud .cue { contain: layout size style; }
  .hud .action > * { cursor: default; pointer-events: none; }
  .hud .bar { will-change: transform; }
  .hud .bar[data-locked] { opacity: 0.68; }
  .hud .bar[data-locked] .action:disabled { opacity: 1; }
  .compact > .brand { display: none; }
  .review { position: absolute; inset: auto 0 0; contain: layout paint; }
  .review[aria-hidden=true] { clip-path: inset(100%); }
  .review[aria-hidden=true] #session-results { visibility: hidden; }
  .review .results > div > :not(:first-child) { content-visibility: auto; contain-intrinsic-block-size: auto 460px; }
  .review[aria-hidden=true] .results > div > :not(:first-child) { content-visibility: hidden; }
`;

type Summary = NonNullable<ReturnType<typeof usePhase.getState>["review"]>;
const ReadyResults = memo(function ReadyResults({ app, review }: { app: App; review: Summary }) {
  return <Results app={{ ...app, report: () => review.result, previousAttempt: () => review.previous }} />;
});

function Review({ app, review, visible }: { app: App; review: Summary; visible: boolean }) {
  const page = useRef<HTMLDivElement>(null);
  const prepared = useDeferredValue<Summary | null>(review, null);
  const mounted = visible || prepared === review;
  useLayoutEffect(() => {
    if (!page.current) return;
    if (visible) {
      document.getElementById("session-results")?.focus({ preventScroll: true });
      return;
    }
    const parts = page.current.querySelectorAll<HTMLElement>(".results > div > :not(:first-child)");
    let i = 0;
    function prepare() {
      if (i >= parts.length) return;
      parts[i++].style.contentVisibility = "auto";
      request = requestAnimationFrame(prepare);
    }
    let request = requestAnimationFrame(prepare);
    return () => cancelAnimationFrame(request);
  }, [visible, mounted]);
  if (!mounted) return null;
  return (
    <div className="review" ref={page} aria-hidden={!visible} inert={!visible}>
      <ReadyResults app={app} review={review} />
    </div>
  );
}

function Trainer({ app }: { app: App }) {
  const phase = usePhase((s) => s.phase);
  const review = usePhase((s) => s.review);
  const fighting = phase === "fight" || phase === "countdown";
  return (
    <>
      <style>{presentationStyles}</style>
      <header className={fighting ? "compact" : ""}>
        <div className="brand">
          <svg viewBox="0 0 44 30">
            <path d="M0 30L13 0H21L8 30ZM12 30L25 0H33L20 30ZM24 30L37 0H44L31 30Z" />
          </svg>{" "}
          FURY <small>Rotation trainer</small>
        </div>
        {app.standIns.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </header>
      {phase === "start" ? <Start app={app} /> : fighting && <Hud app={app} />}
      {review && <Review app={app} review={review} visible={phase === "results"} />}
    </>
  );
}

class TrainerBoundary extends Component<{ children: ReactNode }> {
  state = { stopped: false };
  static getDerivedStateFromError() {
    return { stopped: true };
  }
  componentDidCatch(error: Error) {
    console.error("Trainer screen failed", error);
    window.__trainer.freeze(true);
  }
  render() {
    if (!this.state.stopped) return this.props.children;
    return (
      <main role="alert" className="absolute inset-0 grid place-content-center gap-4 bg-black/80 text-center text-white">
        <p>Practice stopped. The trainer could not restore the screen.</p>
        <button className="primary" autoFocus onClick={() => location.reload()}>Reload trainer</button>
      </main>
    );
  }
}

type Hooks = Pick<App, "start" | "pressKey" | "releaseKey" | "step" | "fastForward" |
  "state" | "report" | "previousAttempt"> & SceneHooks;
declare global {
  interface Window {
    __trainer: Hooks;
    trainerManualControls?: (enabled: boolean) => void;
  }
}
async function init() {
  document.documentElement.classList.add("dark");
  const typeface = document.fonts.load('800 24px "Geist Variable"', "Dodge Miss Parry +−0123456789 HP").catch(() => []);
  const [engine, { profile, sample }] = await Promise.all([loadEngine(), loadProfile()]);
  const { app, hooks } = await controller(engine, profile, sample);
  await typeface;
  usePhase.subscribe(({ phase, mode }, before) => {
    if (phase !== before.phase || mode !== before.mode)
      window.trainerManualControls?.(phase === "fight" && mode === "manual");
  });
  const step = (seconds: number) => flushSync(() => app.step(seconds));
  Object.assign(window.__trainer, hooks, {
    start: (mode, seed) => flushSync(() => app.start(mode, seed)),
    pressKey: (key) => flushSync(() => app.pressKey(key)),
    releaseKey: (key) => flushSync(() => app.releaseKey(key)),
    step, fastForward: step, state: app.state, report: app.report,
    previousAttempt: () => structuredClone(app.previousAttempt()),
  } satisfies Omit<Hooks, keyof SceneHooks>);
  const root = createRoot(document.getElementById("root")!);
  flushSync(() => root.render(
    <TrainerBoundary>
      <TooltipProvider>
        <Trainer app={app} />
        <Toaster theme="dark" />
      </TooltipProvider>
    </TrainerBoundary>,
  ));
}
window.__trainer = {
  ready: init().catch((error) => {
    document.getElementById("root")!.textContent = "Trainer could not load. " + String(error);
    throw error;
  }),
} as Hooks;
