import type { EncounterEvent, TrainerConfig } from "../../../contracts/engine";

type Encounter = TrainerConfig["encounter"];

export function markerIssue({ events = [], duration, variation }: Encounter) {
  if (!Array.isArray(events)) return "Expected a list of markers.";
  const ids = new Set<string>();
  for (const event of events) {
    if (event?.kind !== "marker" || !event.trigger) return "Only timing markers are supported.";
    if (Object.keys(event).some((key) => !["id", "kind", "trigger"].includes(key)) ||
        Object.keys(event.trigger).some((key) => key !== "kind" && key !== (event.trigger.kind === "time" ? "at" : "remaining")))
      return "Unexpected marker fields. Each marker takes a name and a single trigger.";
    if (typeof event.id !== "string" || !event.id.trim()) return "Enter a marker name.";
    const id = event.id.trim();
    if (ids.has(id)) return `A marker named “${id}” already exists. Choose another name.`;
    ids.add(id);
    const trigger = event.trigger;
    if (trigger.kind === "time") {
      const limit = duration + variation;
      if (!Number.isFinite(trigger.at) || trigger.at < 0 || trigger.at > limit) {
        return `Move “${id}” to 0–${Number(limit.toFixed(10))} seconds or extend the fight.`;
      }
    } else if (trigger.kind === "health") {
      if (!Number.isFinite(trigger.remaining) || trigger.remaining < 0 || trigger.remaining > 1)
        return "Enter remaining target health from 0 to 100%.";
    } else return "Choose time or remaining target health.";
  }
}

export function withMarker(config: TrainerConfig, index: number, event?: EncounterEvent): TrainerConfig {
  const { encounter } = config;
  const events = [...(encounter.events ?? [])];
  if (event) events[index] = { ...event, id: event.id.trim() };
  else events.splice(index, 1);
  return { ...config, encounter: { ...encounter, events } };
}

export function markerTime({ trigger }: EncounterEvent, fightLength: number) {
  return trigger.kind === "time" ? trigger.at : fightLength * (1 - trigger.remaining);
}
