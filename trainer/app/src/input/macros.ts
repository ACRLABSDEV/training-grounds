import type { Profile, ProfileSlot } from "../../../contracts/profile";
import type { Stance, CommandInfo } from "../../../contracts/engine";

export type Context = { stance: Stance; combat: boolean; equipped: string[] };
export type Step = { action: string; skip?: boolean };
const stance = { battle: 1, defensive: 2, berserker: 3 };

function matches(group: string, ctx: Context) {
  const terms = group
    .toLowerCase()
    .split(",")
    .map((x) => x.trim());
  return terms.every((term) => {
    const [key, arg = ""] = term.split(":");
    switch (key) {
      case "stance":
      case "form":
        return arg.split("/").includes(String(stance[ctx.stance]));
      case "combat":
        return ctx.combat;
      case "nocombat":
        return !ctx.combat;
      case "harm":
        return !terms.includes("@player");
      case "equipped":
      case "noequipped": {
        const found = arg
          .split("/")
          .some((type) => ctx.equipped.some((x) => x.toLowerCase() === type));
        return key === "equipped" ? found : !found;
      }
      case "":
      case "nodead":
      case "@player":
      case "@cursor":
        return true;
      default:
        return false;
    }
  });
}

export function selectClause(body: string, ctx: Context) {
  for (const clause of body.split(";")) {
    const groups = [...clause.matchAll(/\[([^\]]*)\]/g)];
    if (!groups.length || groups.some((g) => matches(g[1], ctx)))
      return clause
        .replace(/\[[^\]]*\]/g, "")
        .trim()
        .replace(/^[!]+/, "")
        .replace(/\s*\(Rank \d+\)$/i, "");
  }
  return "";
}

export function interpret(body: string, ctx: Context): Step[] {
  const steps: Step[] = [];
  for (const line of body.split(/\r?\n/)) {
    const match = /^\/(\S+)\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const op = match[1].toLowerCase();
    if (op === "cast" || op === "use") {
      const action = selectClause(match[2], ctx);
      if (action) steps.push({ action });
    } else if (["startattack", "stopattack", "stopcasting"].includes(op)) {
      if (!match[2] || selectClause(match[2] + " yes", ctx)) steps.push({ action: op });
    } else steps.push({ action: line.trim(), skip: true });
  }
  return steps;
}

export type BarProfile = Profile & {
  lookup?: (name: string) => CommandInfo | undefined;
  equipmentName?: (name: string) => string | undefined;
};

export function resolveSlot(profile: BarProfile, slot: ProfileSlot, ctx: Context) {
  const name = slot.trainerName || slot.name;
  if (slot.type !== "macro") {
    const label = slot.type === "item" ? profile.lookup?.(name)?.name ?? name : name;
    return { label, steps: [{ action: name }] as Step[] };
  }
  const macro = profile.macros[name] ?? profile.macros[slot.name];
  if (!macro) return { label: name, steps: [{ action: name }] as Step[] };
  const body = macro.trainerBody ?? macro.body;
  const steps = interpret(body, ctx);
  const tooltip = selectClause(body.match(/^#showtooltip[ \t]*(.*)$/im)?.[1] ?? "", ctx);
  const label = tooltip || steps.findLast((s) => !s.skip)?.action || name;
  const command = profile.lookup?.(label);
  return { label: command?.kind === "item" ? command.name : profile.equipmentName?.(label) ?? label, steps };
}

const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s_/-]/g, "");
const inventory = [
  "", "head", "neck", "shoulder", "shirt", "chest", "waist", "legs", "feet", "wrist",
  "hands", "finger1", "finger2", "trinket1", "trinket2", "back", "mainHand", "offHand", "ranged", "tabard",
];

export function commandLookup(commands: CommandInfo[], profile: Profile) {
  const byName = new Map<string, CommandInfo>();
  for (const command of commands)
    for (const name of [command.name, command.id, ...command.spellNames])
      byName.set(normalize(name), command);
  const dynamite = commands.find((c) => c.kind === "item" && /\bdynamite\b/i.test(c.name));
  if (dynamite && !byName.has(normalize("SAF-T Clever Dynamite")))
    byName.set(normalize("SAF-T Clever Dynamite"), dynamite);
  const items = profile.gear.trainer.filter((g) => g.origin !== "missing");
  const equipmentName = (name: string) => {
    const slot = inventory[Number(name)];
    return items.find((g) => slot ? g.slot === slot : normalize(g.name) === normalize(name))?.name;
  };
  return Object.assign((name: string) => {
    const item = inventory[Number(name)] && equipmentName(name);
    return byName.get(normalize(item || name));
  }, { equipmentName });
}

export function equipment(profile: Profile) {
  const types = new Set<string>();
  for (const item of profile.gear.trainer) {
    if (item.origin === "missing") continue;
    if (/shield|buckler|aegis/i.test(item.name)) types.add("Shields");
    if (/two.hand/i.test(item.name + " " + item.note)) types.add("Two-Hand");
    if (item.name === "Frostbite") types.add("Axes");
    if (item.name === "Persuader") types.add("Maces");
  }
  return [...types];
}
