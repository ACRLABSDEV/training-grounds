import { useMemo, useState } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import {
  DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Frame, FramePanel } from "@/components/reui/frame";
import { FieldError } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import type { GearEntry, TrainerConfig } from "../../../contracts/engine";
import type { ProfileGearItem } from "../../../contracts/profile";
import { enchantFits, enchantsFor, originFor, type GearCatalog } from "./catalog";
import { editGear, slots } from "./config";
import { itemStats } from "./Sheet";
import { ItemPicker } from "./ItemPicker";
import { Retry } from "./Retry";
import type { useCatalog } from "./useSimulation";

type Row = GearEntry & {
  name: string;
  origin: string;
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
    cell: ({ row }) => <span className="text-muted-foreground text-xs">{row.original.origin}</span>,
    meta: { skeleton: <Skeleton className="h-4 w-24" /> },
  },
];

type GearProps = ReturnType<typeof useCatalog> & {
  profileGear: ProfileGearItem[];
  config: TrainerConfig;
  change: (next: TrainerConfig) => boolean | void;
  rejection?: { config: TrainerConfig; message: string };
};

export function Gear({ catalog, error, retry, profileGear, config, change, rejection }: GearProps) {
  const [removed, setRemoved] = useState<{ slot: string; gear: GearEntry[]; message: string }>();
  const data = useMemo<Row[]>(() => {
    if (!catalog) return [];
    return Object.keys(slots).map((slot) => {
      const entry = config.gear.find((piece) => piece.slot === slot);
      const attempted = rejection?.config.gear.find((piece) => piece.slot === slot);
      const id = entry?.id ?? 0;
      const item = catalog.items.find((item) => item.id === id);
      return {
        slot,
        id,
        enchant: entry?.enchant ?? 0,
        name: id ? item?.name ?? `Item ${id}` : "Choose item",
        stats: item ? itemStats(item) : "—",
        origin: id ? originFor(profileGear, slot, id) : "—",
        options: enchantsFor(catalog, slot, item),
        removed: removed?.slot === slot && config.gear === removed.gear ? removed.message : undefined,
        issue: attempted?.id !== entry?.id || attempted?.enchant !== entry?.enchant ? rejection?.message : undefined,
      };
    });
  }, [catalog, config.gear, profileGear, rejection, removed]);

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
        base: "min-w-[960px]",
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
