import { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { CommandInfo, Snapshot, Stance } from "../../../contracts/engine";
import { useFrame, type App } from "../controller";
import { primaryAction, resolveSlot } from "../input/macros";
import { needsTarget } from "../input/targeting";
import { passiveSpell, unavailableUse } from "../input/uses";
import { clock } from "../screens/compare";
import { sunderChange, visibleAdvice } from "./advice";
import { ability, describe, inCombat, LockMark, practiceComplete, Sweep, type Activity } from "./ability";
import { Cues, durationText, type Settings } from "./Cues";
import { Picture } from "./Picture";
import { layout, place, strip } from "./layout";
import { direction, Position } from "./Position";
import { RangeWarning } from "./RangeWarning";
import { cooldownSeconds, track, useReadout } from "./live";
import { usePressFeedback } from "./pressFeedback";
import "./feedback.css";

const actionBars = ["right", "bottomLeft", "left", "bottomRight", "main", "bar5"] as const;
const stanceNames = ["Battle Stance", "Defensive Stance", "Berserker Stance"];
type BarId = (typeof actionBars)[number] | "stances" | "trinkets";
type Cell = {
  slot?: number;
  name: string;
  icon?: string;
  action?: string;
  bind?: string;
  wheel?: string;
  macro?: string;
  macroName?: string;
  command?: CommandInfo;
  count?: number;
  counted?: boolean;
  worn?: boolean;
  captured?: number;
  stockName?: string;
  blocked?: string;
  auxiliary?: string;
  partial?: string;
  passive?: boolean;
  cursor?: boolean;
  mark?: 7 | 8;
  target?: "select" | "mouseover";
  swap?: CommandInfo;
  interrupt?: boolean;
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

function caption(label: string) {
  if (label.endsWith("0")) return <>{label.slice(0, -1)}<span className="key-zero">0</span></>;
  return label.endsWith("...")
    ? <>{label.slice(0, -3)}<span className="dots">...</span></>
    : label;
}

function macroLabel(name: string, compact: boolean) {
  if (name === "Slam") return "ToS...";
  if (name === "FearBreak" && !compact) return undefined;
  if (/^(OPweave|ToWhirl)$/.test(name)) return name.slice(0, 2) + "...";
  if (/^(GapBD|ToHam)$/.test(name)) return name.slice(0, 3) + "...";
  if (name.length <= 5 || name === "Strike" || name === "Cleave") return name;
  const length = compact ? 5 : /^(Set[PT]|Trin|Find|Inti|LipT|Disa|Vict|ToCl)/.test(name) ? 4 : 3;
  return name.slice(0, length) + "...";
}

export function buttons(app: App, stance: Stance, combat: boolean, offHandName?: string | null) {
  const profile = app.profile;
  const context = { stance, combat, equipped: app.equipped, offHandName };
  const binds = new Map(profile.binds.map((b) => [b.command, b.key]));
  const trinkets = ["13", "14"].map((action, i): Cell => {
    const item = app.config.gear.find((piece) => piece.slot === "trinket" + (i + 1));
    if (!item) return { name: "" };
    const command = app.lookup(action);
    const known = profile.gear.trainer.find((g) => g.id === item.id);
    const name = command?.name ?? profile.equipmentName?.(action) ?? known?.name ?? "Trinket " + item.id;
    return { name, command, passive: !command };
  });
  const stances: Cell[] = stanceNames.map((name) => ({ name, command: app.lookup(name) }));
  const groups: { id: BarId; cells: Cell[] }[] = [];
  for (const id of actionBars) {
    const bar = profile.bars.find((b) => b.id === id);
    if (!bar || bar.visible === false) continue;
    const first = bar.firstSlot ?? profile.stancePages[stance];
    const cells = Array.from({ length: layout[id].count }, (_, i): Cell => {
      const slot = first + i;
      const key = binds.get(bar.commandPrefix + (i + 1)) ?? "";
      const bind = keyLabel(key);
      const wheel = key.includes("MOUSEWHEEL") ? key
        .replace("META-", "Command + ")
        .replace("MOUSEWHEELUP", "Wheel up")
        .replace("MOUSEWHEELDOWN", "Wheel down") : undefined;
      const action = profile.slots[slot];
      if (!action) return { slot, bind, name: "" };
      const { label, steps } = resolveSlot(profile, action, context);
      const primary = primaryAction(steps);
      const firstAction = primary ? app.lookup(primary) : undefined;
      const enteringBerserker = id === "main" && action.name === "FearBreak" && firstAction?.kind === "stance";
      const command = enteringBerserker ? firstAction : app.lookup(label) ?? firstAction;
      const directed = firstAction && needsTarget(firstAction) &&
        !steps.some((step) => !step.skip && step.action === "startattack");
      const mouseover = directed && resolveSlot(profile, action, { ...context, mouseover: true })
        .steps.some((step) => step.target === "mouseover");
      const swap = firstAction && firstAction.kind === "stance" && firstAction !== command
        ? firstAction : undefined;
      const stanceCell = stances.find((c) => c.name === label && c.name === primary);
      if (stanceCell) stanceCell.slot ??= slot;
      const trinket = primary === "13" ? trinkets[0] : primary === "14" ? trinkets[1] : undefined;
      if (trinket?.name) trinket.slot = slot;
      const name = trinket?.name || command?.name || (/^\d+$/.test(label) ? action.name : label);
      const candidates = command?.kind === "item" ? [command.name] : [name, primary, action.name];
      const stockName = candidates.find((item) =>
        item && Object.hasOwn(profile.itemCounts ?? {}, item));
      const blocked = unavailableUse(name, app.config, profile);
      const missing = command && steps.find(({ action, skip }) => {
        if (skip) return true;
        const step = app.lookup(action);
        return !["startattack", "stopattack"].includes(action) &&
          (!step || unavailableUse(step.name, app.config, profile));
      });
      const auxiliary = steps
        .filter((step) => !step.skip && step.action !== primary && step.action !== "startattack")
        .map(({ action }) => app.lookup(action)?.name ?? profile.equipmentName?.(action) ?? action)
        .join(", ");
      const partial = !blocked && missing
        ? missing.skip ? missing.action.split(/\s/)[0] : app.lookup(missing.action)?.name ?? missing.action
        : undefined;
      if (stanceCell?.slot === slot) {
        stanceCell.auxiliary = auxiliary;
        stanceCell.partial = partial;
      }
      return {
        slot,
        bind,
        wheel,
        action: primary,
        command,
        name,
        icon: enteringBerserker || ["Gadget", "Helm", "LipTaunt"].includes(action.name)
          ? action.name : undefined,
        interrupt: action.name === "Kick",
        cursor: steps.some((step) => step.target === "cursor"),
        mark: steps.find((step) => step.mark)?.mark,
        target: directed ? mouseover ? "mouseover" : "select" : undefined,
        passive: !!passiveSpell(name) || !command && !!primary && !!profile.equipmentName?.(primary),
        count: stockName ? (profile.remainingItems ?? profile.itemCounts)?.[stockName] : undefined,
        counted: action.type === "item" && name !== "Hearthstone",
        worn: !!primary && /^\d+$/.test(primary) && !!(trinket?.name || profile.equipmentName?.(primary)),
        captured: stockName ? profile.itemCounts?.[stockName] : undefined,
        stockName,
        blocked,
        partial,
        auxiliary,
        swap,
        macroName: action.type === "macro" ? action.name : undefined,
        macro: action.type === "macro" ? macroLabel(action.name, id === "bar5") : undefined,
      };
    });
    groups.push({ id, cells });
  }
  groups.push({ id: "stances", cells: stances }, { id: "trinkets", cells: trinkets });
  return groups;
}

function ActionTip({ cell, detail, ready }: { cell: Cell; detail: string; ready: boolean }) {
  const { name, command, macroName } = cell;
  const attributes = [
    command?.rageCost && command.rageCost + " rage",
    command?.maxRange && (command.minRange ? command.minRange + "–" : "") + command.maxRange + " yd",
    command?.cooldown && command.cooldown + " s cooldown",
  ].filter(Boolean);
  return (
    <div className="action-tip" role="tooltip" data-ready={ready}>
      <div>
        <strong>{name}</strong>
        <kbd>{cell.wheel ?? cell.bind}</kbd>
      </div>
      {!!attributes.length && <p>{attributes.join(" · ")}</p>}
      <b>{detail}</b>
      {macroName && macroName !== name && <p>{macroName}</p>}
      {cell.partial && <p>{cell.partial} unavailable</p>}
      {cell.auxiliary && <p>Also tries {cell.auxiliary}</p>}
    </div>
  );
}

const Button = memo(function Button({
  cell,
  press,
  status,
  highlight,
  distant,
  short,
  swap,
  ready,
  disabled,
  queueable,
  seconds,
  sweep,
  flash,
  tap,
  tag,
}: {
  cell: Cell;
  press: App["pressSlot"];
  status: string;
  highlight?: string;
  distant: boolean;
  short: boolean;
  swap?: string;
  ready: boolean;
  disabled: boolean;
  queueable: boolean;
  seconds: number;
  sweep: number;
  flash?: string;
  tap?: string;
  tag?: string;
}) {
  const { name, slot, bind, macro, count, partial, command } = cell;
  const [hover, setHover] = useState<HTMLElement | null>(null);
  const timer = seconds >= 100 ? durationText(seconds) : seconds ? String(seconds) : "";
  const supplied = !cell.blocked && count === 0 && command?.kind === "item";
  const counted = cell.counted && count !== undefined;
  const passive = passiveSpell(name);
  const detail = cell.blocked ?? passive?.receipt ?? (queueable ? "Can queue now"
    : partial && status === "ready" ? "Partial macro" : describe(status, sweep, name));
  const title = name
    ? [
        name,
        cell.wheel,
        cell.mark && "Target marker",
        swap && "First press " + swap,
        detail,
        passive?.detail,
        command?.maxRange && (command.minRange
          ? command.minRange + "–" + command.maxRange + " yd"
          : command.maxRange + " yd"),
        short && status !== "rage" && "not enough rage",
        seconds && seconds + " s cooldown",
        highlight,
        partial && partial + " unavailable",
        cell.auxiliary && "Also tries " + cell.auxiliary,
        count !== undefined && `${cell.stockName} in bags at capture · ${cell.captured}`,
        count !== undefined && count !== cell.captured && `${count} remaining`,
        supplied && "Supplied for practice",
      ].filter(Boolean).join(" · ")
    : "Empty slot" + (slot ? " " + slot : "");
  return (
    <button
      type="button"
      className="action"
      data-state={status}
      data-slot={slot}
      data-highlight={highlight}
      data-range={distant ? "out" : undefined}
      data-short={short || undefined}
      data-swap={swap ? (swap.endsWith("ready") ? "ready" : "waiting") : undefined}
      data-partial={partial ? true : undefined}
      data-worn={cell.worn || undefined}
      data-countdown={!!timer || undefined}
      data-sweep={!!sweep || undefined}
      data-stock={counted || undefined}
      data-depleted={(count === 0 && !!cell.blocked) || undefined}
      data-refused={!!tag || undefined}
      data-command={command?.id}
      data-wheel={cell.wheel}
      data-marker={cell.mark}
      data-ready={ready}
      data-queueable={queueable || undefined}
      data-flash={flash}
      data-tap={tap}
      aria-label={bind && !cell.wheel ? bind + " " + title : title}
      title={hover ? undefined : title}
      onPointerEnter={(event) => setHover(event.currentTarget.closest<HTMLElement>(".action-bars"))}
      onPointerLeave={() => setHover(null)}
      onPointerCancel={() => setHover(null)}
      onClick={() => slot && press(slot)}
      disabled={!slot || disabled || !!passive}
    >
      {name && <Picture name={cell.icon ?? name} />}
      <Sweep degrees={sweep} command={command} own={seconds > 0} />
      <LockMark state={status} name={name} />
      {timer && <b className={timer.length > 2 ? "long" : undefined}>{timer}</b>}
      {bind && <small>{caption(bind)}</small>}
      {tag ? (
        <span className="answer">{tag}</span>
      ) : status === "queued" ? (
        <span className="answer held">HELD</span>
      ) : (
        macro && <span>{caption(macro)}</span>
      )}
      {(counted || supplied) && (
        <em className="stock" data-supplied={supplied || undefined}>
          {supplied && <strong>SIM</strong>}{counted && count}
        </em>
      )}
      {hover && name && createPortal(
        <ActionTip cell={cell} ready={ready} detail={[
          swap && (swap.endsWith("ready") ? "First press switches to " + cell.swap?.name : "Needs " + swap),
          status === "cooling" && !queueable ? seconds + " s remaining" : (!swap || status !== "stance") && detail,
          short && status !== "rage" && "not enough rage",
          supplied && "Supplied for practice",
          passive?.detail,
        ].filter(Boolean).join(" · ")} />,
        hover,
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

const progress = track<HTMLElement>((el, s, prior) => {
  if (s.started && s.t !== prior?.t) el.style.width = s.t / s.duration * 100 + "%";
});

function samePosition(a: Snapshot, b: Snapshot) {
  return Math.floor(a.t) === Math.floor(b.t) && a.stance === b.stance &&
    a.phase === b.phase && a.started === b.started && a.finished === b.finished &&
    a.travel?.kind === b.travel?.kind && a.distance?.toFixed(1) === b.distance?.toFixed(1) &&
    a.inMelee === b.inMelee && a.inFront === b.inFront && a.facingTarget === b.facingTarget &&
    a.equipment?.offHandName === b.equipment?.offHandName && a.equipment?.twoHanded === b.equipment?.twoHanded &&
    (b.facingTarget !== false || ((direction(a) ?? 0) < 0) === ((direction(b) ?? 0) < 0));
}

const Session = memo(function Session({ initial, mode, binds, lock }: { initial: Snapshot; mode: string; binds?: App["profile"]["binds"]; lock?: string }) {
  const s = useReadout(samePosition) ?? initial;
  const combat = inCombat(s);
  const fightTime = combat ? s.t : 0;
  const steering = useFrame((f) => f.steering);
  return (
    <>
      <div className="session-progress" style={place(layout.progress)}>
        <i ref={combat ? progress : undefined} style={{ width: (fightTime / s.duration) * 100 + "%" }} />
      </div>
      <div className="session-time" style={place(layout.session)}>
        {lock ? <span role="status">{lock}</span> : s.travel?.kind ?? (combat ? mode : "Pre-pull")}
        {!lock && s.distance !== undefined && <span>{Number(s.distance.toFixed(1))} yd</span>}
        <b>
          {clock(fightTime)} / {clock(s.duration)}
        </b>
      </div>
      <Position s={s} binds={binds} steering={steering} />
    </>
  );
}, (a, b) => a.mode === b.mode && a.binds === b.binds && a.lock === b.lock);

function Range({ initial }: { initial: Snapshot }) {
  const clock = useMemo(() => {
    let start = -1;
    let shown = -1;
    return ({ snapshot, press }: ReturnType<typeof useFrame.getState>) => {
      if (!snapshot || snapshot.inMelee) return;
      const now = snapshot.elapsed ?? snapshot.t;
      if (start < 0 || now < shown) start = shown = now;
      if (press?.result.reason === "out_of_range" && press.elapsed > start && press.elapsed <= now)
        start = shown = press.elapsed;
      if (now - start > 1.85 && shown - start < 2.4) shown = now;
      return shown;
    };
  }, []);
  const elapsed = useFrame(clock);
  return <RangeWarning s={elapsed === undefined ? initial : { ...initial, elapsed }} />;
}

const Readouts = memo(Cues);

const Rows = memo(function Rows({
  groups, s, activity, selected, marker, feedback, disabled,
}: {
  groups: ReturnType<typeof buttons>;
  s: Snapshot;
  activity: Activity;
  selected: boolean;
  marker?: 7 | 8;
  feedback: ReturnType<typeof usePressFeedback>;
  disabled: boolean;
}) {
  const rows = useMemo(() => groups.map(({ id, cells }) => ({
    id,
    style: strip(layout[id]),
    entries: cells.map((cell) => {
      const view = ability(cell.name, cell.command, s, activity);
      const swap = cell.swap && s.commands[cell.swap.id];
      const swapText = swap && cell.swap
        ? cell.swap.name + " · " + (swap.usable ? "ready" : swap.cooldown.remaining > 0
          ? cooldownSeconds(swap.cooldown.remaining) + " s remaining"
          : describe(swap.reason ?? "unavailable", 0))
        : undefined;
      return { cell, view, swapText };
    }),
  })), [groups, s, activity]);
  return rows.map(({ id, style, entries }) => (
    <div className={"bar " + id} style={style} key={id}>
      {entries.map(({ cell, view, swapText }, i) => {
        const signal = feedback.forSlot(cell.slot);
        const mark = cell.mark && (marker === cell.mark ? "active"
          : selected && s.targetHealthPct > 0 ? "ready" : "mouseover");
        const target = selected ? undefined : cell.target;
        const status = mark ?? target ?? (cell.blocked ? "no_stock" : signal?.held ? "queued"
          : cell.passive ? "passive" : cell.cursor && view.state === "ready" ? "aim" : view.state);
        const ready = !disabled && status === "ready" && !view.sweep &&
          !cell.partial && !!cell.slot && (!!mark || !!cell.command && s.commands[cell.command.id]?.usable);
        return (
          <Button
            key={i}
            cell={cell}
            press={feedback.press}
            flash={cell.slot && feedback.pressed.has(cell.slot) ? "bright" : signal?.flash}
            tap={signal?.tap}
            tag={signal?.tag}
            status={status}
            highlight={cell.blocked || target ? undefined : view.highlight}
            distant={view.distant || (cell.name === "Shoot Crossbow" && !!s.inMelee)}
            short={view.short}
            swap={swapText}
            ready={ready}
            disabled={disabled}
            queueable={view.queueable && !target && !disabled && !cell.blocked && !cell.partial && !signal?.held}
            sweep={cell.blocked ? 0 : view.sweep}
            seconds={cell.blocked ? 0 : view.seconds}
          />
        );
      })}
    </div>
  ));
}, (previous, next) => previous.groups === next.groups && practiceComplete(next.s));

export function Bars({
  app,
  s,
  mode,
  settings,
  selected = true,
  marker,
}: {
  app: App;
  s: Snapshot;
  mode: string;
  settings?: Settings;
  selected?: boolean;
  marker?: 7 | 8;
}) {
  const countingDown = useFrame((f) => f.count > 0);
  const locked = practiceComplete(s) ? "Practice complete"
    : mode !== "manual" ? "Autopilot" : countingDown ? "Countdown" : undefined;
  const groups = useMemo(
    () => buttons(app, s.stance, s.started, s.equipment?.offHandName),
    [app, app.profile.remainingItems, s.stance, s.started, s.equipment?.shield, s.equipment?.offHandName],
  );
  const feedback = usePressFeedback(app, groups, mode, s.elapsed ?? s.t);
  const { held } = feedback;
  const advised = useAdvice(s, app, mode);
  const fury = app.config.talents.split("-")[1];
  const stopClearsQueue = app.config.session.stopCastingClearsQueue !== false;
  const activity = useMemo(() => ({
    mode, fury, held, advised, stopClearsQueue,
    interrupt: groups.find((row) => row.id === "bar5")?.cells.find((cell) => cell.interrupt)?.command,
  }), [mode, fury, held, advised, stopClearsQueue, groups]);
  return (
    <>
      {settings && <Readouts s={s} settings={settings} activity={activity} />}
      {selected && !s.inMelee && app.profile.hud.foreverWarriorHud?.showOutOfRange !== false && <Range initial={s} />}
      {feedback.message && (
        <div
          className="press-error"
          role="alert"
          data-brief={feedback.message.length <= 23 || undefined}
          style={{ opacity: feedback.opacity }}
        >
          {feedback.message}
        </div>
      )}
      <div className="action-bars" inert={!!locked} data-combat={inCombat(s) || undefined}>
        <Rows
          groups={groups}
          s={s}
          activity={activity}
          selected={selected}
          marker={marker}
          feedback={feedback}
          disabled={mode !== "manual" || countingDown}
        />
      </div>
      <Session initial={s} mode={mode} lock={locked} binds={locked ? undefined : app.profile.binds} />
    </>
  );
}
