import { useState } from "react";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import {
  NumberField, NumberFieldDecrement, NumberFieldGroup, NumberFieldIncrement, NumberFieldInput,
} from "@/components/reui/number-field";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { EncounterEvent, TrainerConfig } from "../../../contracts/engine";
import { number } from "../screens/compare";
import { markerIssue, markerTime, withMarker } from "./markers";
import type { usePreview } from "./useSimulation";

type Props = Pick<ReturnType<typeof usePreview>, "config" | "change" | "rejection">;
const triggers = [
  { value: "time", label: "Time after pull" },
  { value: "health", label: "Target health remaining" },
] as const;

function MarkerEditor({ config, change, rejection, index }: Props & { index: number }) {
  const event = config.encounter.events?.[index];
  const trigger = event?.trigger;
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [kind, setKind] = useState<"health" | "time">("time");
  const [value, setValue] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const time = kind === "time";
  const max = time ? config.encounter.duration + config.encounter.variation : 100;
  const label = time ? "Seconds after pull" : "Target health remaining (%)";
  const next = withMarker(config, index, {
    kind: "marker", id,
    trigger: time ? { kind: "time", at: value ?? NaN } : { kind: "health", remaining: (value ?? NaN) / 100 },
  });
  const issue = markerIssue(next.encounter);
  const nameError = submitted && (!id.trim() || config.encounter.events?.some((row, i) => i !== index && row.id.trim() === id.trim()));
  function edit(visible: boolean) {
    if (visible) {
      setId(event?.id ?? "");
      setKind(trigger?.kind ?? "time");
      setValue(trigger?.kind === "health" ? Number((100 * trigger.remaining).toFixed(10)) : trigger?.at ?? null);
      setSubmitted(false);
    }
    setOpen(visible);
  }
  return (
    <Dialog open={open} onOpenChange={edit}>
      <DialogTrigger
        render={<Button type="button" size="sm" variant={event ? "ghost" : "outline"} />}
        aria-label={event ? `Edit ${event.id}` : "Add marker"}
      >
        {event ? <PencilIcon data-icon="inline-start" aria-hidden /> : <PlusIcon data-icon="inline-start" aria-hidden />}
        {event ? "Edit" : "Add marker"}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto font-sans">
        <DialogHeader>
          <DialogTitle>{event ? "Edit marker" : "Add marker"}</DialogTitle>
          <DialogDescription>Mark a moment in the fight without changing combat.</DialogDescription>
        </DialogHeader>
        <form className="flex min-w-0 flex-col gap-4" onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(true);
          if (!issue && change(next)) setOpen(false);
        }}>
          <Field data-invalid={!!nameError}>
            <FieldLabel htmlFor="marker-id">Marker name</FieldLabel>
            <Input id="marker-id" autoFocus autoComplete="off" value={id}
              onChange={(e) => setId(e.target.value)} aria-invalid={!!nameError}
              aria-describedby={nameError ? "marker-error" : undefined} />
          </Field>
          <Field>
            <FieldLabel htmlFor="marker-trigger">Trigger</FieldLabel>
            <Select items={triggers} value={kind} onValueChange={(next) => {
              if (next && next !== kind) {
                setKind(next);
                setValue(null);
                setSubmitted(false);
              }
            }}>
              <SelectTrigger id="marker-trigger" size="sm" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {triggers.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field data-invalid={submitted && !!issue && !nameError}>
            <FieldLabel htmlFor="marker-value">{label}</FieldLabel>
            <NumberField key={kind} id="marker-value" size="sm" value={value} min={0} max={max}
              allowOutOfRange format={{ maximumFractionDigits: 10, useGrouping: false }} onValueChange={setValue}>
              <NumberFieldGroup>
                <NumberFieldDecrement aria-label={`Decrease ${label}`} />
                <NumberFieldInput aria-label={label} aria-invalid={submitted && !!issue && !nameError}
                  aria-describedby={submitted && issue && !nameError ? "marker-error" : "marker-range"} />
                <NumberFieldIncrement aria-label={`Increase ${label}`} />
              </NumberFieldGroup>
            </NumberField>
            <FieldDescription id="marker-range" className="text-xs">
              {time ? `0 to ${number(max, 10)} seconds. Shorter fights skip later markers.` :
                "0 to 100%. Target health falls with time, independent of damage dealt."}
            </FieldDescription>
          </Field>
          {submitted && (issue || rejection) && (
            <FieldError id="marker-error" className="wrap-anywhere">{issue ?? rejection?.message}</FieldError>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" size="sm" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" size="sm">Save marker</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function markerDescription(event: EncounterEvent, config: TrainerConfig) {
  const { duration, variation } = config.encounter;
  const { trigger } = event;
  if (trigger.kind === "time") {
    const short = trigger.at > duration - variation ? " Shorter fights skip this marker." : "";
    return `${number(trigger.at, 10)} s after pull.${short}`;
  }
  const earliest = number(markerTime(event, duration - variation), 2);
  const latest = number(markerTime(event, duration + variation), 2);
  return `${number(trigger.remaining * 100, 10)}% target health remaining (${earliest === latest ? earliest : earliest + "–" + latest} s after pull).`;
}

export function Markers(props: Props) {
  const { config, change } = props;
  const { duration, events = [] } = config.encounter;
  const rows = events.map((event, index) => ({ event, index }))
    .sort((a, b) => markerTime(a.event, duration) - markerTime(b.event, duration));
  const add = <MarkerEditor {...props} index={events.length} />;
  return (
    <Frame spacing="default">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <FrameTitle>Encounter markers</FrameTitle>
          <FrameDescription>
            The script uses this fight with a {number(Number(config.rotation.reaction) * 1000, 2)} ms reaction time.
            Markers require no response and have no effect on DPS.
          </FrameDescription>
        </div>
        {add}
      </FrameHeader>
      <FramePanel>
        {!rows.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No markers</EmptyTitle>
              <EmptyDescription>Mark a time or a percentage of target health.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : rows.map(({ event, index }, order) => (
          <div key={event.id}>
            {order > 0 && <Separator />}
            <Item size="sm">
              <ItemContent className="min-w-0">
                <ItemTitle className="line-clamp-none wrap-anywhere">{event.id}</ItemTitle>
                <ItemDescription className="text-xs tabular-nums">{markerDescription(event, config)}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <MarkerEditor {...props} index={index} />
                <AlertDialog>
                  <AlertDialogTrigger render={<Button type="button" size="sm" variant="ghost" />} aria-label={`Remove ${event.id}`}>
                    <Trash2Icon data-icon="inline-start" aria-hidden />Remove
                  </AlertDialogTrigger>
                  <AlertDialogContent className="font-sans">
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remove marker?</AlertDialogTitle>
                      <AlertDialogDescription className="wrap-anywhere">Remove “{event.id}” from this setup.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel size="sm">Cancel</AlertDialogCancel>
                      <AlertDialogAction size="sm" variant="destructive" onClick={() => change(withMarker(config, index))}>
                        Remove marker
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </ItemActions>
            </Item>
          </div>
        ))}
      </FramePanel>
    </Frame>
  );
}
