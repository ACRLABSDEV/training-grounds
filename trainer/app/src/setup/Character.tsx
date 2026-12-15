import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/reui/badge";
import { Frame, FrameHeader, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { App } from "../controller";
import { Retry } from "./Retry";
import { hasLayout, TalentLegend, TalentTree } from "./TalentTree";
import { ranks, withRank } from "./talents";
import type { useCatalog, usePreview } from "./useSimulation";

type Props = ReturnType<typeof useCatalog> & { app: App; preview: ReturnType<typeof usePreview> };

function LoadingCharacter() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <span role="status" className="sr-only">Loading character</span>
      <Frame spacing="sm">
        <FramePanel className="grid gap-3 lg:grid-cols-2">
          <Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" />
        </FramePanel>
      </Frame>
      <Skeleton className="h-5 w-60" />
      <div className="grid gap-3 min-[1120px]:grid-cols-2 min-[1600px]:grid-cols-3">
        {Array.from({ length: 3 }, (_, tree) => (
          <Frame key={tree} spacing="sm">
            <FrameHeader><Skeleton className="h-5 w-24" /></FrameHeader>
            <FramePanel className="grid grid-cols-4 gap-4">
              {Array.from({ length: 28 }, (_, i) => <Skeleton key={i} className="h-18 w-full" />)}
            </FramePanel>
          </Frame>
        ))}
      </div>
    </div>
  );
}

export function Character({ app, preview, catalog, error, retry }: Props) {
  const { config, change, rejection } = preview;
  const { confirmed, plan } = app.setup.current;
  const saved = app.setup.source.talents.trainer.origin === "saved";
  const edited = config.talents !== app.setup.defaults.talents;
  const note = !confirmed && !edited && app.profile.assumptions.find((item) => item.id === "talents");
  const races = catalog?.raceDetails;
  const trees = catalog?.talentTrees;
  const budget = catalog?.talentPoints;
  if (!catalog && !error) return <LoadingCharacter />;
  if (error || !trees?.length || !races?.length || !budget || !plan || !hasLayout(trees)) {
    return <Retry title="Couldn’t load character" error={error ?? "Character data is missing from the simulator."} retry={retry} />;
  }
  const race = races.find((entry) => entry.value === config.race);
  const build = ranks(config.talents, trees);
  const spent = build.flat().reduce((sum, value) => sum + value, 0);
  const issue = rejection && rejection.config.talents !== config.talents ? rejection.message : undefined;
  const setCode = (talents: string) => change({ ...config, talents });
  async function copy() {
    try {
      await navigator.clipboard.writeText(config.talents);
      toast.success("Talent string copied");
    } catch {
      toast.error("Select the talent string and copy it with your keyboard.");
    }
  }
  return (
    <div className="flex min-h-full flex-col gap-3">
      <Frame spacing="xs">
        <FramePanel className="grid items-start gap-4 lg:grid-cols-2">
          <Field className="min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <FieldLabel htmlFor="race">Race</FieldLabel>
              <Select items={races} value={config.race} onValueChange={(value) => {
                if (value) change({ ...config, race: value });
              }}>
                <SelectTrigger size="sm" id="race" aria-label="Race" className="w-56 max-w-full">
                  <SelectValue className="min-w-0 truncate" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {races.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {race?.ability && (
                <div className="flex items-center gap-2">
                  <FieldLabel htmlFor="racial">{race.passive ? "Enable" : "Use"} {race.ability}</FieldLabel>
                  <Switch id="racial" size="sm" checked={config.useRacial !== false}
                    onCheckedChange={(useRacial) => change({ ...config, useRacial })} />
                </div>
              )}
            </div>
            <FieldDescription className="text-xs">
              {race?.effect} {race?.ability && config.useRacial === false && "Disabled for practice and the script."}
            </FieldDescription>
          </Field>
          <Field data-invalid={!!issue} className="min-w-0 gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <FieldLabel htmlFor="talents">Talent string</FieldLabel>
              <Input id="talents" value={config.talents} spellCheck={false} autoComplete="off"
                className="min-w-40 flex-1 font-mono tabular-nums" placeholder="Paste a talent string"
                aria-invalid={!!issue} aria-describedby={issue ? "talent-error" : undefined}
                onChange={(event) => setCode(event.target.value.trim())}
                onPaste={(event) => {
                  event.preventDefault();
                  setCode(event.clipboardData.getData("text").trim());
                }} />
              <Button type="button" variant="outline" size="sm" onClick={copy} disabled={!config.talents}>
                <CopyIcon data-icon="inline-start" aria-hidden />Copy
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setCode("")} disabled={!spent}>
                Clear talents
              </Button>
            </div>
            {note ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="warning-light">Assumed Fury talents</Badge>
                <span>{note.text} {note.usedInstead}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => change(config, true)}>Confirm talents</Button>
              </div>
            ) : edited && !issue ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="info-light">{confirmed ? "You confirmed this build" : "Custom talents"}</Badge>
                <Button type="button" size="sm" variant="outline" onClick={() => setCode(app.setup.defaults.talents)}>
                  {saved ? "Use saved talents" : "Use Fury defaults"}
                </Button>
                {!saved && !confirmed && <Button type="button" size="sm" variant="outline" onClick={() => change(config, true)}>Confirm talents</Button>}
              </div>
            ) : !issue && (
              <FieldDescription className="flex min-h-7 items-center text-xs">
                {saved ? "Talents saved " + app.setup.source.capturedAt + ". " : confirmed ? "You confirmed this build. " : ""}
                Paste a whole build to test it.
              </FieldDescription>
            )}
            {issue && <FieldError className="text-xs leading-none" id="talent-error">String not applied. {issue}</FieldError>}
          </Field>
        </FramePanel>
      </Frame>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="tabular-nums">{budget - spent} {budget - spent === 1 ? "point" : "points"} left</Badge>
          <span className="text-xs tabular-nums">{spent}/{budget} spent</span>
          <span className="text-muted-foreground text-xs">Each row needs the points shown in earlier rows. Arrows require maximum rank.</span>
        </div>
        <TalentLegend />
      </div>
      <div className="grid grow gap-3 min-[1120px]:grid-cols-2 min-[1600px]:grid-cols-3">
        {trees.map((tree, i) => (
          <TalentTree key={tree.name} tree={tree} ranks={build[i]} rules={plan.trees[i]} left={budget - spent}
            assign={(order, rank) => setCode(withRank(build, i, order, rank))} />
        ))}
      </div>
    </div>
  );
}
