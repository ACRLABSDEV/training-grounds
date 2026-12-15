import { useState, type ReactNode } from "react";
import { Badge } from "@/components/reui/badge";
import {
  Frame, FrameHeader, FramePanel, FrameTitle, FrameDescription,
} from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Finding } from "../../../contracts/engine";
import { estimate, type Mark } from "./coaching";
import { gainNote, headline, instruction, response } from "../rehearsal/cues";
import {
  keyLabel, missedCooldown, number, rangeLabel, openerSteps, personalCheck,
} from "./compare";
import { markTitle } from "./ResultsTimeline";

function TestResult({ finding: f }: { finding: Finding }) {
  const check = personalCheck(f);
  if (f.evidence.habit === "repeat" && !check)
    return <span className="text-xs text-muted-foreground">Timing practice</span>;
  if (!check || check.mean <= 2 * check.error)
    return <span className="text-xs text-muted-foreground">{gainNote(f)}</span>;
  const e = f.evidence;
  const what = e.habit === "gap" ? (f.spans?.length === 1 ? "Filling the pause" : "Filling all pauses")
    : e.habit === "late" ? "Pressing earlier"
    : e.habit === "repeat" ? "One queue per swing"
    : e.habit === "missing" || e.habit === "rotation" ? "Across all missed chances"
    : f.id === "movement.range" ? (e.stoppedAt != null ? "Taking one more step" : "Staying in melee")
    : f.id === "opener" ? "Using the full opener" : "Changing this press";
  const gain = (n: number) => number(n, n < 1 ? 1 : 0);
  return (
    <div className="flex flex-col items-start gap-1 text-xs">
      <Badge variant="success-light">About +{gain(check.mean)} DPS</Badge>
      <span>{what}</span>
      <span className="text-muted-foreground">
        Estimated gain {gain(check.mean - 2 * check.error)}–{gain(check.mean + 2 * check.error)} DPS
      </span>
    </div>
  );
}

function strategy(f: Finding) {
  const e = f.evidence;
  const command = e.command;
  const name = e.ability ?? String(e.trial).match(/^Skip (.+?) (?:for the whole fight|from each)/)?.[1];
  const span = f.spans?.[0];
  if (f.id.includes("no_input.") || command === "pause") {
    const bounds = String(e.trial).match(/from ([\d.]+) to ([\d.]+) s/);
    const when = bounds ? number(Number(bounds[1]), 1) + "–" + number(Number(bounds[2]), 1) + " s"
      : span && rangeLabel(span);
    return "Keep attacking" + (when ? " at " + when : " through the pause");
  }
  if (f.id === "starved") return "Save rage before queuing Heroic Strike";
  if (f.id === "opener") return "Prepare before the pull";
  if (e.scriptSamples) return "Include " + name + " in the rotation";
  if (f.id.startsWith("stance.")) return "Return to Berserker Stance after the attack";
  if (f.id === "movement.facing") return "Face the target while moving";
  if (command === "priority" || String(e.trial).startsWith("Give Bloodthirst"))
    return "Use Whirlwind before Bloodthirst";
  return name ? "Use " + name + (String(e.trial).includes("whole fight") ? " throughout the fight" : " when ready")
    : "Follow the standard rotation";
}

function scriptTest(f: Finding) {
  const e = f.evidence;
  if (Number(e.scriptSamples) > 1 && typeof e.scriptGain === "number" && typeof e.scriptError === "number") {
    return { effect: e.scriptGain, standardError: e.scriptError, clear: e.scriptGain > 2 * e.scriptError };
  }
  return estimate(f);
}

export function StrategyTests({ findings, loading }: { findings: Finding[]; loading: boolean }) {
  const [all, showAll] = useState(false);
  const tests = findings.filter(scriptTest).sort(
    (a, b) => Math.abs(scriptTest(b)!.effect) - Math.abs(scriptTest(a)!.effect),
  );
  const pending = loading && findings.some((f) => f.evidence.pending === 1 && f.evidence.method !== "recorded");
  if (!tests.length && !pending) return null;
  return (
    <Frame spacing="default" stacked>
      <FrameHeader>
        <div className="flex flex-wrap items-center gap-2">
          <FrameTitle>Whole-fight script tests</FrameTitle>
          {tests.length > 3 && (
            <Button type="button" size="sm" variant="ghost" aria-expanded={all} onClick={() => showAll(!all)}>
              {all ? "Show top 3" : "Show all " + tests.length + " comparisons"}
            </Button>
          )}
        </div>
        <FrameDescription>Two scripts play the full fight. These comparisons cannot predict your gain.</FrameDescription>
      </FrameHeader>
      {pending && !tests.length ? (
        <FramePanel className="flex flex-col gap-2">
          <span role="status" className="text-xs text-muted-foreground">Testing script changes…</span>
          <Skeleton className="h-4 w-48" />
        </FramePanel>
      ) : tests.slice(0, all ? undefined : 3).map((f) => {
        const { effect, standardError, clear } = scriptTest(f)!;
        const lower = effect < -2 * standardError;
        const digits = standardError < 0.05 ? 3 : 1;
        return (
          <FramePanel key={f.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{strategy(f)}</span>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span>{clear ? "The script gained" : lower ? "The script lost" : "No clear difference"}</span>
              <Badge variant={clear ? "success-light" : lower ? "warning-light" : "outline"}>
                {number(Math.abs(effect), digits)} ± {number(standardError, digits)} DPS
              </Badge>
            </div>
          </FramePanel>
        );
      })}
    </Frame>
  );
}

function observation(f: Finding) {
  const e = f.evidence;
  if (e.habit === "potion") {
    if (e.flaskAt == null) return "You didn’t drink a potion. The script uses it at low rage.";
    return "Flask at " + number(Number(e.flaskAt), 2) + " s · 60 s potion lockout" +
      (e.deniedAt != null ? " · denied at " + number(Number(e.deniedAt), 2) + " s" : "") +
      (e.wishAt != null ? ". Death Wish cast at " + number(Number(e.wishAt), 2) + " s." : "");
  }
  if (e.command === "heroic_strike" && e.habit === "missing")
    return "Replaces your next main-hand swing" + (Number(e.wasted) > 0 ? " · " + number(Number(e.wasted), 1) + " rage lost at the cap" : "");
  if (e.habit === "repeat" && e.main) return e.yourCasts + (e.yourCasts === 1 ? " cast" : " casts") +
    " · about " + number(Number(e.expectedCasts)) + " for the script · " + e.openings + " usable openings";
  if (e.habit === "repeat") return e.presses ? e.denied + " of " + e.presses + " presses denied" : e.denied + " presses denied";
  if (f.id === "stance.rage") return "No Rend or Overpower after switching";
  if (e.habit === "gap") return e.ability ? "Start with " + e.ability + " · " + number(Number(e.seconds), 1) + " s to practise" : "No suggested attack was ready";
  if (e.lateCasts) return "Ready at " + number(Number(e.correctionAt), 2) + " s · pressed at " +
    number(Number(e.originalAt), 2) + " s";
  if (f.id === "rage" && Number(e.wasted) > 0) return number(Number(e.wasted), 1) + " rage lost at the cap";
  if (e.stoppedAt != null) return "Stopped at " + number(Number(e.distance), 1) + " yd for " +
    number((f.spans?.[0].end ?? 0) - Number(e.stoppedAt), 1) + " s";
  if (f.id === "movement.range") return "Auto attacks stopped while you were away";
  if (e.emptyPrep) return "You walked in without preparing";
  if (f.id === "opener" && e.missing) return "Skipped " + e.missing;
  if (missedCooldown(f)) return "No casts this fight";
  if (e.yourCasts != null && e.expectedCasts != null)
    return (e.yourCasts === 1 ? "You cast it once." : e.yourCasts === 0 ? "You didn’t use it." : "You cast it " + e.yourCasts + " times.") +
      " The script averages about " + number(Number(e.expectedCasts)) + ".";
  return;
}

type RowProps = {
  loading: boolean;
  lastDrill?: string;
  checked?: number;
  keys: Map<string, string>;
  select: (mark: Mark) => void;
  selected?: Mark;
  timing?: Map<string, number>;
  rehearsal?: (finding: Finding, first: boolean) => ReactNode;
};

function PracticeRow({
  finding: f, rank, select, selected, keys, timing, rehearsal,
}: RowProps & { finding: Finding; rank?: number }) {
  const [expanded, setExpanded] = useState(false);
  const spans = f.spans ?? [];
  const { key, command } = f.evidence;
  const opener = openerSteps(f);
  const timed = f.evidence.correction !== "prep" && timing && opener.every((name) => timing.has(name));
  const missing = key === "Unbound";
  const noOpening = f.evidence.habit === "missing" && !spans.some((s) => s.firstReady != null);
  const fact = noOpening ? "No usable opening on this pull." : observation(f);
  const answer = response(spans[0]?.answer);
  const at = spans[0]?.firstReady;
  const timingTip = answer?.endsWith(" late") && at != null && key && command !== "heroic_strike" &&
    !f.evidence.prerequisite ? ". Press " + keyLabel(key) + " at " + number(at, 2) + " s." : "";
  return (
    <FramePanel className="grid min-w-0 grid-cols-1 items-center gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.85fr)_10rem] lg:gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {rank && <span className="text-xs text-muted-foreground">{String(rank).padStart(2, "0")}</span>}
          <h3 className="font-semibold tracking-tight">{headline(f)}</h3>
          {!!key && !missing && !noOpening && !opener.length && !f.evidence.reviewOnly && (
            <Badge variant="outline">
              {command === "face" || key === "Both mouse buttons" || key === "Wheel up" ? key : "Key " + keyLabel(key)}
            </Badge>
          )}
        </div>
        {!opener.length && (rank ? <p>{instruction(f)}</p>
          : missing ? <p>Bind {f.evidence.missingBinds ?? f.evidence.ability ?? f.evidence.firstMove} to practise.</p>
          : <p className="text-muted-foreground">{answer}{timingTip}</p>)}
        {opener.length > 0 && (
          <ol className="flex flex-wrap items-center gap-1">
            {opener.map((name, i) => (
              <li key={name} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden>→</span>}
                <Badge variant="outline">
                  {timed && number(timing.get(name)!, 2) + " s "}
                  {name} {keys.has(name) ? keyLabel(keys.get(name)!) : "Unbound"}
                </Badge>
              </li>
            ))}
          </ol>
        )}
        {opener.length > 0 && timed && <p className="text-xs text-muted-foreground">Times start when you enter the yard.</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-1 text-xs">
        {fact && <span className="font-medium">{fact}</span>}
        {f.evidence.wishAt != null && keys.has("Death Wish") && (
          <span>Press {keyLabel(keys.get("Death Wish")!)} for Death Wish on landing with enough rage.</span>
        )}
        {!noOpening && f.evidence.habit === "missing" && !f.evidence.main && f.evidence.advised === 0 &&
          <span className="text-muted-foreground">The trainer didn’t suggest this attack</span>}
        <div className="flex flex-wrap items-center gap-2">
          {spans.slice(0, expanded ? undefined : 1).map((span, i) => {
            const mark = { finding: f, span };
            return (
              <a key={i} href="#session-timeline" onClick={() => select(mark)}
                aria-label={markTitle(mark) + " at " + rangeLabel(span)}
                aria-current={selected?.span === span ? "location" : undefined}
                className="font-medium underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring">
                {opener.length ? "At pull" : f.id === "movement.range" ? "View walk" :
                  f.evidence.habit === "gap" ? number(span.start, 2) + "–" + number(span.end, 2) + " s" :
                  span.firstReady == null && f.evidence.habit === "missing" ? "Review fight" : rangeLabel(span)}
              </a>
            );
          })}
          {spans.length > 1 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
              {expanded ? "Show less" : "Show " + (spans.length - 1) + (spans.length === 2 ? " more moment" : " more moments")}
            </Button>
          )}
        </div>
      </div>
      {rank && <TestResult finding={f} />}
      {rank && rehearsal?.(f, rank === 1)}
    </FramePanel>
  );
}

export function Practice({
  findings, unbound, review, showReview, ...props
}: RowProps & { findings: Finding[]; unbound?: boolean; review?: boolean; showReview?: boolean }) {
  const [open, setOpen] = useState(() => !review && !unbound && !!props.lastDrill &&
    findings.slice(3).some((f) => props.lastDrill!.startsWith(f.id + "/")));
  if (props.loading) {
    if (review || unbound) return null;
    return (
      <Frame spacing="default" stacked>
        <FrameHeader>
          <FrameTitle>Practice next</FrameTitle>
          <FrameDescription role="status">
            Checking your inputs… {props.checked ? props.checked + " changes checked." : ""}
          </FrameDescription>
        </FrameHeader>
        {Array.from({ length: Math.min(3, Math.max(1, findings.length)) }, (_, i) => (
          <FramePanel key={i} className="flex flex-col gap-2" aria-hidden>
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-2/5" />
          </FramePanel>
        ))}
      </Frame>
    );
  }
  if (!findings.length && !showReview) return null;
  const limit = review ? (showReview ? 3 : 0) : unbound ? findings.length : 3;
  const rest = findings.length - limit;
  return (
    <Frame spacing="default" stacked>
      <FrameHeader>
        <div className="flex flex-wrap items-center gap-2">
          <FrameTitle>{unbound ? "Missing key bindings" : review && !showReview ? "Other moments reviewed" : "Practice next"}</FrameTitle>
          {rest > 0 && (
            <Button type="button" size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
              {review ? open ? "Hide details" : "Show details (" + rest + ")"
                : open ? "Show top 3" : "Show " + rest + " more"}
            </Button>
          )}
          {review && showReview && <span className="text-xs text-muted-foreground">{findings.length ? "No clear gain here. Pick a time to review." : "No clear fix. Repeat the pull to check your consistency."}</span>}
          {!unbound && !review && <span role="status" className="text-xs text-muted-foreground">
            Pick a time to review. Gains can overlap.
          </span>}
        </div>
      </FrameHeader>
      {findings.slice(0, open ? undefined : limit).map((f, i) => (
        <PracticeRow key={f.id} {...props} finding={f} rank={unbound || review ? undefined : i + 1} />
      ))}
    </Frame>
  );
}
