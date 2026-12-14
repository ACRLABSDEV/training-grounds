import { memo, useMemo, useState } from "react";
import type { CommandInfo, Snapshot, Stance } from "../../../contracts/engine";
import { useFrame, type App } from "../controller";
import { resolveSlot } from "../input/macros";
import { clock } from "../screens/compare";
import { sunderChange, visibleAdvice } from "./advice";
import { ability, describe, inCombat, Sweep } from "./ability";
import { Cues, type Settings } from "./Cues";
import { Picture } from "./Picture";
import { layout, place, strip } from "./layout";
import { usePressFeedback } from "./pressFeedback";
import "./feedback.css";

const actionBars = ["right", "bottomLeft", "left", "bottomRight", "main", "bar5"] as const;
const stanceNames = ["Battle Stance", "Defensive Stance", "Berserker Stance"];
type BarId = (typeof actionBars)[number] | "stances" | "trinkets";
type Cell = {
  slot?: number;
  name: string;
  action?: string;
  bind?: string;
  macro?: string;
  command?: CommandInfo;
};

function keyLabel(key: string) {
  const text = key
    .replace("ALT-", "a-")
    .replace("SHIFT-", "s-")
    .replace("CTRL-", "c-")
    .replace("META-", "m-")
    .replace(/MOUSEWHEEL(UP|DOWN)/, "Mouse");
  return text.endsWith("Mouse") ? text.slice(0, 4) + "..." : text;
}

function macroLabel(name: string, compact: boolean) {
  if (name.length <= 4 || name === "Strike" || name === "Cleave") return name;
  return name.slice(0, compact ? 5 : 3) + "...";
}

export function buttons(app: App, stance: Stance, combat: boolean) {
  const profile = app.profile;
  const context = { stance, combat, equipped: app.equipped };
  const binds = new Map(profile.binds.map((b) => [b.command, b.key]));
  const trinkets = ["13", "14"].map((action, i): Cell => {
    const item = app.config.gear.find((piece) => piece.slot === "trinket" + (i + 1));
    if (!item) return { name: "" };
    const command = app.lookup(action);
    const known = profile.gear.trainer.find((g) => g.id === item.id);
    return { name: command?.name ?? known?.name ?? "Trinket " + item.id, command };
  });
  const stances: Cell[] = stanceNames.map((name) => ({ name, command: app.lookup(name) }));
  const groups: { id: BarId; cells: Cell[] }[] = [];
  for (const id of actionBars) {
    const bar = profile.bars.find((b) => b.id === id);
    if (!bar || bar.visible === false) continue;
    const first = bar.firstSlot ?? profile.stancePages[stance];
    const cells = Array.from({ length: layout[id].count }, (_, i): Cell => {
      const slot = first + i;
      const bind = keyLabel(binds.get(bar.commandPrefix + (i + 1)) ?? "");
      const action = profile.slots[slot];
      if (!action) return { slot, bind, name: "" };
      const { label, steps } = resolveSlot(profile, action, context);
      const primary = steps.findLast((step) => !step.skip)?.action;
      const command = app.lookup(label);
      const stanceCell = stances.find((c) => c.name === label && c.name === primary);
      if (stanceCell) stanceCell.slot ??= slot;
      const trinket = primary === "13" ? trinkets[0] : primary === "14" ? trinkets[1] : undefined;
      if (trinket?.name) trinket.slot = slot;
      return {
        slot,
        bind,
        action: primary,
        command,
        name: trinket?.name || command?.name || (/^\d+$/.test(label) ? action.name : label),
        macro: action.type === "macro" ? macroLabel(action.name, id === "bar5") : undefined,
      };
    });
    groups.push({ id, cells });
  }
  groups.push({ id: "stances", cells: stances }, { id: "trinkets", cells: trinkets });
  return groups;
}

const Button = memo(function Button({
  cell,
  press,
  status,
  highlight,
  distant,
  seconds,
  sweep,
  flash,
  tag,
}: {
  cell: Cell;
  press: App["pressSlot"];
  status: string;
  highlight?: string;
  distant: boolean;
  seconds: number;
  sweep: number;
  flash?: string;
  tag?: string;
}) {
  const { name, slot, bind, macro } = cell;
  const title = name
    ? name + " · " + describe(status, sweep) + (highlight ? " · " + highlight : "")
    : "Empty slot" + (slot ? " " + slot : "");
  return (
    <button
      type="button"
      className="action"
      data-state={status}
      data-slot={slot}
      data-highlight={highlight}
      data-range={distant ? "out" : undefined}
      data-flash={flash}
      aria-label={bind ? bind + " " + title : title}
      title={title}
      onClick={() => slot && press(slot)}
      disabled={!slot}
    >
      {name && <Picture name={name} />}
      <Sweep degrees={sweep} />
      {!!seconds && <b>{seconds}</b>}
      {bind && <small>{bind}</small>}
      {tag ? (
        <span className="answer">{tag}</span>
      ) : status === "queued" ? (
        <span className="answer held">HELD</span>
      ) : (
        macro && <span>{macro}</span>
      )}
    </button>
  );
});

function advisedId(source: object) {
  if ("advised" in source && (typeof source.advised === "string" || source.advised === null))
    return source.advised;
}

function useAdvice(s: Snapshot, app: App, mode: string) {
  const fromFrame = useFrame(advisedId);
  const fromSnapshot = advisedId(s);
  const [last, setLast] = useState(() => sunderChange(s));
  const change = sunderChange(s, last);
  if (change !== last) setLast(change);
  if (fromSnapshot !== undefined) return fromSnapshot;
  if (fromFrame !== undefined) return fromFrame;
  return mode === "manual" ? visibleAdvice(s, app.config, change) : null;
}

export function Bars({
  app,
  s,
  mode,
  settings,
}: {
  app: App;
  s: Snapshot;
  mode: string;
  settings?: Settings;
}) {
  const combat = inCombat(s);
  const fightTime = combat ? s.t : 0;
  const groups = useMemo(() => buttons(app, s.stance, combat), [app, s.stance, combat]);
  const feedback = usePressFeedback(app, groups, mode, s.elapsed ?? s.t);
  const activity = {
    mode,
    fury: app.config.talents.split("-")[1],
    held: feedback.held,
    advised: useAdvice(s, app, mode),
  };
  return (
    <>
      {settings && <Cues s={s} settings={settings} activity={activity} />}
      {feedback.message && (
        <div className="press-error" role="alert" style={{ opacity: feedback.opacity }}>
          {feedback.message}
        </div>
      )}
      {groups.map(({ id, cells }) => (
        <div className={"bar " + id} style={strip(layout[id])} key={id}>
          {cells.map((cell, i) => {
            const signal = feedback.forSlot(cell.slot);
            const { state, distant, sweep, seconds, highlight } = ability(
              cell.name,
              cell.command,
              s,
              activity,
            );
            const status = signal?.held
              ? "queued"
              : id === "trinkets" && state === "not modeled"
                ? "equipped"
                : state;
            return (
              <Button
                key={i}
                cell={cell}
                press={feedback.press}
                flash={signal?.flash}
                tag={signal?.tag}
                status={status}
                highlight={highlight}
                distant={distant}
                sweep={sweep}
                seconds={seconds}
              />
            );
          })}
        </div>
      ))}
      <div className="session-progress" style={place(layout.progress)}>
        <i style={{ width: (fightTime / s.duration) * 100 + "%" }} />
      </div>
      <div className="session-time" style={place(layout.session)}>
        {s.travel?.kind ?? (combat ? mode : "Pre-pull")}
        {s.distance !== undefined && <span>{Number(s.distance.toFixed(1))} yd</span>}
        <b>
          {clock(fightTime)} / {clock(s.duration)}
        </b>
      </div>
    </>
  );
}
