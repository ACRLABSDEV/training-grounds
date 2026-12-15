import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PlayIcon, SquareIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { NumberField, NumberFieldDecrement, NumberFieldGroup, NumberFieldIncrement,
  NumberFieldInput, NumberFieldScrubArea } from "@/components/reui/number-field";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { layout } from "../hud/layout";
import { catalog, groups, kinds, type Kind } from "./catalog";
import type { Settings } from "./settings";
import "./controls.css";

export type Preview = Kind | "mix";
type Controls = {
  settings: Settings;
  saved: boolean;
  ready: boolean;
  running: boolean;
  stalled: boolean;
  error: string;
  fighting: boolean;
  playing?: Preview;
  change(next: Settings): void;
  retry(): void;
  play(kind: Preview): void;
  stop(): void;
};

const choices = kinds.map((value) => ({ label: catalog[value].label, value }));

function Panel({ settings, change, saved, ready, error, running, stalled, fighting, playing, play, stop, retry }: Controls) {
  const [open, setOpen] = useState(() => !fighting && new URLSearchParams(location.search).has("sound"));
  const [choice, select] = useState<Kind>("mh_hit");
  const popup = useRef<HTMLDivElement>(null);
  const silent = settings.muted || !settings.volume;
  const Icon = silent || error ? VolumeXIcon : Volume2Icon;
  const message = stalled ? "Sound paused" : error ? "Sound blocked" : silent ? "Muted" :
    fighting && !running ? "Click for sound" : "Sound";
  const busy = !ready || !!error || silent;
  return (
    <Popover open={open} onOpenChange={(shown) => {
      setOpen(shown);
      if (shown) return;
      const focused = document.activeElement;
      if (fighting && focused instanceof HTMLElement && focused.closest(".trainer-sound")) focused.blur();
      stop();
    }}>
      <div className="trainer-sound fixed top-5 right-5 z-20">
        <span className="sr-only" role="status">{!open && error}</span>
        <PopoverTrigger render={<Button type="button" size="sm" variant="secondary" aria-label="Sound settings" />}>
          <Icon aria-hidden /> {message}
        </PopoverTrigger>
      </div>
      <PopoverContent align="end" className="trainer-sound" ref={popup} initialFocus={fighting ? popup : undefined}
        finalFocus={fighting ? false : undefined}
        sideOffset={fighting ? ({ anchor, positioner }) =>
          window.innerWidth * (1 - layout.buffs.right) > positioner.width + 20
            ? 4 : Math.max(4, window.innerHeight * layout.buffs.bottom + 4 - anchor.height) : 4}
        onWheel={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => { if (open && !fighting && event.key !== "Escape") event.stopPropagation(); }}>
        <PopoverHeader>
          <PopoverTitle>Sound settings</PopoverTitle>
        </PopoverHeader>
        <div className="flex flex-col gap-3">
          <NumberField size="sm" value={settings.volume} min={0} max={100} step={5} smallStep={1}
            onValueChange={(value) => {
              if (value !== null) change({ ...settings, volume: Math.round(Math.max(0, Math.min(value, 100))) });
            }}>
            <NumberFieldScrubArea label="Master volume (%)" />
            <NumberFieldGroup>
              <NumberFieldDecrement aria-label="Lower volume" type="button" />
              <NumberFieldInput aria-label="Master volume" />
              <NumberFieldIncrement aria-label="Raise volume" type="button" />
            </NumberFieldGroup>
          </NumberField>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            Mute
            <Switch size="sm" aria-label="Mute" checked={settings.muted}
              onCheckedChange={(muted) => change({ ...settings, muted })} />
          </label>
          {!saved && <div role="status">Settings apply only to this session.</div>}
          {error ? (
            <div className="flex items-center gap-2" role="status">
              {error}
              <Button type="button" size="sm" variant="outline" onClick={retry}>Retry</Button>
            </div>
          ) : !ready && <div role="status">Preparing sounds…</div>}
          {!fighting && <>
            <Separator />
            <div className="flex flex-col gap-2">
              <div className="font-medium">Listen</div>
              <Select items={choices} value={choice} onValueChange={(next) => { if (next) select(next); }}>
                <SelectTrigger size="sm" aria-label="Choose a sound" className="w-full">
                  <SelectValue className="min-w-0 truncate" />
                </SelectTrigger>
                <SelectContent className="trainer-sound" alignItemWithTrigger={false}>
                  {groups.map(({ label, keys }) => (
                    <SelectGroup key={label}>
                      <SelectLabel>{label}</SelectLabel>
                      {keys.map((key) => <SelectItem key={key} value={key}>{catalog[key].label}</SelectItem>)}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => play(choice)}>
                  <PlayIcon aria-hidden /> Play
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => play("mix")}>
                  10 s fight
                </Button>
                <Button type="button" aria-label="Stop playback" size="icon-sm" variant="outline" disabled={!playing}
                  onClick={stop}><SquareIcon aria-hidden /></Button>
              </div>
              <div role="status" className="text-xs text-muted-foreground">
                {silent ? "Turn on sound to listen." : playing ? playing === "mix" ? "Playing a 10-second fight" :
                  "Playing " + catalog[playing].label : "Play one sound or hear the full mix."}
              </div>
            </div>
          </>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function mountControls() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return (controls: Controls, visible: boolean) =>
    root.render(visible ? <Panel {...controls} /> : null);
}
