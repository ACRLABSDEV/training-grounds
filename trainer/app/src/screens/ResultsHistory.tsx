import { memo, useMemo, useState } from "react";
import { useTable, type ColumnDef, type PaginationState } from "@tanstack/react-table";
import { CornerDownRightIcon, SearchIcon, XIcon } from "lucide-react";
import {
  DataGrid,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable, DataGridTableRowExpand } from "@/components/reui/data-grid/data-grid-table";
import { Badge } from "@/components/reui/badge";
import {
  Frame,
  FrameHeader,
  FrameTitle,
  FrameDescription,
  FrameFooter,
  FramePanel,
} from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { number, rangeLabel } from "./compare";
import {
  type HistoryLine,
  type HistoryRow,
  type HistoryScope,
  buildHistory,
  routeLabel,
  inScope,
} from "./compareHistory";
import type { Report } from "./coaching";
import { markTitle } from "./ResultsTimeline";

function time(t: number) {
  return number(t, 3) + " s";
}

function EventDetail({ line }: { line: HistoryLine }) {
  const { event: e, label, parent, trigger } = line;
  const action =
    e.kind === "proc"
      ? "Proc"
      : e.kind === "release"
        ? "Release"
        : e.kind === "cast"
          ? "Cast"
          : undefined;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-16 text-xs text-muted-foreground">{time(e.t)}</span>
      {line.depth > 1 && <CornerDownRightIcon className="size-4 text-muted-foreground" aria-hidden />}
      {action && <span className="text-muted-foreground">{action}</span>}
      <span>{label}</span>
      {e.outcome && !(e.outcome === "hit" && /\bhit\b/i.test(label)) && (
        <span>{e.outcome.replaceAll("_", " ")}</span>
      )}
      {e.amount != null && <span className="font-semibold">{number(e.amount, 1)} damage</span>}
      {e.reason && <span>{line.reason}</span>}
      {e.kind === "cast" && e.rageBefore != null && e.rageAfter != null && (
        <span className="text-xs text-muted-foreground">
          {number(e.rageBefore, 1)} → {number(e.rageAfter, 1)} rage
        </span>
      )}
      {parent &&
        (e.kind === "proc" || line.depth > 2 || (e.kind === "damage" && line.depth === 1)) && (
          <span className="text-xs text-muted-foreground">from {parent}</span>
        )}
      {trigger && <span className="text-xs text-muted-foreground">triggered by {trigger}</span>}
    </div>
  );
}

function ActionDetail({ first, lines, press }: HistoryRow) {
  const started = first.kind === "press";
  const events = started ? lines.slice(1) : lines;
  return (
    <div className="flex flex-col gap-2 bg-muted/30 px-(--frame-panel-header-px) py-3 whitespace-normal">
      {started && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-xs text-muted-foreground">{time(first.t)}</span>
          <span className="font-medium">{lines[0].label}</span>
          <span>{first.outcome}</span>
          {first.reason && <span>{lines[0].reason}</span>}
          {first.rageBefore != null && (
            <span className="text-xs text-muted-foreground">{number(first.rageBefore, 1)} rage at press</span>
          )}
        </div>
      )}
      {press?.detail && <span className="text-xs text-muted-foreground">{press.detail}</span>}
      {events.map((line, i) => <EventDetail key={i} line={line} />)}
    </div>
  );
}

function ActionSummary({ first, lines }: HistoryRow) {
  const procs = lines.filter((l) => l.event.kind === "proc").length;
  const hits = lines.filter((l) => l.event.kind === "damage" && Number(l.event.amount) > 0).length;
  const denied = lines.find((l) => l.event.outcome === "denied");
  const failed = lines.filter((l) => l.event.kind === "damage" && l.event.amount === 0);
  return (
    <div className="flex flex-wrap items-center gap-2 whitespace-normal">
      <span className="font-medium">{lines[0].label}</span>
      {denied ? (
        <Badge variant="warning-light">
          {first === denied.event ? "Denied" : "Denied at release"}
        </Badge>
      ) : first.kind === "press" && (
        <span className="text-muted-foreground">{first.outcome}</span>
      )}
      {denied?.event.reason && <span>{denied.reason}</span>}
      {hits > 0 && <span>{hits} {hits === 1 ? "hit" : "hits"}</span>}
      {failed.map(({ event }, i) => <span key={i}>{event.outcome}</span>)}
      {procs > 0 && <Badge variant="outline">{procs} {procs === 1 ? "proc" : "procs"}</Badge>}
    </div>
  );
}

const columns: ColumnDef<DataGridFeatures, HistoryRow>[] = [
  {
    id: "time",
    size: 126,
    header: "Time",
    meta: { expandedContent: (row) => <ActionDetail {...row} /> },
    cell: ({ row }) => (
      <div className="flex items-center gap-1">
        <DataGridTableRowExpand row={row} />
        {time(row.original.first.t)}
        {row.original.first.prep && <span className="text-xs text-muted-foreground">Prep</span>}
      </div>
    ),
  },
  {
    id: "route",
    size: 260,
    header: "Recorded input",
    cell: ({ row }) => {
      const { first, press } = row.original;
      const route = press && routeLabel(press, false);
      return <span className="whitespace-normal">{route || (first.kind === "press" ? "Input unknown" : "—")}</span>;
    },
  },
  {
    id: "events",
    size: 480,
    header: "Action and results",
    cell: ({ row }) => <ActionSummary {...row.original} />,
  },
  {
    id: "damage",
    size: 100,
    header: () => <div className="text-right">Damage</div>,
    cell: ({ row }) => (
      <div className="text-right">{row.original.hits ? number(row.original.damage, 1) : "—"}</div>
    ),
  },
];

const filters = [
  { value: "all", label: "All actions" },
  { value: "press", label: "Presses" },
  { value: "queued", label: "Queued" },
  { value: "denied", label: "Denied" },
  { value: "damage", label: "Attacks and ticks" },
  { value: "proc", label: "Procs" },
  { value: "prep", label: "Preparation" },
];

export const ActionHistory = memo(function ActionHistory({
  report,
  scope,
  clear,
}: {
  report: Report;
  scope?: HistoryScope;
  clear: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 5 });
  const history = useMemo(() => buildHistory(report), [report]);
  const data = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/);
    return history.rows.filter(
      (row) =>
        inScope(row, scope) &&
        words.every((word) => row.search.includes(word)) &&
        (filter === "all" ||
          (filter === "prep"
            ? row.first.prep
            : row.lines.some(({ event: e }) => e.kind === filter || e.outcome === filter))),
    );
  }, [history, scope, search, filter]);
  const table = useTable({
    features: dataGridFeatures,
    data,
    columns,
    getRowId: (row) => row.id,
    getRowCanExpand: () => true,
    initialState: {
      expanded: scope && data.length === 1 ? { [data[0].id]: true } : {},
    },
    pageCount: Math.ceil(data.length / pagination.pageSize),
    state: { pagination },
    onPaginationChange: setPagination,
  });
  if (!history.rows.length) return null;
  function update(text: string, kind: string) {
    setSearch(text);
    setFilter(kind);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }
  const window = scope && "mark" in scope ? scope.mark : undefined;
  const context =
    scope && "command" in scope
      ? scope.label + (scope.denied ? " · Denied" : "") + (scope.at != null ? " at " + time(scope.at) : "")
      : window
        ? markTitle(window) + " · " + rangeLabel(window.span)
        : undefined;
  const shown = data.reduce((sum, row) => sum + row.damage, 0);
  return (
    <DataGrid
      table={table}
      onRowClick={(row) => table.getRow(row.id).toggleExpanded()}
      recordCount={data.length}
      emptyMessage={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No matching actions</EmptyTitle>
            <EmptyDescription>Try another time, input or ability.</EmptyDescription>
          </EmptyHeader>
          <Button type="button" size="sm" onClick={clear}>
            Show all actions
          </Button>
        </Empty>
      }
      tableLayout={{
        dense: true,
        width: "fixed",
        columnsVisibility: false,
        columnsResizable: false,
        columnsMovable: false,
      }}
      tableClassNames={{
        base: "min-w-[760px]",
        edgeCell: "first:ps-(--frame-panel-header-px) last:pe-(--frame-panel-header-px)",
      }}
    >
      <Frame id="action-history" tabIndex={-1} spacing="sm" className="min-w-0">
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FrameTitle>Action history</FrameTitle>
            <span role="status" className="text-xs text-muted-foreground">
              {data.length} / {history.rows.length} actions
              {history.captured && " · " + number(shown, 1) + " damage in these actions"}
            </span>
          </div>
          <FrameDescription>
            {history.captured
              ? "Open an action to see its hits, off-hand damage and procs."
              : "This recording includes input routes. Individual hits were not recorded."}
            {history.captured &&
              !history.reconciled &&
              " Recorded hits do not match the fight total. Use the score for total damage."}
            {history.gaps > 0 && " Some links are missing. Unlinked events appear separately."}
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="p-0">
          <div className="flex flex-wrap items-center gap-2 px-(--frame-panel-header-px) py-2.5">
            {context && (
              <>
                <span className="font-medium">{context}</span>
                {window && (
                  <a
                    href="#moment-detail"
                    className="text-xs underline underline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-ring"
                  >
                    Review this moment
                  </a>
                )}
                <Button type="button" variant="outline" size="sm" onClick={clear}>
                  Show all actions
                </Button>
              </>
            )}
            <InputGroup className="min-w-40 flex-1">
              <InputGroupAddon align="inline-start">
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                value={search}
                onChange={(e) => update(e.target.value, filter)}
                aria-label="Search action history"
                placeholder="Find a key, macro, ability or time"
              />
              {search && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    type="button"
                    size="icon-sm"
                    aria-label="Clear action search"
                    onClick={() => update("", filter)}
                  >
                    <XIcon aria-hidden />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <Select
              items={filters}
              value={filter}
              onValueChange={(value) => update(search, value ?? "all")}
            >
              <SelectTrigger size="sm" className="w-44" aria-label="Filter actions">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {filters.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <Separator />
          <DataGridScrollArea>
            <DataGridTable />
          </DataGridScrollArea>
        </FramePanel>
        <FrameFooter>
          <DataGridPagination sizes={[5, 10, 25]} moreLimit={3} />
        </FrameFooter>
      </Frame>
    </DataGrid>
  );
});
