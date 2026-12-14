import { useMemo, useState } from "react";
import { useTable, type ColumnDef, type PaginationState, type SortingState } from "@tanstack/react-table";
import { FilterIcon, PencilIcon, SearchIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { DataGrid, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Filters } from "@/components/reui/filters/filters";
import { createFilterQuery, flattenFilterConditions } from "@/components/reui/filters/filters-query";
import type { FilterField, FilterQuery } from "@/components/reui/filters/filters-types";
import { Frame, FrameFooter, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import type { CatalogItem } from "../../../contracts/engine";
import { itemsFor, type GearCatalog } from "./catalog";
import { itemStats } from "./Sheet";
import { slots } from "./config";

type Picker = { id: number; choose: (id: number) => void };
type ItemsProps = Picker & { slot: string; catalog: GearCatalog };

const numeric = { headerClassName: "text-end [&>div]:justify-end", cellClassName: "text-end tabular-nums" };
const columns: ColumnDef<DataGridFeatures, CatalogItem>[] = [
  {
    accessorKey: "name",
    size: 270,
    header: ({ column }) => <DataGridColumnHeader title="Item" column={column} />,
    cell: ({ row }) => (
      <div className="flex flex-col gap-0.5 whitespace-normal">
        <span className="font-medium">{row.original.name}</span>
        <span className="text-muted-foreground text-xs tabular-nums">{itemStats(row.original)}</span>
      </div>
    ),
  },
  {
    accessorKey: "itemLevel",
    size: 100,
    header: ({ column }) => <DataGridColumnHeader title="Level" column={column} />,
    meta: numeric,
  },
  { accessorKey: "id", header: "Item ID", size: 86, meta: numeric },
  {
    id: "action",
    header: "",
    size: 102,
    meta: { cellClassName: "text-end" },
    cell: ({ row, table }) => {
      const { id, choose } = table.options.meta as Picker;
      const item = row.original;
      return id === item.id ? <Badge variant="success-light">Equipped</Badge> : (
        <Button type="button" size="sm" variant="ghost" aria-label={`Equip ${item.name}`} onClick={() => choose(item.id)}>
          Equip
        </Button>
      );
    },
  },
];

const filterFields: FilterField[] = [{
  id: "itemLevel", label: "Item level", type: "number",
  operators: [
    { value: "gte", label: "at least" },
    { value: "lte", label: "at most" },
    { value: "eq", label: "equals" },
  ],
}];

export function searchItems(items: CatalogItem[], search: string, query: FilterQuery) {
  const term = search.trim().toLowerCase();
  const filters = flattenFilterConditions(query);
  return items.filter((item) => {
    if (term && !item.name.toLowerCase().includes(term) && !String(item.id).includes(term)) return false;
    return filters.every(({ values, operator, negated }) => {
      if (values[0] == null || values[0] === "") return true;
      const n = Number(values[0]);
      const matches = operator === "gte" ? item.itemLevel >= n :
        operator === "lte" ? item.itemLevel <= n : item.itemLevel === n;
      return negated ? !matches : matches;
    });
  });
}

function ItemList({ slot, catalog, id, choose }: ItemsProps) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<FilterQuery>(() => createFilterQuery());
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 5 });
  const [sorting, setSorting] = useState<SortingState>([{ id: "itemLevel", desc: true }]);
  const items = useMemo(() => itemsFor(catalog, slot), [catalog, slot]);
  const data = useMemo(() => searchItems(items, search, query), [items, search, query]);
  const table = useTable({
    features: dataGridFeatures,
    data,
    columns,
    meta: { id, choose },
    getRowId: (item) => String(item.id),
    pageCount: Math.ceil(data.length / pagination.pageSize),
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  });

  function filter(text: string, next: FilterQuery) {
    setSearch(text);
    setQuery(next);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }

  return (
    <DataGrid
      table={table}
      recordCount={data.length}
      emptyMessage={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No matching items</EmptyTitle>
            <EmptyDescription>Try a different name or item level.</EmptyDescription>
          </EmptyHeader>
          <Button type="button" size="sm" onClick={() => filter("", createFilterQuery())}>Clear filters</Button>
        </Empty>
      }
      tableLayout={{ dense: true, width: "fixed", columnsVisibility: false }}
      tableClassNames={{
        base: "min-w-[560px]",
        edgeCell: "first:ps-(--frame-panel-header-px) last:pe-(--frame-panel-header-px)",
      }}
    >
      <Frame variant="default" spacing="sm" className="w-full min-w-0">
        <FramePanel className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-(--frame-panel-header-px) py-2.5">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupAddon align="inline-start"><SearchIcon aria-hidden /></InputGroupAddon>
              <InputGroupInput
                autoFocus
                value={search}
                onChange={(event) => filter(event.target.value, query)}
                placeholder="Search by name or item ID"
                aria-label="Search items"
              />
              {search && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-sm" aria-label="Clear search" onClick={() => filter("", query)}>
                    <XIcon aria-hidden />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <Filters
              query={query}
              fields={filterFields}
              onQueryChange={(next) => filter(search, next)}
              size="sm"
              trigger={<Button type="button" size="sm" variant="outline"><FilterIcon aria-hidden />Filters</Button>}
            />
          </div>
          <Separator />
          <DataGridScrollArea><DataGridTable /></DataGridScrollArea>
        </FramePanel>
        <FrameFooter><DataGridPagination sizes={[5, 10, 25]} moreLimit={3} /></FrameFooter>
      </Frame>
    </DataGrid>
  );
}

export function ItemPicker({ name, choose, ...props }: ItemsProps & { name: string }) {
  const [open, setOpen] = useState(false);
  const label = slots[props.slot];
  function select(id: number) {
    setOpen(false);
    choose(id);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button type="button" size="sm" variant="ghost" className="max-w-full" />}
        aria-label={`${label}, ${name}`}
      >
        <span className="truncate">{name}</span>
        <PencilIcon data-icon="inline-end" className="text-muted-foreground" aria-hidden />
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto font-sans sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choose item</DialogTitle>
          <DialogDescription>{label} equipment</DialogDescription>
        </DialogHeader>
        <ItemList {...props} choose={select} />
        {props.id > 0 && (
          <div className="flex justify-end">
            <Button type="button" size="sm" variant="outline" onClick={() => select(0)}>Remove item</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
