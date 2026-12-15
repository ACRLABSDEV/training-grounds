import { createRoot } from "react-dom/client";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Badge } from "@/components/reui/badge";
import { keyName, shortKey, wheelName } from "../input/binds";
import { keyLabel } from "../screens/compare";
import type { DrillStep, RehearsalPlan } from "./plan";

export function mountGoal(goal: string) {
  if (typeof document === "undefined") return;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(
    <div className="practice-setup pointer-events-none absolute top-[15%] left-1/2 z-50 max-w-xl -translate-x-1/2 font-sans text-foreground">
      <Frame spacing="sm">
        <FramePanel className="flex flex-col items-center gap-1 text-center" role="status">
          <Badge variant="outline">Full pull goal</Badge>
          <strong className="text-base leading-tight">{goal}</strong>
        </FramePanel>
      </Frame>
    </div>,
  );
  return () => {
    root.unmount();
    host.remove();
  };
}

export function mountPrompt(plan: RehearsalPlan, onInput: (key?: string) => void) {
  if (typeof document === "undefined") return;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const key = (event: KeyboardEvent) => {
    const value = keyName(event);
    if (value) onInput(shortKey(value));
  };
  const wheel = (event: WheelEvent) => {
    const value = wheelName(event);
    if (value) onInput(shortKey(value.replace("MOUSEWHEELUP", "Wheel up").replace("MOUSEWHEELDOWN", "Wheel down")));
  };
  const action = (event: PointerEvent) => {
    if (event.target instanceof Element && event.target.closest(".action")) onInput();
  };
  window.addEventListener("keydown", key, true);
  window.addEventListener("wheel", wheel);
  window.addEventListener("pointerdown", action, true);
  let previous: string | undefined;
  return {
    show(message: string, state: "ready" | "wait" | "warn", step: DrillStep = plan, index = 0) {
      const content = step.command + index + message;
      if (previous === content) return;
      previous = content;
      root.render(
        <div className="practice-setup pointer-events-none absolute top-[15%] left-1/2 z-50 -translate-x-1/2 font-sans text-foreground">
          <Frame spacing="sm">
            <FramePanel className="flex flex-col items-center gap-1 text-center" role="status">
              {plan.steps && <span className="text-xs font-medium">
                {plan.name} · Step {index + 1} of {plan.steps.length}
              </span>}
              <strong className="text-2xl leading-tight tracking-tight">
                {keyLabel(step.key)} ·{" "}
                {plan.kind === "swing" && "Queue "}{step.name}
              </strong>
              <Badge variant={state === "ready" ? "success-light" : state === "warn" ? "warning-light" : "outline"} size="lg">
                {message}
              </Badge>
            </FramePanel>
          </Frame>
        </div>,
      );
    },
    dispose() {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("pointerdown", action, true);
      root.unmount();
      host.remove();
    },
  };
}
