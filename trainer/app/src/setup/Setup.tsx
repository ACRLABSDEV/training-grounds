import { useState } from "react";
import { ArrowLeftIcon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { Alert, AlertAction, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { App } from "../controller";
import { Character } from "./Character";
import { Gear } from "./Gear";
import { ExpectationStrip } from "./Stats";
import { Sheet } from "./Sheet";
import { Settings } from "./Settings";
import { useCatalog, usePreview } from "./useSimulation";

const tabs = [
  { title: "Character", groups: [] },
  { title: "Gear", groups: [] },
  { title: "Buffs and debuffs", groups: ["buffs", "debuffs"] },
  { title: "Consumables", groups: ["consumables"] },
  { title: "Rotation", groups: ["rotation"] },
  { title: "Encounter", groups: ["encounter", "session"] },
] as const;

export { ExpectationStrip };

function TalentWarning({ reasons }: { reasons: string[] }) {
  return (
    <Alert variant="warning" className="min-w-0 lg:w-auto lg:flex-1">
      <AlertTitle className="line-clamp-none">This build is not legal in the game. {reasons[0]}</AlertTitle>
      {reasons.length > 1 && (
        <AlertAction>
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
              All {reasons.length} issues
            </PopoverTrigger>
            <PopoverContent className="max-h-(--available-height) w-96 max-w-[90vw] overflow-y-auto">
              <PopoverTitle>Unmet talent requirements</PopoverTitle>
              <ul className="flex flex-col gap-2">
                {reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </PopoverContent>
          </Popover>
        </AlertAction>
      )}
    </Alert>
  );
}

export function Setup({ app, back }: { app: App; back: () => void }) {
  const { setup } = app;
  const catalog = useCatalog(setup.defaults.race);
  const preview = usePreview(setup);
  const [editing, setEditing] = useState(false);
  const { config, change, loading, error } = preview;
  return (
    <main className="practice-setup bg-background text-foreground font-sans text-sm">
      <div className="mx-auto flex h-full min-w-0 max-w-[116rem] flex-col gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={<Button type="button" variant="ghost" size="icon-sm" />}
                onClick={back}
                aria-label="Back to training yard"
              >
                <ArrowLeftIcon aria-hidden />
              </TooltipTrigger>
              <TooltipContent>Back to training yard</TooltipContent>
            </Tooltip>
            <div className="flex flex-col gap-0.5">
              <h1 className="text-xl font-semibold tracking-tight">Setup</h1>
              <p className="text-muted-foreground">Configure {app.profile.character.name}’s next practice session.</p>
            </div>
          </div>
          {setup.current.plan?.warning && <TalentWarning reasons={setup.current.plan.reasons} />}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => change(setup.defaults)}>
              <RotateCcwIcon data-icon="inline-start" aria-hidden />
              Reset to my character
            </Button>
            <Button type="button" size="sm" disabled={loading || !!error} onClick={() => app.start("manual")}>
              <PlayIcon data-icon="inline-start" aria-hidden />
              Start practice
            </Button>
          </div>
        </div>
        <Tabs defaultValue="Character" onValueChange={preview.dismiss} className="min-h-0 min-w-0 flex-1 gap-3">
          <div className="min-w-0 shrink-0 overflow-x-auto">
            <TabsList className="min-w-full" aria-label="Practice settings">
              {tabs.map(({ title }) => <TabsTrigger key={title} value={title}>{title}</TabsTrigger>)}
            </TabsList>
          </div>
          {tabs.map(({ title, groups }) => (
            <TabsContent key={title} value={title} className="min-h-0 min-w-0 overflow-y-auto">
              {title === "Character" ? (
                <Character {...catalog} app={app} preview={preview} />
              ) : title === "Gear" ? (
                <div className="flex flex-col gap-4">
                  <Sheet values={error ? undefined : preview.accepted?.stats} loading={loading}
                    offHand={config.gear.some((item) => item.slot === "offHand")} />
                  <Gear {...catalog} profileGear={app.profile.gear.trainer} config={config} change={change} rejection={preview.rejection} />
                </div>
              ) : (
                <Settings fields={setup.fields} groups={groups} config={config} change={change}
                  rejection={preview.rejection} editing={setEditing} dismiss={preview.dismiss} />
              )}
            </TabsContent>
          ))}
        </Tabs>
        <ExpectationStrip {...preview} editing={editing || !!preview.rejection} />
      </div>
    </main>
  );
}
