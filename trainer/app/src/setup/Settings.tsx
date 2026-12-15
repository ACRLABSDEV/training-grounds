import { useEffect, useState } from "react";
import { ChevronUpIcon, ChevronDownIcon } from "lucide-react";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
  NumberFieldScrubArea,
} from "@/components/reui/number-field";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import type { ConfigField, TrainerConfig } from "../../../contracts/engine";
import { fieldValue, numericIssue, range, rangesFor, rowsFor, type Value } from "./fields";

type SettingsProps = {
  config: TrainerConfig;
  rejection?: { config: TrainerConfig; message: string };
  editing?: (typing: boolean) => void;
  dismiss?: () => void;
  change: (next: TrainerConfig) => void;
};

const titles = {
  buffs: "Buffs",
  debuffs: "Debuffs",
  consumables: "Consumables",
  rotation: "Rotation",
  encounter: "Encounter",
  session: "Session",
};

type SettingsRow = SettingsProps & { row: ReturnType<typeof rowsFor>[number] };

function NumericSetting({ row, config, change, rejection, editing, dismiss }: SettingsRow) {
  const { field } = row;
  const value = typeof row.value === "number" ? row.value : null;
  const description = field.help;
  const [draft, setDraft] = useState<number | null>();
  const rejected = rejection && fieldValue(rejection.config, field);
  const refused = rejection && rejected !== value;
  const issue = draft !== undefined
    ? numericIssue(row.update(draft), field)
    : refused && `${rejected ?? "Blank"} was not applied. ${numericIssue(rejection.config, field) ?? rejection.message} Kept ${value}.`;
  useEffect(() => {
    if (draft === undefined || draft === value) return;
    editing?.(true);
    return () => editing?.(false);
  }, [draft, value, editing]);
  function commit(next: number | null) {
    setDraft(undefined);
    if (next !== value || refused) change(row.update(next));
  }
  useEffect(() => {
    if (draft === undefined || issue || draft === value) return;
    const timer = setTimeout(() => commit(draft), 400);
    return () => clearTimeout(timer);
  }, [draft, value, issue, config]);
  return (
    <NumberField
      id={field.path}
      size="sm"
      min={field.min}
      max={field.max}
      step={field.step}
      smallStep={field.step}
      allowOutOfRange
      format={{ maximumFractionDigits: 10, useGrouping: false }}
      value={draft === undefined ? value : draft}
      onValueChange={setDraft}
      onValueCommitted={commit}
    >
      <Field data-invalid={!!issue} orientation="horizontal" className="gap-4 px-4 py-2.5">
        <FieldContent className="min-w-0 gap-0.5">
          <NumberFieldScrubArea label={field.label} />
          <FieldDescription className="text-xs" id={field.path + "-range"}>
            {range(field)}{description && " · " + description}
          </FieldDescription>
          {issue && <FieldError id={field.path + "-error"}>{issue}</FieldError>}
        </FieldContent>
        <div className="w-full max-w-32">
          <NumberFieldGroup>
            <NumberFieldInput className="text-start" aria-label={field.label} aria-invalid={!!issue}
              onFocus={refused ? dismiss : undefined}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              aria-describedby={field.path + (issue ? "-error" : "-range")} />
            <div className="border-input bg-muted/30 rounded-lg m-px flex shrink-0 flex-col overflow-hidden border">
              <NumberFieldIncrement
                aria-label={`Increase ${field.label}`}
                className="border-input hover:bg-accent focus-visible:bg-accent flex h-3.5 w-full flex-1 shrink-0 items-center rounded-none! border-b px-1.5 leading-none"
              >
                <ChevronUpIcon aria-hidden />
              </NumberFieldIncrement>
              <NumberFieldDecrement
                aria-label={`Decrease ${field.label}`}
                className="hover:bg-accent focus-visible:bg-accent flex h-3.5 w-full flex-1 shrink-0 items-center rounded-none! px-1.5 leading-none"
              >
                <ChevronDownIcon aria-hidden />
              </NumberFieldDecrement>
            </div>
          </NumberFieldGroup>
        </div>
      </Field>
    </NumberField>
  );
}

function SettingRow({ row, ...props }: SettingsRow) {
  const { field, value } = row;
  const update = (next: Value) => props.change(row.update(next));
  const description = field.help;
  if (field.type === "number") return <NumericSetting row={row} {...props} />;
  return (
    <Item size="sm" className="px-4">
      <ItemContent className={field.type === "choice" ? "min-w-48" : undefined}>
        <ItemTitle>{field.label}</ItemTitle>
        {description && <ItemDescription className="text-xs">{description}</ItemDescription>}
      </ItemContent>
      <ItemActions>
        {field.type === "boolean" ? (
          <Switch size="sm" checked={value === true} onCheckedChange={update} aria-label={field.label} />
        ) : (
          <Select
            items={field.choices}
            value={String(value ?? "")}
            onValueChange={(next) => { if (next !== null) update(next); }}
          >
            <SelectTrigger size="sm" className="w-72 max-w-full" aria-label={field.label}>
              <SelectValue className="min-w-0 truncate" />
            </SelectTrigger>
            <SelectContent className="w-max max-w-[90vw]">
              <SelectGroup>
                {field.choices?.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
      </ItemActions>
    </Item>
  );
}

export function Settings({ fields, groups, ...props }: SettingsProps & {
  fields: ConfigField[];
  groups: readonly ConfigField["group"][];
}) {
  const adjusted = rangesFor(fields, props.config);
  return (
    <div className={groups.length > 1 ? "grid w-full min-w-0 gap-4 xl:grid-cols-2" : "flex w-full flex-col gap-4"}>
      {groups.map((group) => (
        <Frame key={group} spacing="default" className="min-w-0">
          <FrameHeader>
            <FrameTitle>{titles[group]}</FrameTitle>
          </FrameHeader>
          <FramePanel className="p-0!">
            <FieldGroup className="gap-0">
              {adjusted.filter((field) => field.group === group).flatMap((field) => rowsFor(props.config, field)).map((row, index) => (
                <div key={row.field.path}>
                  {index > 0 && <Separator />}
                  <SettingRow row={row} {...props} />
                </div>
              ))}
            </FieldGroup>
          </FramePanel>
        </Frame>
      ))}
    </div>
  );
}
