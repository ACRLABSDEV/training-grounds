import type { SceneEvent } from "../../../contracts/scene";
import { box, layout } from "../hud/layout";
import { fixedSizeLabel, labelText } from "./feedbackLabel";

type Change = Extract<SceneEvent, { kind: "health" }>;
const life = 1.2;

export function playerHealthText(container: HTMLElement) {
  const slots = Array.from({ length: 8 }, (_, slot) => {
    const node = document.createElement("span");
    node.className = "health-delta";
    return { node, slot, text: labelText(node), place: fixedSizeLabel(node), event: null as Change | null };
  });
  let active = 0;

  function reset() {
    for (const entry of slots) {
      if (!entry.event) continue;
      entry.node.remove();
      entry.event = null;
    }
    active = 0;
  }

  function update(time: number, events: readonly SceneEvent[], visible: boolean) {
    if (!active && !events.length) return;
    for (const entry of slots) {
      if (entry.event && time - entry.event.contactTime >= life - 1e-9) {
        entry.node.remove();
        entry.event = null;
        active--;
      }
    }
    for (const event of events) {
      if (event.kind !== "health" || event.actorId !== "player" || !event.amount) continue;
      if (!Number.isFinite(event.contactTime) || time - event.contactTime >= life - 1e-9) continue;
      if (slots.some((s) => s.event === event)) continue;
      const entry = slots.find((s) => !s.event);
      if (!entry) break;
      entry.event = event;
      active++;
      const { node, text } = entry;
      node.dataset.change = event.amount > 0 ? "heal" : "loss";
      const amount = Math.abs(event.amount);
      const label = Math.round(amount) || "<1";
      const value = (event.amount > 0 ? "+" : "−") + label + " HP";
      text(value);
      node.setAttribute("aria-label", event.source.replaceAll("_", " ") + " " + value);
      container.append(node);
    }
    for (const { event, place, slot } of slots) {
      if (!event) continue;
      const age = time - event.contactTime;
      const left = layout.player.left - Math.floor(slot / 4) * 0.112;
      const bottom = layout.player.top - (7 + (slot % 4) * 68 + age * 18) / 1117;
      const bounds = box(left, left + layout.player.right - layout.player.left, bottom - 36 / 1117, bottom);
      place(bounds, Math.min(1, (life - age) / 0.36), visible && age >= 0);
    }
  }

  return { reset, update };
}
