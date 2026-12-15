import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import type { App } from "../controller";
import { slotNumber } from "../input/binds";
import { number } from "../screens/compare";
import { margin } from "./Stats";
import { keyName } from "./opening";
import { bagStatus } from "./stock";
import type { usePreview } from "./useSimulation";

type Props = { setup: App["setup"]; preview: ReturnType<typeof usePreview> };

export function Supplies({ setup, preview, compact }: Props & { compact?: boolean }) {
  const { source, current } = setup;
  const { draft, config } = current;
  const { issues, corrected, bar, dynamite, potion } = bagStatus(source, draft);
  const { hypothetical, loading, comparisonError, error } = preview;
  if (compact && !issues.length) return null;
  const stock = (name: string) => source.itemCounts?.[name] ?? "unknown";
  const key = source.binds.find((bind) => {
    const slot = slotNumber(bind.command, source.stancePages, current.snapshot.stance);
    return slot !== null && source.slots[slot]?.name === bar;
  });
  return (
    <Alert variant={issues.length ? "warning" : "default"} className="min-w-0">
      <AlertTitle className="line-clamp-none">
        {issues.length ? issues.join(" ") : "Consumable stock at capture"}
      </AlertTitle>
      {draft !== config && <AlertDescription className="tabular-nums" aria-live="polite">
        {error || (comparisonError && !hypothetical) ? "Hypothetical estimate unavailable." :
          loading || !hypothetical ? "Estimating the hypothetical potion…" :
          `Hypothetical with ${potion} · ${number(hypothetical.dps.mean, 1)} DPS (95% ±${number(margin(hypothetical), 1)}).`}
      </AlertDescription>}
      {!compact && (
        <AlertDescription>
          <span>
            {bar && `${key ? keyName(key.key) : "Unbound"} · ${bar} × ${stock(bar)}. `}
            {source.slots[27]?.name === "boom" && `Saved Dense Dynamite × ${stock("Dense Dynamite")}. `}
            {dynamite} × {stock(dynamite)}. Goblin Sapper Charge × {stock("Goblin Sapper Charge")}.
          </span>
          <span>These counts exclude the bank. Enabling an empty item supplies it for practice. Food, stones and stat effects are simulated.</span>
        </AlertDescription>
      )}
      {issues.length > 0 && (
        <AlertAction>
          <Button type="button" size="sm" variant="outline" onClick={() => preview.change({ ...draft, consumables: corrected })}>
            Match bags
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}
