import type { Profile, ProfileSlot } from "../../../contracts/profile";
import type { CommandInfo, Snapshot, Stance, TrainerConfig } from "../../../contracts/engine";

export type Context = {
  stance: Stance;
  combat: boolean;
  equipped: string[];
  offHandName?: string | null;
  mouseover?: boolean;
};
export type Step = {
  action: string;
  skip?: boolean;
  equip?: boolean;
  mark?: 7 | 8;
  target?: "cursor" | "mouseover" | "player";
};
const stance = { battle: 1, defensive: 2, berserker: 3 };
const swaps = new Map([
  ["the immovable object", { id: 19321, command: "equip_immovable_object" }],
  ["frostbite", { id: 19103, command: "equip_frostbite" }],
]);

export function offHandSwap(name: string) {
  return swaps.get(name.toLowerCase());
}

export function shouldHoldWheel(
  key: string | undefined,
  command: CommandInfo,
  snapshot: Snapshot,
  session: TrainerConfig["session"],
) {
  return command.id === "cleave" && !!snapshot.cleaveQueued &&
    !session.repeatHeroicStrikeCancels && /(?:^|-)MOUSEWHEEL(?:UP|DOWN)$/i.test(key ?? "");
}

export function liveEquipment(equipped: string[], snapshot?: Snapshot | null) {
  const current = snapshot?.equipment;
  if (!current) return equipped;
  const types = new Set(equipped);
  types.delete("Shields");
  types.delete("Two-Hand");
  types.delete("Axes");
  if (current.twoHanded) types.add("Two-Hand");
  else if (current.shield) types.add("Shields");
  else if (current.offHandName === "Frostbite") types.add("Axes");
  return [...types];
}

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
      case "@mouseover":
        return !!ctx.mouseover;
      case "equipped":
      case "noequipped": {
        const found = arg
          .split("/")
          .some((type) => ctx.equipped.some((x) => x.toLowerCase() === type.trim()));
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

function selectAction(body: string, ctx: Context): Step | undefined {
  for (const clause of body.split(";")) {
    const groups = [...clause.matchAll(/\[([^\]]*)\]/g)];
    const match = groups.find((group) => matches(group[1], ctx));
    if (groups.length && !match) continue;
    const action = clause
      .replace(/\[[^\]]*\]/g, "")
      .trim()
      .replace(/^[!]+/, "")
      .replace(/\s*\(Rank \d+\)$/i, "");
    if (!action) return;
    const target = match?.[1].toLowerCase().match(/@(cursor|mouseover|player)\b/)?.[1];
    if (target === "cursor" || target === "mouseover" || target === "player") return { action, target };
    return { action };
  }
}

export function selectClause(body: string, ctx: Context) {
  return selectAction(body, ctx)?.action ?? "";
}

export function interpret(body: string, ctx: Context, lookup?: BarProfile["lookup"]): Step[] {
  const steps: Step[] = [];
  for (const line of body.split(/\r?\n/)) {
    const match = /^\/(\S+)\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const op = match[1].toLowerCase();
    if (op === "cast" || op === "use") {
      const step = selectAction(match[2], ctx);
      if (step) steps.push(step);
    } else if (op === "tm") {
      const step = selectAction(match[2], ctx);
      if (!step) continue;
      if ((!step.target || step.target === "mouseover") && (step.action === "7" || step.action === "8")) {
        const cross = step.action === "7";
        steps.push({ ...step, action: cross ? "Cross" : "Skull", mark: cross ? 7 : 8 });
      } else steps.push({ action: line.trim(), skip: true });
    } else if (op === "equipslot") {
      const clause = selectClause(match[2], ctx);
      if (!clause) continue;
      const name = /^17\s+(.+)$/.exec(clause)?.[1].toLowerCase();
      const action = name && offHandSwap(name)?.command;
      if (!action || (lookup && !lookup(action))) steps.push({ action: line.trim(), skip: true });
      else if (name !== ctx.offHandName?.toLowerCase()) steps.push({ action, equip: true });
    } else if (["startattack", "stopattack", "stopcasting"].includes(op)) {
      if (!match[2] || selectClause(match[2] + " yes", ctx)) steps.push({ action: op });
    } else steps.push({ action: line.trim(), skip: true });
  }
  return steps;
}

export type BarProfile = Profile & {
  remainingItems?: Profile["itemCounts"];
  lookup?: (name: string) => CommandInfo | undefined;
  equipmentName?: (name: string) => string | undefined;
};

export function primaryAction(steps: Step[]) {
  const primary = steps.find(({ action, skip, equip }) =>
    !skip && !equip && action !== "startattack" && action !== "stopattack",
  );
  return primary?.action ?? steps.find(({ skip }) => !skip)?.action;
}

export function resolveSlot(profile: BarProfile, slot: ProfileSlot, ctx: Context) {
  const name = slot.trainerName || slot.name;
  if (slot.type !== "macro") {
    const label = slot.type === "item" ? profile.lookup?.(name)?.name ?? name : name;
    return { label, steps: [{ action: name }] as Step[] };
  }
  const macro = profile.macros[name] ?? profile.macros[slot.name];
  if (!macro) return { label: name, steps: [{ action: name }] as Step[] };
  const body = macro.trainerBody ?? macro.body;
  const steps = interpret(body, ctx, profile.lookup);
  const tooltip = selectClause(body.match(/^#showtooltip[ \t]*(.*)$/im)?.[1] ?? "", ctx);
  const label = tooltip || primaryAction(steps) || name;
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
    if (item.slot === "offHand" && /shield|buckler|aegis|^The Immovable Object$/i.test(item.name))
      types.add("Shields");
    if (item.slot === "mainHand" && (item.id === 19323 || /two.hand/i.test(item.name + " " + item.note)))
      types.add("Two-Hand");
    if (item.name === "Frostbite") types.add("Axes");
    if (item.name === "Persuader") types.add("Maces");
  }
  return [...types];
}
