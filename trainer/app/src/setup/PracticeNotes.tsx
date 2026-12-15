import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import type { ProfileNote } from "../../../contracts/profile";
import type { App } from "../controller";
import type { SetupTab } from "./Setup";
import { mouseDefaults, movementKeys } from "./opening";
import { confirmedContact, passThrough } from "./evidence";

export function practiceNotes(app: App) {
  const { source, current } = app.setup;
  const { config, slots, confirmed } = current;
  const { session, consumables } = config;
  const distance = current.snapshot.distance ?? session.startingDistance;
  const move = movementKeys(app);
  const choices: Record<string, string> = {
    "approach": `Base run speed is 7 yd/s. Dashes use triple run speed to 4.5 yd.${distance != null ? " Starting distance is " + distance + " yd." : ""}`,
    "movement-controls": `${move.defaults.length ? "Default keys are " + move.defaults.join(", ") + ". " : ""}${mouseDefaults}`,
    "repeat-heroic-strike": session.repeatHeroicStrikeCancels ? "A second Heroic Strike press cancels the queue." : "Repeating Heroic Strike keeps it queued.",
    "repeat-cleave": session.repeatHeroicStrikeCancels ? "Repeated wheel inputs can cancel Cleave." : "Repeated wheel inputs keep Cleave queued.",
    "replace-queued-attack": session.replaceQueuedAttack ? "The second attack replaces the first." : "The first attack stays queued.",
    "stop-attack": session.stopCastingClearsQueue ? "Stop ends auto attack and clears the queued strike." : "Stop ends auto attack and keeps the queued strike.",
    "client-SpellQueueWindow": `Practice uses ${session.queueWindowMs} ms.`,
    "client-ActionButtonUseKeyDown": "Practice uses key down with no added latency.",
    "consumable-27": consumables.dynamite ?
      `Practice substitutes ${consumables.dynamiteName}. Aim at the ground with @cursor.` :
      "Dynamite is off. Choose a practice substitute in Consumables to use the @cursor macro.",
    "layout": "Practice uses the measured combat layout.",
    "gear": "Practice uses the items in Gear. The capture shows no worn Fury set.",
  };
  function include(note: ProfileNote) {
    if (note.id === "talents") return !confirmed && config.talents === source.talents.trainer.string;
    if (note.id === "strike") return !!slots[101];
    if (note.id.startsWith("slot-")) return !!slots[note.id.slice(5)];
    if (note.id.startsWith("gear-")) {
      const piece = source.gear.trainer.find((item) => item.slot === note.id.slice(5));
      return piece && config.gear.some((item) => item.slot === piece.slot && item.id === piece.id);
    }
    return true;
  }
  const gaps = new Set(source.gaps.map((note) => note.id));
  const currentNote = (note: ProfileNote) => {
    const addContact = note.id === "melee-contact" && confirmedContact(source) && !note.text.includes(passThrough);
    return { ...note, text: addContact ? `${passThrough} ${note.text}` : note.text, usedInstead: choices[note.id] ?? note.usedInstead };
  };
  return {
    assumptions: source.assumptions.filter((note) => !gaps.has(note.id) && include(note)).map(currentNote),
    gaps: source.gaps.map((gap) => {
      const assumption = source.assumptions.find((note) => note.id === gap.id && include(note));
      return currentNote(assumption && assumption.text !== gap.text ? { ...gap, text: gap.text + " " + assumption.text } : gap);
    }),
  };
}

function section(id: string): SetupTab | undefined {
  if (id.startsWith("gear")) return "Gear";
  if (id === "talents") return "Character";
  if (id === "practice-stock" || id.startsWith("consumable-")) return "Consumables";
  if (["approach", "melee-contact", "repeat-heroic-strike", "repeat-cleave", "stop-attack", "replace-queued-attack", "client-SpellQueueWindow"].includes(id))
    return "Encounter";
}

export function PracticeNotes({ title, items, edit }: {
  title: string; items: ProfileNote[]; edit?: (tab: SetupTab) => void;
}) {
  if (!items.length) return null;
  return (
    <Frame spacing="default" className="min-w-0">
      <FrameHeader><FrameTitle>{title} ({items.length})</FrameTitle></FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        {items.map((note, i) => {
          const tab = section(note.id);
          return (
            <div key={note.id} className="flex flex-col gap-3">
              {i > 0 && <Separator />}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{note.text}</span>
                  <span className="text-muted-foreground">{note.usedInstead}</span>
                  <span className="text-muted-foreground text-xs">{note.howToConfirm}</span>
                </div>
                {tab && edit && <Button type="button" variant="ghost" size="sm" onClick={() => edit(tab)}>{tab}</Button>}
              </div>
            </div>
          );
        })}
      </FramePanel>
    </Frame>
  );
}
