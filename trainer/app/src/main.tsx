import type { SceneHooks } from "../../contracts/scene";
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

function Trainer({ app }: { app: App }) {
  const phase = usePhase((s) => s.phase);
  const fighting = phase === "fight" || phase === "countdown";
  return (
    <>
      <header className={fighting ? "compact" : ""}>
        {!fighting && (
          <div className="brand">
            <svg viewBox="0 0 44 30">
              <path d="M0 30L13 0H21L8 30ZM12 30L25 0H33L20 30ZM24 30L37 0H44L31 30Z" />
            </svg>{" "}
            FURY <small>Rotation trainer</small>
          </div>
        )}
        {app.standIns.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </header>
      {phase === "start" ? (
        <Start app={app} />
      ) : phase === "results" ? (
        <Results app={app} />
      ) : (
        <Hud app={app} />
      )}
    </>
  );
}

type Hooks = Pick<App, "start" | "pressKey" | "fastForward" | "state" | "report"> & SceneHooks;
declare global {
  interface Window {
    __trainer: Hooks;
  }
}
async function init() {
  document.documentElement.classList.add("dark");
  const [engine, { profile, sample }] = await Promise.all([loadEngine(), loadProfile()]);
  const { app, hooks } = await controller(engine, profile, sample);
  const { start, pressKey, fastForward, state, report } = app;
  Object.assign(window.__trainer, hooks, { start, pressKey, fastForward, state, report });
  const root = createRoot(document.getElementById("root")!);
  flushSync(() => root.render(
    <TooltipProvider>
      <Trainer app={app} />
      <Toaster theme="dark" />
    </TooltipProvider>,
  ));
}
window.__trainer = {
  ready: init().catch((error) => {
    document.getElementById("root")!.textContent = "Trainer could not load. " + String(error);
    throw error;
  }),
} as Hooks;
