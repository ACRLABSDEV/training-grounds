import type { ConfigField, TrainerConfig } from "../../../contracts/engine";

export type Value = string | number | boolean | null;

export function fieldValue(config: TrainerConfig, field: ConfigField): Value {
  const group: Record<string, unknown> = config[field.group];
  const value = group[field.path.split(".")[1]];
  return typeof value === "number" || typeof value === "boolean" || typeof value === "string" ? value : null;
}

export function range(field: ConfigField) {
  if (field.max === undefined) return `${field.min ?? 0} or more`;
  return `${field.min ?? 0} to ${field.max}`;
}

export function rangesFor(fields: ConfigField[], config: TrainerConfig) {
  const length = fields.find((f) => f.path === "encounter.duration");
  if (length?.min == null || length.max == null) return fields;
  const { min, max } = length;
  const { duration, variation } = config.encounter;
  const precise = (n: number) => Number(n.toFixed(10));
  return fields.map((f) => {
    if (f.path === "encounter.variation") {
      return { ...f, max: precise(Math.max(0, Math.min(duration - min, max - duration))) };
    }
    if (f.path === length.path) {
      return { ...f, min: precise(min + variation), max: precise(max - variation) };
    }
    return f;
  });
}

export function numericIssue(config: TrainerConfig, field: ConfigField) {
  if (field.type !== "number") return;
  const value = fieldValue(config, field);
  if (typeof value !== "number" || !Number.isFinite(value) ||
      value < (field.min ?? -Infinity) || value > (field.max ?? Infinity)) {
    return `${field.label} must be ${range(field)}.`;
  }
  if (field.step === 1 && !Number.isInteger(value)) return `Enter a whole number for ${field.label}.`;
}

export function validItems(field: ConfigField, value: Value) {
  if (typeof value !== "string") return false;
  const items: unknown = JSON.parse(value);
  if (!Array.isArray(items)) return false;
  const used = new Set<string>();
  for (const item of items) {
    const category = field.choices?.find((choice) => choice.label === item)?.category;
    if (!category || used.has(category)) return false;
    used.add(category);
  }
  return true;
}

export function editField(config: TrainerConfig, field: ConfigField, value: Value): TrainerConfig {
  const key = field.path.split(".")[1];
  if (field.path === "encounter.inFront" || field.path === "rotation.inFront") {
    return { ...config, encounter: { ...config.encounter, inFront: !!value }, rotation: { ...config.rotation, inFront: !!value } };
  }
  if (field.path === "consumables.dynamiteName") {
    const choice = field.choices?.find((entry) => entry.value === value);
    return { ...config, consumables: { ...config.consumables, dynamite: !!choice,
      ...(choice && { dynamiteName: choice.value, dynamiteDamage: choice.damage ?? config.consumables.dynamiteDamage }) } };
  }
  return {
    ...config,
    [field.group]: {
      ...config[field.group],
      [key]: field.path === "encounter.mobType" && value === "" ? null : value,
    },
  };
}

const categories: Record<string, string> = {
  strength: "Strength", agility: "Agility", attackPower: "Attack power", food: "Food", flask: "Flask", zanza: "Zanza",
};

const none = { value: "", label: "None" };
type Row = { field: ConfigField; value: Value; update: (next: Value) => TrainerConfig };

export function rowsFor(config: TrainerConfig, field: ConfigField): Row[] {
  const value = fieldValue(config, field);
  const update = (next: Value) => editField(config, field, next);
  switch (field.path) {
    case "consumables.ragePotion":
      return [{
        field: { ...field, help: "Practice and its estimate use the potion on your bar. A different rank is a hypothetical comparison. None disables both." },
        value, update,
      }];
    case "rotation.inFront":
    case "rotation.prepull":
    case "consumables.dynamite":
    case "consumables.dynamiteDamage":
      return [];
    case "encounter.inFront":
      return [{ field, value: value || config.rotation.inFront, update }];
    case "session.autoPrepull": {
      const choices = [
        { value: "script", label: "Script only" }, { value: "both", label: "Me and the script" },
        { value: "manual", label: "Me only" }, { value: "neither", label: "Neither" },
      ];
      return [{
        field: { ...field, type: "choice", choices, help: "Choose who prepares automatically before the pull. The script sets your expected DPS." },
        value: config.rotation.prepull ? (value ? "both" : "script") : (value ? "manual" : "neither"),
        update: (next) => ({
          ...config, rotation: { ...config.rotation, prepull: next === "both" || next === "script" },
          session: { ...config.session, autoPrepull: next === "both" || next === "manual" },
        }),
      }];
    }
    case "consumables.dynamiteName":
      return [{ field: { ...field, choices: [none, ...field.choices ?? []] }, value: config.consumables.dynamite ? value : "", update }];
    case "consumables.statItems": {
      const choices = field.choices?.filter((item) => item.category) ?? [];
      if (!choices.length) break;
      const selected: string[] = JSON.parse(String(value));
      return Array.from(new Set(choices.map((item) => item.category!)), (category) => {
        const options = choices.filter((item) => item.category === category).map(({ label }) => ({ value: label, label }));
        const current = selected.find((name) => options.some((option) => option.value === name));
        return {
          field: { ...field, path: field.path + "." + category, label: categories[category] ?? category,
            choices: [none, ...options], help: undefined },
          value: current ?? "",
          update: (next) => update(JSON.stringify([...selected.filter((name) => name !== current), ...(next ? [next] : [])])),
        };
      });
    }
  }
  return [{ field, value, update }];
}
