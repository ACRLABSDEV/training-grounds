import { useState } from "react";
import type { Finding } from "../../../contracts/engine";
import { personalCheck } from "./compare";
import { routeLabel } from "./compareHistory";
import { Badge } from "@/components/reui/badge";
import {
  Frame,
  FramePanel,
  FrameHeader,
  FrameTitle,
  FrameDescription,
} from "@/components/reui/frame";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertTitle, AlertDescription } from "@/components/reui/alert";
import {
  contact,
  denialSummary,
  denialReason,
  historicalPassive,
  number,
  percent,
  signed,
  sameSeedChange,
  type Attempt,
} from "./compare";
import type { Report, ResultsApp } from "./coaching";
import { headline } from "../rehearsal/cues";
import { StrategyTests } from "./ResultsPractice";
import { RetryGoal } from "./ResultsRetry";
import type { setupSummary } from "../setup/summary";

type SetupSummary = ReturnType<typeof setupSummary>;

export function RecordedSetup({ settings }: { settings: SetupSummary }) {
  const details = [
    ["Buffs", settings.buffs],
    ["Debuffs", settings.debuffs],
    ["Consumables", settings.consumables],
  ] as const;
  return (
    <Frame spacing="sm" id="session-setup" tabIndex={-1}>
      <FrameHeader>
        <FrameTitle>Configured for this pull</FrameTitle>
        <FrameDescription>
          These settings describe the starting setup. Cooldown counts below show actual uses.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <dl className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {details.map(([title, items]) => (
            <div key={title}>
              <dt className="font-medium">{title}</dt>
              <dd className="text-xs text-muted-foreground">
                {items.join(" · ") || "None selected"}
              </dd>
            </div>
          ))}
        </dl>
        <Separator />
        <div className="flex flex-col gap-1">
          <span className="font-medium">Gear · {settings.gearLabel}</span>
          {settings.gearChanges.length > 0 && (
            <>
              <span className="text-xs text-muted-foreground">Changes from worn gear</span>
              <ul className="grid grid-cols-1 gap-x-4 text-xs lg:grid-cols-2">
                {settings.gearChanges.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </FramePanel>
    </Frame>
  );
}

export function Measurements({ report: r, findings }: { report: Report; findings: Finding[] }) {
  const { expectation: e, config: c, timeline } = r;
  const { p10, p90, sd } = e.dps;
  const matched = r.decisions.filter((d) => d.pressed === d.advised).length;
  const inputs = new Set([...(timeline?.prepPresses ?? []), ...r.presses, ...(timeline?.deniedAtRelease ?? [])]
    .map((p) => routeLabel(p)).filter(Boolean));
  const notes = findings.filter((f) => !f.spans?.length && f.detail &&
    !["agreement", "idle", "trainer.rage", "paired", "replay", "demo"].includes(f.id) &&
    !/^(script\.|denied\.|unbound-)/.test(f.id));
  const checks = findings.flatMap((f) => {
    const test = personalCheck(f);
    if (f.evidence.scriptSamples) return [<li key={f.id}>
      {f.evidence.ability} · {number(Number(f.evidence.scriptSamples))} pairs of full fights with and without the ability in the script.
    </li>];
    if (!test) return [];
    const name = f.evidence.habit === "gap" ? "Pauses" : f.evidence.ability ?? f.title;
    return [<li key={f.id}>
      <span className="font-medium">{name}</span> · {test.trial}{" "}
      {number(test.n)} paired replays, {number(test.applied)} accepted.{" "}
      {Number(f.evidence.changedInputs) > 0 && f.evidence.habit && <>
        {number(Number(f.evidence.changedInputs))} changed on the original pull,{" "}
        {number(Number(f.evidence.meanChanges), 1)} on average.{" "}
      </>}
      {f.evidence.yourCasts != null && f.evidence.expectedCasts != null && <>
        Casts · you {f.evidence.yourCasts}, script average {number(Number(f.evidence.expectedCasts), 2)}.{" "}
      </>}
      {signed(test.mean)} ± {number(test.error, 2)} DPS.
    </li>];
  });
  return (
    <Frame spacing="default" id="measurement-details" tabIndex={-1}>
      <FrameHeader><FrameTitle>Measurement details</FrameTitle></FrameHeader>
      <FramePanel className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold tracking-tight">The comparison</h3>
          <p>{number(e.iterations)} fights with this setup. Script 10th–90th percentile {number(p10, 1)} to {number(p90, 1)} DPS.
            {" "}95% margin on mean ±{number(1.96 * sd / Math.sqrt(e.iterations), 1)} DPS.</p>
          <p>Fight seed {r.seed} · Script seed {e.seed} · {number(Number(c.rotation.reaction) * 1000)} ms reaction.
            {" "}{c.race}, level {c.encounter.targetLevel} target, {number(c.encounter.targetArmor)} armor.</p>
          {r.mode === "manual" && !r.replay && (
            <p>Advisor agreement {percent(r.agreement)} ({matched}/{r.decisions.length} GCD casts).
              {" "}This compares the ability used with the recommendation at that instant.</p>
          )}
          {timeline?.samples.length ? <p>Rage before pull {number(timeline.samples[0].rage, 1)}.{" "}
            {c.session.autoPrepull ? "Automatic" : "Manual"} preparation. The script {c.rotation.prepull ? "prepares automatically" : "skips preparation"}.</p> : null}
          {notes.length > 0 && <>
            <h3 className="font-semibold tracking-tight">Other choices</h3>
            <ul className="flex flex-col gap-1 text-xs">
              {notes.map((f) => <li key={f.id}>{f.detail}</li>)}
            </ul>
          </>}
          {inputs.size > 0 && <>
            <h3 className="font-semibold tracking-tight">Recorded keys and slots</h3>
            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
              {[...inputs].map((name) => <li key={name}>{name}</li>)}
            </ul>
          </>}
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold tracking-tight">What the estimates mean</h3>
          <p>Each pair uses the same seed. One replay keeps your inputs. The other changes one habit.
            Later inputs can fail when timing or rage changes. Rejected changes count as zero.</p>
          <p>± shows one standard error. Gain ranges span two standard errors either side of the mean.
            A gain only gets a green badge when it exceeds twice that error.
            Changes can overlap, so don’t add the gains. Damage by source compares totals, without changing any inputs.</p>
          {checks.length > 0 && <ul className="flex flex-col gap-2 text-xs">{checks}</ul>}
          {findings.some((f) => f.evidence.method === "adaptive") && (
            <p>Whole-fight tests compare two scripts. Each test changes one rule.
              {" "}{number(Number(findings.find((f) => f.id === "paired")?.evidence.samples ?? 0))} paired fights per rule.</p>
          )}
          <p>Press within 0.75 s of Go for single attacks. Complete every step in order.
            A queued strike only counts once it goes off.</p>
          <p>Combat text uses white for main-hand swings, cyan for off-hand swings and yellow for abilities.
            A trailing ! marks a critical hit. OH means off hand, WF means Windfury, PROC means an item effect and +1 means an extra attack.</p>
        </div>
      </FramePanel>
    </Frame>
  );
}

export function Summary({
  report: r, replay, comparable, previous, keys, settings, findings = [], first, start, loading,
}: {
  report: Report;
  replay: boolean;
  comparable: boolean;
  previous?: Attempt;
  settings?: SetupSummary;
  keys: ReadonlyMap<string, string>;
  findings?: Finding[];
  first?: Finding;
  start?: ResultsApp["start"];
  loading?: boolean;
}) {
  const [details, show] = useState(false);
  const { expectation: e, tally: t } = r;
  const delta = t.dps - e.dps.mean;
  const manual = !replay && r.mode === "manual";
  const retry = manual && sameSeedChange(r, previous, keys);
  const { byReason, passive } = denialSummary(r);
  const denied = Object.values(byReason).reduce((a, b) => a + b, 0);
  const prepDenied = r.timeline?.prepPresses?.filter((p) => p.outcome === "denied" && !historicalPassive(p)).length ?? 0;
  const contactTime = contact(r.timeline, t.seconds);
  const approach = contactTime?.approach?.seconds ?? 0;
  const metrics = [
    [replay ? "Simulated DPS" : manual ? "Your DPS" : "Script DPS", number(t.dps, 1)],
    ["Script average", comparable ? number(e.dps.mean, 1) : "—"],
    ["DPS vs script", comparable ? signed(delta) : "—"],
    contactTime && !replay
      ? ["Melee contact after approach", percent(Math.min(1, contactTime.seconds / Math.max(0.001, t.seconds - approach)))]
      : ["Damage", number(t.damage)],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {replay && (
        <Alert variant="warning">
          <AlertTitle>Simulated combat</AlertTitle>
          <AlertDescription>
            Only mapped presses come from the log. Trainer dice determine damage, rage, dodges and
            denials. The replay cannot tell whether you died or had to stop. No player costs are assigned.
          </AlertDescription>
        </Alert>
      )}
      {!comparable && (
        <Alert variant="warning">
          <AlertTitle>Setup mismatch</AlertTitle>
          <AlertDescription>The simulator used different settings. Try again to compare a new session.</AlertDescription>
        </Alert>
      )}
      <Frame spacing="default">
        <FramePanel className="flex flex-col gap-3">
          <dl className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-4">
            {metrics.map(([title, value]) => (
              <div key={title} className="flex min-w-0 flex-col gap-1">
                <dt className="text-sm text-muted-foreground">{title}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-semibold tracking-tight">{value}</span>
                  {title === "DPS vs script" && comparable && manual && (
                    first ? <Badge variant="warning-light">{first.evidence.habit === "gap" ? "Keep attacking" : headline(first)}</Badge>
                      : delta > 0.05 ? <Badge variant="success-light">Above average</Badge> : null
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <Separator />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {manual && <span>
                In 8 of 10 fights the script scores {number(e.dps.p10)}–{number(e.dps.p90)} DPS.{" "}
                {delta < -0.05 ? "The checks can’t explain the whole gap. Luck and timing also affect damage."
                  : "Luck can move the score. Compare several pulls."}
              </span>}
              <span className="text-muted-foreground">{number(t.damage)} damage in {number(t.seconds, 1)} s</span>
              {manual && (r.presses.length || denied
                ? <span>{denied} denied {denied === 1 ? "press" : "presses"} in combat</span>
                : <span>No presses for {number(t.seconds, 1)} s</span>)}
              {manual && prepDenied > 0 && <a href="#session-timeline" className="underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring">
                {prepDenied} denied before the pull
              </a>}
              {!r.timeline && Object.entries(byReason).map(([reason, n]) =>
                <span key={reason}>{denialReason(reason)} × {n}</span>)}
              {passive.length > 0 && <span>Passive spells require no key. {passive.join(", ")}</span>}
              {!manual && !replay && <span>The script played this fight.</span>}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {settings && <a href="#session-setup" className="underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring">
                Buffs, debuffs, consumables and gear
              </a>}
              {comparable && <a href="#measurement-details" aria-expanded={details}
                onClick={(event) => { event.preventDefault(); show(!details); }}
                className="font-medium underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring">
                {details ? "Hide measurement details" : "How this was measured"}
              </a>}
            </div>
          </div>
        </FramePanel>
      </Frame>
      {details && <>
        <Measurements report={r} findings={findings} />
        <StrategyTests findings={findings} loading={!!loading} />
      </>}
      {retry && (
        <div role="status" className="flex flex-wrap items-center gap-2">
          {start && previous && <RetryGoal start={start} report={r} previous={previous} rows={findings} />}
          <span className="font-medium">Previous attempt</span>
          <span>{retry.before.toFixed(1)} → {retry.after.toFixed(1)} DPS</span>
          <Badge variant={retry.delta >= 0.05 ? "success-light" : retry.delta <= -0.05 ? "warning-light" : "outline"}>
            {signed(retry.delta)} DPS
          </Badge>
          {retry.uses.length > 0 && <span className="text-xs text-muted-foreground">
            Changed counts · {retry.uses.join(" · ")}
          </span>}
        </div>
      )}
    </div>
  );
}
