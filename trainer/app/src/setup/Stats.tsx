import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { Expectation } from "../../../contracts/engine";
import { number } from "../screens/compare";
import { Retry } from "./Retry";

export function margin(value: Expectation) {
  return 1.96 * value.dps.sd / Math.sqrt(value.iterations);
}

export function compare(current: Expectation, reference: Expectation) {
  const delta = current.dps.mean - reference.dps.mean;
  const noise = Math.hypot(margin(current), margin(reference));
  const trend = Math.abs(delta) <= noise ? "within noise" : delta > 0 ? "gain" : "loss";
  return { delta, noise, trend };
}

type Props = {
  accepted?: Expectation;
  previous?: Expectation;
  baseline?: Expectation;
  loading: boolean;
  pendingPrevious?: boolean;
  pendingBaseline?: boolean;
  pendingHypothetical?: boolean;
  practicePotion?: string;
  comparisonError?: string;
  editing?: boolean;
  error?: string;
  retry: () => void;
};

export function ExpectationStrip({ loading, accepted, previous, baseline, error, retry,
  pendingPrevious, pendingBaseline, pendingHypothetical, practicePotion, editing, comparisonError }: Props) {
  const dps = accepted?.dps;
  const cards = [
    { title: ((editing || error) && dps ? "Last valid DPS" : "Expected DPS") + (practicePotion ? " · " + practicePotion : ""), reference: undefined },
    { title: "Since previous edit", reference: previous, pending: pendingPrevious },
    { title: "From practice defaults", reference: baseline, pending: pendingBaseline },
  ];
  return (
    <footer className="flex flex-col gap-2" aria-live="polite" aria-busy={loading || (!error && !comparisonError && (pendingPrevious || pendingBaseline || pendingHypothetical))}>
      {error && <Retry title="Couldn’t simulate setup" error={error} retry={retry} />}
      {!error && comparisonError && <Retry title="Couldn’t compare setups" error={comparisonError} retry={retry} />}
      <div className="grid grid-cols-[repeat(3,minmax(15rem,1fr))] gap-3 overflow-x-auto">
        {cards.map(({ title, reference, pending }, index) => {
          const busy = loading || (!error && !comparisonError && pending);
          const diff = reference && accepted && compare(accepted, reference);
          const value = index === 0 ? dps?.mean : diff && Math.abs(diff.delta) < 0.05 ? 0 : diff?.delta;
          return (
            <Frame key={title} spacing="sm">
              <FramePanel className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-muted-foreground text-sm font-medium">{title}</h3>
                  {index === 0 && <span className="text-muted-foreground text-xs">{busy ? "Simulating…" : accepted && `${number(accepted.iterations)} fights`}</span>}
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2.5">
                    {busy ? <Skeleton className="h-8 w-32" /> : (
                      <span className="text-foreground text-2xl font-medium tracking-tight tabular-nums">
                        {value === undefined ? "—" : `${index && value > 0 ? "+" : ""}${number(value, 1)}`}
                      </span>
                    )}
                    {!busy && diff && (
                      <Badge variant={diff.trend === "within noise" ? "outline" : diff.trend === "gain" ? "success-light" : "destructive-light"}>
                        {diff.trend === "gain" && <ArrowUpIcon aria-hidden />}
                        {diff.trend === "loss" && <ArrowDownIcon aria-hidden />}
                        {diff.trend}
                      </Badge>
                    )}
                    {!busy && index === 0 && accepted && <Badge variant="outline">95% ±{number(margin(accepted), 1)} DPS</Badge>}
                  </div>
                  <Separator />
                  <div className="text-muted-foreground text-xs tabular-nums">
                    {busy ? <Skeleton className="h-4 w-48" /> : index === 0 && dps ? (
                      <>10th–90th percentile <span className="text-foreground font-medium">{number(dps.p10, 1)} – {number(dps.p90, 1)}</span></>
                    ) : diff && reference ? (
                      <>From <span className="text-foreground font-medium">{number(reference.dps.mean, 1)} DPS</span> · 95% noise ±{number(diff.noise, 1)}</>
                    ) : pending && comparisonError ? "Comparison unavailable" : !accepted && error ? "Waiting for a valid estimate" : index === 1 ? "Make an edit to compare" : "No estimate yet"}
                  </div>
                </div>
              </FramePanel>
            </Frame>
          );
        })}
      </div>
    </footer>
  );
}
