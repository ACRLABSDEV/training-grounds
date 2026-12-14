import { ChevronDownIcon, CircleCheckIcon, CircleOffIcon, LockKeyholeIcon, MinusIcon, PlusIcon, ShieldIcon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TalentPlan } from "../../../contracts/engine";
import type { Trees } from "./talents";

type Talent = Trees[number]["talents"][number];
type Located = Talent & Required<Pick<Talent, "row" | "column" | "requiredPoints" | "summary" | "model">>;
type Tree = { name: string; talents: Located[] };
type Restrictions = TalentPlan["trees"][number];

const marks = {
  "modelled": CircleCheckIcon,
  "not modelled": CircleOffIcon,
  "no effect on damage": ShieldIcon,
};

export function hasLayout(trees: Trees): trees is Tree[] {
  return trees.every((tree) => tree.talents.every((t) =>
    t.row !== undefined && t.column !== undefined && t.requiredPoints !== undefined && t.model && t.summary,
  ));
}

export function TalentLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      {Object.entries(marks).map(([label, Icon]) => (
        <span key={label} className="flex items-center gap-1">
          <Icon className="size-4" aria-hidden />
          {label === "modelled" ? "Modelled by the simulator" : label === "not modelled" ? "Not modelled" : "No effect on damage"}
        </span>
      ))}
    </div>
  );
}

function Link({ parent, child, complete }: { parent: Located; child: Located; complete: boolean }) {
  return (
    <div
      aria-hidden
      data-prerequisite={parent.name}
      data-unlocks={child.name}
      style={{ gridColumn: child.column + 2, gridRow: `${2 * parent.row + 2} / ${2 * child.row + 1}` }}
      className="text-muted-foreground relative flex justify-center self-stretch"
    >
      <svg className="absolute inset-0 size-full">
        <line x1="50%" x2="50%" y1="0" y2="100%" stroke="currentColor" strokeWidth="2"
          strokeDasharray={complete ? undefined : "4 3"} />
      </svg>
      <ChevronDownIcon className="absolute -bottom-1.5 size-4" aria-hidden />
    </div>
  );
}

function TalentNode({ talent, rank, left, rule, assign }: {
  talent: Located;
  rank: number;
  left: number;
  rule: Restrictions[number];
  assign: (next: number) => void;
}) {
  const { name, summary, effect, maxRank, model, row, column } = talent;
  const Mark = marks[model];
  const broken = rank > 0 && !!rule.locked;
  const increase = rule.locked ?? (rank === maxRank ? "Maximum rank reached." : left === 0 ? "No points left." : null);
  const decrease = rank === 0 ? "No points to remove." : rule.stranded;
  const details = [effect, model, increase, rule.stranded].filter(Boolean).join(" ");
  return (
    <Tooltip>
      <TooltipTrigger
        render={<div role="group" tabIndex={0} />}
        aria-label={`${name} ${rank}/${maxRank}`}
        aria-description={details}
        data-talent={name}
        data-row={row}
        data-column={column}
        data-model={model}
        style={{ gridRow: 2 * row + 1, gridColumn: column + 2 }}
        className="flex min-w-0 flex-col items-center justify-end gap-0.5 text-center text-xs focus-visible:outline-ring"
      >
        <span className="text-balance font-semibold leading-tight">{name}</span>
        <span data-effect={effect} className="text-muted-foreground leading-tight">{summary}</span>
        <div className="flex items-center gap-1">
          <Button type="button" size="icon-sm" variant={decrease ? "ghost" : "outline"}
            aria-label={`Decrease ${name}`} aria-description={decrease ?? undefined}
            disabled={!!decrease} onClick={() => assign(rank - 1)}>
            <MinusIcon aria-hidden />
          </Button>
          <Badge variant={broken ? "warning-light" : rank ? "success-light" : "outline"} className="tabular-nums">
            <Mark aria-hidden />
            {rank}/{maxRank}
            <span className="sr-only">{model}</span>
          </Badge>
          <Button type="button" size="icon-sm" variant={increase ? "ghost" : "outline"}
            aria-label={`Increase ${name}`} aria-description={increase ?? undefined}
            disabled={!!increase} onClick={() => assign(rank + 1)}>
            <PlusIcon aria-hidden />
          </Button>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <div className="flex flex-col gap-1">
          <strong>{name} {rank}/{maxRank}</strong>
          <span>{effect}</span>
          <span>{model === "modelled" ? "Modelled by the simulator" : model === "not modelled" ? "Not modelled" : "No effect on damage"}</span>
          {increase && <span>{increase}</span>}
          {rule.stranded && <span>Keep this point. {rule.stranded}</span>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export function TalentTree({ tree, ranks, rules, left, assign }: {
  tree: Tree;
  ranks: number[];
  rules: Restrictions;
  left: number;
  assign: (order: number, rank: number) => void;
}) {
  const { name, talents } = tree;
  const spent = ranks.reduce((sum, value) => sum + value, 0);
  const rows = [...new Set(talents.map((t) => t.requiredPoints))];
  const last = talents.at(-1)!;
  const parent = last.prerequisite === undefined ? undefined : talents[last.prerequisite];
  return (
    <Frame spacing="sm" className="min-w-0" aria-label={name} data-tree={name}>
      <FrameHeader className="flex-row items-center gap-2">
        <FrameTitle>{name}</FrameTitle>
        <Badge variant="outline" className="tabular-nums">{spent} {spent === 1 ? "point" : "points"}</Badge>
      </FrameHeader>
      <FramePanel className="flex overflow-x-auto">
        <div className="grid min-w-[31rem] grow grid-cols-[1.75rem_repeat(4,minmax(0,1fr))] gap-x-1"
          style={{ gridTemplateRows: `repeat(${rows.length - 1}, minmax(4.75rem, 1fr) 0.875rem) minmax(4.75rem, 1fr)` }}>
          {rows.map((points, row) => {
            const locked = talents.filter((t) => t.row === row).every((t) => rules[t.order].locked);
            return (
              <span key={row} style={{ gridRow: 2 * row + 1, gridColumn: 1 }}
                aria-label={`Requires ${points} ${name} points in earlier rows`}
                className="text-muted-foreground flex flex-col items-center justify-center gap-1 text-xs tabular-nums">
                {locked && <LockKeyholeIcon className="size-4" aria-hidden />}
                {points}
              </span>
            );
          })}
          {talents.map((t) => t.prerequisite !== undefined && (
            <Link key={t.order} parent={talents[t.prerequisite]} child={t}
              complete={!rules[t.prerequisite].locked && ranks[t.prerequisite] === talents[t.prerequisite].maxRank} />
          ))}
          {talents.map((t) => (
            <TalentNode key={t.order} talent={t} rank={ranks[t.order]} left={left} rule={rules[t.order]}
              assign={(rank) => assign(t.order, rank)} />
          ))}
          {parent && (
            <div className="flex flex-col justify-center gap-0.5 text-xs"
              style={{ gridColumn: `${last.column + 3} / -1`, gridRow: 2 * last.row + 1 }}>
              <span className="text-muted-foreground">{last.name} requires</span>
              <span className="font-medium">{last.requiredPoints} {name} points and {parent.name} {parent.maxRank}/{parent.maxRank}</span>
            </div>
          )}
        </div>
      </FramePanel>
    </Frame>
  );
}
