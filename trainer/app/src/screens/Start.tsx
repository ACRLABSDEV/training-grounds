import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowRightIcon, PlayIcon, Settings2Icon } from "lucide-react";
import { Alert, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { App } from "../controller";
import { PracticeControls } from "../setup/PracticeControls";
import { PracticeNotes, practiceNotes } from "../setup/PracticeNotes";
import { Retry } from "../setup/Retry";
import type { SetupTab } from "../setup/Setup";
import { margin } from "../setup/Stats";
import { Supplies } from "../setup/Supplies";
import { movementKeys, practiceKeys } from "../setup/opening";
import { profileStatus } from "../setup/profileStatus";
import { bagStatus } from "../setup/stock";
import { withGear } from "../setup/config";
import { furyCapture, worldBuffs } from "../setup/evidence";
import { usePreview } from "../setup/useSimulation";
import { actionKeys, clock, number, percent } from "./compare";
import "../setup/scope.css";

const Setup = lazy(() => import("../setup/Setup").then(({ Setup }) => ({ default: Setup })));

function Estimate({ preview }: { preview: ReturnType<typeof usePreview> }) {
  const { accepted, loading, error, retry } = preview;
  if (error) return <Retry title="Couldn’t simulate setup" error={error} retry={retry} />;
  return (
    <div className="flex flex-col gap-1" aria-live="polite" aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-sm font-medium">Expected DPS</span>
        {loading || !accepted ? <Skeleton className="h-8 w-28" /> : (
          <>
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{number(accepted.dps.mean, 1)}</span>
            <Badge variant="outline">95% ±{number(margin(accepted), 1)}</Badge>
          </>
        )}
      </div>
      <div className="text-muted-foreground text-xs tabular-nums">
        {loading || !accepted ? <Skeleton className="h-4 w-60 max-w-full" /> : (
          <>{number(accepted.iterations)} scripted fights from this start. 10th–90th percentile {number(accepted.dps.p10, 1)}–{number(accepted.dps.p90, 1)} DPS.</>
        )}
      </div>
    </div>
  );
}

function Yard({ app, edit }: { app: App; edit: (tab: SetupTab) => void }) {
  const { setup } = app;
  const { current, source } = setup;
  const preview = usePreview(setup, false);
  const { config, snapshot, plan, weapons } = current;
  const { session, rotation, encounter, consumables } = config;
  const opening = useMemo(() => setup.opening(), [setup, config]);
  const build = profileStatus(setup);
  const notes = practiceNotes(app);
  const move = movementKeys(app);
  const keys = practiceKeys(app, false);
  const { character } = source;
  const sample = app.standIns.includes("sample profile");
  const canEdit = setup.fields.length > 0;
  const { bar, potion, dynamite, issues } = bagStatus(source, config);
  const bound = actionKeys(app.profile, current.lookup, current.equipped);
  const missing = preview.loading ? [] : preview.accepted?.perFight.uses.filter(({ name, count }) =>
    count > 0 && !bound.has(name) && !issues.some((issue) => issue.includes(name))).map(({ name }) => name) ?? [];
  const distance = snapshot.distance ?? session.startingDistance;
  const dash = opening.steps.find((step) => step.command === "intercept" || step.command === "charge");
  const dashKey = dash && keys.get(dash.command);
  const rageKey = keys.get("bloodrage");
  const dashCost = dash && current.lookup(dash.command)?.rageCost;
  const walk = move.forward !== "Unbound" ? "Hold " + move.forward : "Hold both mouse buttons";
  const pull = !canEdit ? "Practice the imported combat keys against a stand-in dummy." :
    session.autoPrepull ? "The trainer prepares and pulls for you." :
    snapshot.inMelee ? "Face the dummy and attack to pull." :
      dash && dashKey && (snapshot.rage >= (dashCost ?? 0) || rageKey)
        ? `${walk} and release at 5 yd or press ${snapshot.rage < (dashCost ?? 0) ? rageKey + " then " : ""}${dashKey} to ${current.lookup(dash.command)?.name}.`
        : `${walk} and release at 5 yd.`;
  const markers = encounter.events?.length ?? 0;
  const duration = encounter.variation ? `${number(encounter.duration - encounter.variation, 2)}–${number(encounter.duration + encounter.variation, 2)} s` :
    Number.isInteger(encounter.duration) ? clock(encounter.duration) : `${number(encounter.duration, 3)} s`;
  const facts = [
    ["Duration", duration],
    ["Target dummy", "Level " + encounter.targetLevel],
    ["Base armor", number(encounter.targetArmor)],
    ["Execute phase", percent(encounter.executeFraction)],
  ];
  const active = (group: Record<string, unknown>, label: string) => {
    const count = Object.values(group).filter(Boolean).length;
    return count + " " + label + (count === 1 ? "" : "s");
  };
  const effects = active(config.buffs, "buff") + " and " + active(config.debuffs, "debuff");
  const savedBinds = source.binds.filter((b) => b.origin === "bindings-file" && b.command !== "NONE").length;
  const assigned = Object.values(source.slots).filter((slot) => slot.type === "macro").length;
  const changed = build.differences.length === 1 ? "1 slot differs" : build.differences.length + " slots differ";
  const settings: [SetupTab, string][] = [
    ["Character", `${build.talentLabel} · ${config.talents || "No talents"}${build.raceChanged ? " · Saved race " + character.race : ""}`],
    ["Gear", `${build.gearLabel} · ${config.gear.length} equipped · ${changed} from capture`],
    ["Buffs and debuffs", effects + " enabled for simulation"],
    ["Consumables", `${potion ?? "No rage potion"}${bar ? " · " + (source.itemCounts?.[bar] ?? "Unknown count") + " on hand for " + bar : ""} · ${consumables.dynamite ? dynamite : "Dynamite off"}`],
    ["Rotation", `Script reaction ${number(Number(rotation.reaction) * 1000, 2)} ms · ${opening.rage} starting rage · ${rotation.prepull ? "Automatic" : "No"} script preparation`],
    ["Encounter", `${markers} ${markers === 1 ? "marker" : "markers"} · ${session.queueWindowMs} ms queue · Key down · No added latency`],
  ];
  return (
    <main className="start practice-setup text-foreground font-sans text-sm">
      <section className="hero">
        <Frame spacing="default" className="w-full min-w-0 max-w-[42rem]">
          <FramePanel className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">Training yard</h1>
              <Badge variant={sample || !build.characterMatch ? "warning-light" : "success-light"}>
                {sample ? "Sample character" : build.characterMatch ? `Matches ${build.spec} snapshot` :
                  build.previous ? "Earlier gear" : build.planned ? "Planned gear" : "Modified character"}
              </Badge>
            </div>
            <div className="flex flex-col gap-1">
              <p className="font-semibold">{character.name} · Level {character.level} {current.race} {character.class} · {build.spread}</p>
              <p>{weapons.join(" + ") || "Unarmed"}{snapshot.playerHealth && " · " + number(snapshot.playerHealth.max) + " simulated health"}</p>
              <p className="text-muted-foreground text-xs">
                {source.capturedAt ? `${build.spec} captured ${source.capturedAt}.` : "No character capture."} {build.talentLabel}. {build.gearLabel}.
              </p>
              {build.differences.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-muted-foreground text-xs">{changed} from the capture.</p>
                  {canEdit && source.gear.previous && (
                    <Button type="button" size="sm" variant="outline"
                      onClick={() => preview.change(withGear(current.draft, source.gear.worn))}>
                      Use {source.capturedAt.slice(-8)} gear
                    </Button>
                  )}
                </div>
              )}
              {source.capturedAt === furyCapture && <p className="text-muted-foreground text-xs">{worldBuffs}</p>}
              {build.raceChanged && <p className="text-muted-foreground text-xs">Saved race was {character.race}.</p>}
              {config.useRacial === false && <p className="text-muted-foreground text-xs">Racial effects are disabled.</p>}
            </div>
            {plan?.warning && <Alert variant="warning"><AlertTitle className="line-clamp-none">{plan.warning}</AlertTitle></Alert>}
            <Supplies setup={setup} preview={preview} compact />
            {!!missing.length && (
              <Alert variant="warning"><AlertTitle className="line-clamp-none">
                The script uses {missing.join(", ")}. No key is bound for {missing.length === 1 ? "this action" : "these actions"}.
              </AlertTitle></Alert>
            )}
            <Separator />
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {facts.map(([label, value]) => (
                <div key={label} className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                  <dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-1">
              {distance != null && <p>Start {distance} yd {snapshot.inFront ?? encounter.inFront ? "in front of" : "behind"} the dummy in {snapshot.stance} stance with {snapshot.rage} rage.</p>}
              <p className="font-medium">{pull}</p>
              <p className="text-muted-foreground text-xs">
                Solo practice. Target health follows time. {markers ? `${markers} timing marker${markers === 1 ? "" : "s"}.` : "No boss events."}
                {canEdit && ` ${effects} simulated.`}
              </p>
            </div>
            <Separator />
            {canEdit ? <Estimate preview={preview} /> :
              <Alert variant="warning"><AlertTitle className="line-clamp-none">Stand-in engine. Damage, timing and advice are illustrative.</AlertTitle></Alert>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={() => app.start("manual")}>
                Start practice <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => app.start("autopilot")}>
                <PlayIcon data-icon="inline-start" aria-hidden />Watch the scripted rotation
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => edit("Character")} disabled={!canEdit}>
                <Settings2Icon data-icon="inline-start" aria-hidden />Setup
              </Button>
              {canEdit && <Button type="button" size="sm" variant="outline" onClick={() => edit("Gear")}>Review gear</Button>}
              {canEdit && <Button type="button" size="sm" variant="outline" onClick={() => edit("Encounter")}>Encounter</Button>}
            </div>
          </FramePanel>
        </Frame>
      </section>
      <div className="bg-background flex min-w-0 flex-col gap-6 px-[5vw] py-4">
        {canEdit && <PracticeControls app={app} opening={opening} />}
        {app.warnings.filter((warning) => warning !== plan?.warning && !notes.gaps.some((note) => note.text === warning)).map((warning) => (
          <Alert variant="warning" key={warning}><AlertTitle className="line-clamp-none">{warning}</AlertTitle></Alert>
        ))}
        {canEdit && <Frame spacing="default">
          <FramePanel className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-base font-semibold tracking-tight">Session setup</h2>
              <p className="text-muted-foreground text-xs">
                {savedBinds} saved bindings, {move.confirmed.length} confirmed movement keys and {assigned} macro slots. Engine {setup.engineVersion}.
                {preview.accepted && ` Reference seed ${preview.accepted.seed}.`}
              </p>
            </div>
            {settings.map(([tab, detail]) => (
              <div key={tab} className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" size="sm" className="w-40 justify-start" disabled={!canEdit} onClick={() => edit(tab)}>
                  {tab}<ArrowRightIcon data-icon="inline-end" aria-hidden />
                </Button>
                <span className="text-muted-foreground wrap-anywhere">{detail}</span>
              </div>
            ))}
          </FramePanel>
        </Frame>}
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <PracticeNotes title="Assumptions" items={notes.assumptions} edit={canEdit ? edit : undefined} />
          <PracticeNotes title="Gaps" items={notes.gaps} edit={canEdit ? edit : undefined} />
        </div>
      </div>
    </main>
  );
}

export function Start({ app }: { app: App }) {
  const [tab, setTab] = useState<SetupTab | null>(() => app.setup.fields.length && app.returningFromResults ? "Character" : null);
  if (!tab) return <Yard app={app} edit={setTab} />;
  return (
    <Suspense fallback={<main className="bg-background"><Skeleton className="mx-auto h-full max-w-6xl" /></main>}>
      <Setup app={app} initialTab={tab} back={() => setTab(null)} />
    </Suspense>
  );
}
