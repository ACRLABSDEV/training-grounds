import { useMemo, useState } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import {
  DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import type { GearEntry, TrainerConfig } from "../../../contracts/engine";
import type { Profile, ProfileGearItem } from "../../../contracts/profile";
import { changedSlots, enchantFits, enchantsFor, originFor, type GearCatalog } from "./catalog";
import { editGear, practiceGear, slots, withGear } from "./config";
import { profileStatus } from "./profileStatus";
import { earlierFuryCapture, furyCapture, worldBuffs } from "./evidence";
import { itemStats } from "./Sheet";
import { ItemPicker } from "./ItemPicker";
import { Retry } from "./Retry";
import type { useCatalog, usePreview } from "./useSimulation";
import type { App } from "../controller";

type Row = GearEntry & {
  name: string;
  origin: string;
  worn: string;
  stats: string;
  issue?: string;
  removed?: string;
  options: ReturnType<typeof enchantsFor>;
};
type GearMeta = { catalog: GearCatalog; update: (entry: GearEntry) => void };

const columns: ColumnDef<DataGridFeatures, Row>[] = [
  {
    accessorKey: "slot",
    header: "Slot",
    size: 108,
    cell: ({ row }) => <span className="font-medium">{slots[row.original.slot]}</span>,
    meta: { skeleton: <Skeleton className="h-4 w-16" /> },
  },
  {
    accessorKey: "name",
    header: "Item",
    size: 245,
    cell: ({ row, table }) => {
      const { catalog, update } = table.options.meta as GearMeta;
      const { slot, name, id, enchant, issue } = row.original;
      return (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <ItemPicker
            catalog={catalog}
            slot={slot}
            id={id}
            name={name}
            choose={(next) => update({ slot, id: next, enchant })}
          />
          {issue && <FieldError className="text-xs whitespace-normal">{issue}</FieldError>}
        </div>
      );
    },
    meta: { skeleton: <Skeleton className="h-7 w-40" /> },
  },
  {
    accessorKey: "stats",
    header: "Item stats",
    size: 262,
    cell: ({ row }) => <span className="text-muted-foreground text-xs whitespace-normal tabular-nums">{row.original.stats}</span>,
    meta: { skeleton: <Skeleton className="h-4 w-36" /> },
  },
  {
    accessorKey: "enchant",
    header: "Enchant",
    size: 260,
    cell: ({ row, table }) => {
      const { update } = table.options.meta as GearMeta;
      const { slot, id, enchant, options, removed } = row.original;
      if (!id || !options.length) return <span className="text-muted-foreground whitespace-normal">{removed ?? "—"}</span>;
      const choices = [{ value: 0, label: "None", effect: "" }, ...options];
      const current = choices.find((option) => option.value === enchant);
      return (
        <div className="flex min-w-0 flex-col gap-1">
          <Select
            key={id}
            items={choices}
            value={enchant}
            onValueChange={(next) => { if (next !== null) update({ slot, id, enchant: next }); }}
          >
            <SelectTrigger size="sm" className="w-full" aria-label={`${slots[slot]} enchant`}
              aria-describedby={current?.effect || removed ? slot + "-enchant" : undefined}>
              <SelectValue className="min-w-0">
                <span className="truncate" title={current?.label}>{current?.label ?? `Enchant ${enchant}`}</span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-max max-w-[90vw]">
              <SelectGroup>
                {choices.map(({ value, label, effect }) => (
                  <SelectItem key={value} value={value}>
                    <span className="flex max-w-[75vw] flex-col whitespace-normal">
                      {label}
                      {effect && <span className="text-muted-foreground text-xs tabular-nums">{effect}</span>}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {(current?.effect || removed) && (
            <span id={slot + "-enchant"} role="status" className="text-muted-foreground text-xs whitespace-normal tabular-nums">
              {current?.effect || removed}
            </span>
          )}
        </div>
      );
    },
    meta: { skeleton: <Skeleton className="h-7 w-full" /> },
  },
  {
    accessorKey: "origin",
    header: "Source",
    size: 155,
    cell: ({ row }) => <span className="text-muted-foreground text-xs whitespace-normal">{row.original.origin}</span>,
    meta: { skeleton: <Skeleton className="h-4 w-24" /> },
  },
  {
    accessorKey: "worn",
    header: "Worn at capture",
    size: 190,
    cell: ({ row }) => <span className="text-muted-foreground text-xs whitespace-normal">{row.original.worn}</span>,
    meta: { skeleton: <Skeleton className="h-4 w-24" /> },
  },
];

type GearProps = ReturnType<typeof useCatalog> & {
  profileGear: ProfileGearItem[];
  worn?: ProfileGearItem[];
  previous?: Profile["gear"]["previous"];
  config: TrainerConfig;
  change: (next: TrainerConfig) => boolean | void;
  rejection?: { config: TrainerConfig; message: string };
};

export function Gear({ catalog, error, retry, profileGear, worn, previous, config, change, rejection }: GearProps) {
  const [removed, setRemoved] = useState<{ slot: string; gear: GearEntry[]; message: string }>();
  const data = useMemo<Row[]>(() => {
    if (!catalog) return [];
    const weapons = ["mainHand", "offHand"];
    return [...weapons, ...Object.keys(slots).filter((slot) => !weapons.includes(slot))].map((slot) => {
      const entry = config.gear.find((piece) => piece.slot === slot);
      const attempted = rejection?.config.gear.find((piece) => piece.slot === slot);
      const id = entry?.id ?? 0;
      const item = catalog.items.find((item) => item.id === id);
      const captured = worn?.find((piece) => piece.slot === slot);
      const source = profileGear.find((piece) => piece.slot === slot && piece.id === id);
      const earlier = previous?.worn.find((piece) => piece.slot === slot && piece.id === id);
      const origin = !source && captured?.id === id ? "Worn at capture" :
        !source && earlier && previous ? "Worn at " + previous.capturedAt.slice(-8) : originFor(profileGear, slot, id);
      const original = source ?? earlier;
      const changedEnchant = original && entry && original.enchant !== entry.enchant;
      return {
        slot,
        id,
        enchant: entry?.enchant ?? 0,
        name: id ? item?.name ?? `Item ${id}` : "Choose item",
        stats: item ? itemStats(item) : "—",
        origin: !id ? "—" : origin + (changedEnchant ? " (custom enchant)" : ""),
        worn: !worn ? "Unknown" : !captured ? "Empty" : captured.id !== id ? captured.name :
          captured.enchant === entry?.enchant ? "Same item and enchant" :
            "Same item, " + (catalog.enchants.find(({ id }) => id === captured.enchant)?.name ?? "no enchant"),
        options: enchantsFor(catalog, slot, item),
        removed: removed?.slot === slot && config.gear === removed.gear ? removed.message : undefined,
        issue: attempted?.id !== entry?.id || attempted?.enchant !== entry?.enchant ? rejection?.message : undefined,
      };
    });
  }, [catalog, config.gear, profileGear, worn, previous, rejection, removed]);

  function update(entry: GearEntry) {
    if (catalog && entry.id && !enchantFits(catalog, entry.slot, entry.id, entry.enchant)) {
      const next = editGear(config, { ...entry, enchant: 0 });
      if (change(next) !== false) {
        const name = catalog.enchants.find((e) => e.id === entry.enchant)?.name ?? "The previous enchant";
        setRemoved({ slot: entry.slot, gear: next.gear, message: `${name} was removed because it doesn’t fit this item.` });
      }
    } else change(editGear(config, entry));
  }

  const table = useTable({
    features: dataGridFeatures,
    manualPagination: true,
    autoResetPageIndex: false,
    initialState: { pagination: { pageIndex: 0, pageSize: Object.keys(slots).length } },
    data,
    columns,
    getRowId: (row) => row.slot,
    meta: { catalog, update },
  });
  return (
    <DataGrid
      table={table}
      recordCount={data.length}
      isLoading={!catalog && !error}
      loadingMode="skeleton"
      emptyMessage={error && <Retry title="Catalog unavailable" error={error} retry={retry} />}
      tableLayout={{
        dense: true,
        rowBorder: true,
        columnsVisibility: false,
        columnsResizable: false,
        columnsMovable: false,
        width: "fixed",
      }}
      tableClassNames={{
        base: "min-w-[1180px]",
        edgeCell: "first:ps-3 last:pe-3 lg:first:ps-4 lg:last:pe-4",
      }}
    >
      <Frame spacing="sm">
        <FramePanel className="p-0">
          {!catalog && !error && <span className="sr-only" role="status">Loading gear catalog</span>}
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        </FramePanel>
      </Frame>
    </DataGrid>
  );
}

export function GearReview({ setup, preview }: {
  setup: App["setup"]; preview: Pick<ReturnType<typeof usePreview>, "change" | "rejection" | "error">;
}) {
  const { draft: config, reviewed, snapshot } = setup.current;
  const { gear, capturedAt } = setup.source;
  const { worn, previous, differences, gearLabel, spec, wasFury } = profileStatus(setup);
  const proposed = gear.planned ?? (wasFury ? undefined : gear.trainer);
  const plan = proposed && practiceGear(proposed);
  const changes = plan && changedSlots(plan, config.gear, Object.keys(slots));
  const compared = plan && changedSlots(gear.worn, plan, Object.keys(slots));
  const prior = gear.previous;
  const count = (n: number) => n === 1 ? "1 slot differs" : n + " slots differ";
  const has = (slot: string, id: number, enchant?: number) =>
    config.gear.some((g) => g.slot === slot && g.id === id && (enchant === undefined || g.enchant === enchant));
  const speedCheck = has("mainHand", 22384) && has("offHand", 19103) && snapshot.swing.off;
  const rapidity = config.gear.filter((g) => g.enchant === 2543).length;
  return (
    <Alert variant={worn || reviewed || previous ? "default" : "warning"}>
      <AlertTitle className="line-clamp-none">
        {gearLabel}. {worn ? `Items and enchants match the ${capturedAt} snapshot.` :
          `${count(differences.length)} from the ${spec} snapshot (${capturedAt}).`}
      </AlertTitle>
      <AlertDescription>
        {!wasFury && "No Fury set was captured. "}
        {compared && <span>
          Earlier Fury plan · {count(compared.length)} from the worn set. Switching gear preserves your other settings.
        </span>}
        {speedCheck && (
          <span className="tabular-nums">
            This setup has {rapidity} Arcanum{rapidity === 1 ? "" : "s"} of Rapidity. Initial swings are{" "}
            {snapshot.swing.main.total.toFixed(3)} / {speedCheck.total.toFixed(3)} s.
          </span>
        )}
        {speedCheck && [earlierFuryCapture, furyCapture].includes(capturedAt) && <>
          <span className="tabular-nums">
            Dec 13 · You confirmed Persuader, Frostbite and both Arcanums for all five pulls. Logged swings fit about
            2.80 / 2.70 s. The model predicts 2.745 / 2.647 s before buffs. Buffs on those pulls and the cause of the difference remain unknown.
          </span>
          <span className="tabular-nums">
            Dec 14, 20:04:23 · The Fury sheet shows both Arcanums, 2.01% gear haste, 17.31% melee haste and
            2.39 / 2.30 s swings. {worldBuffs}
          </span>
        </>}
      </AlertDescription>
      <AlertAction className="max-w-80 flex-wrap">
        {!worn && gear.worn.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => preview.change(withGear(config, gear.worn))}>
            Use worn gear
          </Button>
        )}
        {prior && !previous && (
          <Button type="button" size="sm" variant="outline" onClick={() => preview.change(withGear(config, prior.worn))}>
            Use {prior.capturedAt.slice(-8)} gear
          </Button>
        )}
        {plan && !!changes?.length && (
          <Button type="button" size="sm" variant="outline" onClick={() => preview.change({ ...config, gear: plan })}>
            Use planned gear
          </Button>
        )}
        {!worn && !previous && <Button type="button" size="sm" variant="outline" disabled={!!preview.rejection || !!preview.error}
          onClick={() => preview.change(config, false, !reviewed)}>
          {reviewed ? "Clear review" : "Mark reviewed"}
        </Button>}
      </AlertAction>
    </Alert>
  );
}
