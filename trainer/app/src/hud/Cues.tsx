import { memo, type CSSProperties } from "react";
import type { AuraView, Snapshot, Timer } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import type { App } from "../controller";
import { ability, describe, inCombat, LockMark, Sweep, type Activity } from "./ability";
import { activeShout, strongerShout } from "./effects";
import { Picture } from "./Picture";
import { layout, place, popupBox, strip } from "./layout";
import { track, trackRage, useReadout } from "./live";

const rows = ["row1", "row2", "row3"] as const;
const defaults = {
  row1: ["RecklessSwings", "Bloodrage", "Intercept", "BerserkerRage", "DeathWish", "Recklessness"],
  row2: [
    "SunderArmor",
    "DemoralizingShout",
    "Hamstring",
    "Rend",
    "BattleShout",
    "Flurry",
    "Enrage",
  ],
  row3: ["Bloodthirst", "Whirlwind", "HeroicStrike", "Cleave", "Execute", "Interrupt"],
};

function color(value: unknown, fallback: string) {
  const v = value as { r: number; g: number; b: number } | undefined;
  if (!v || ![v.r, v.g, v.b].every(Number.isFinite)) return fallback;
  return `rgb(${[v.r, v.g, v.b].map((n) => Math.round(255 * n)).join(", ")})`;
}

export function cueSettings(hud: Profile["hud"], lookup: App["lookup"], config?: App["config"]) {
  const settings = hud.foreverWarriorHud;
  const queuedIcon = hud.swingsmith?.playerIcon as { enabled?: boolean } | undefined;
  const ready = hud.swingsmith?.ready as
    | {
        enabled?: boolean;
        hideWhileQueued?: boolean;
        outline?: {
          enabled?: boolean;
          threshold?: number;
          showTrack?: boolean;
          animation?: string;
        };
      }
    | undefined;
  const point = settings?.opPopupPoint as { x?: number; y?: number } | undefined;
  const slots = settings?.slots as Record<string, unknown> | undefined;
  const disabled = settings?.glowDisabled as Record<string, boolean> | undefined;
  return {
    popup: { x: point?.x ?? 0, y: point?.y ?? 110, scale: Number(settings?.opPopupScale ?? 1) },
    stanceOnly: settings?.popupStanceOnly === true,
    heroic: {
      enabled: ready?.enabled !== false && ready?.outline?.enabled !== false,
      threshold: ready?.outline?.threshold ?? 40,
      hideQueued: ready?.hideWhileQueued === true,
      track: ready?.outline?.showTrack !== false,
      pulse: ready?.outline?.animation === "glow",
    },
    fade: Number(settings?.visFadeAlpha ?? 0.15),
    main: color(settings?.swingColor, "#6bc7fa"),
    off: color(settings?.ohSwingColor, "#529ed9"),
    queued: color(settings?.swingHSColor, "#ffd100"),
    cleave: color(settings?.swingCleaveColor, "#33e633"),
    showOff: settings?.showOffhandSwing !== false,
    showQueue: settings?.showQueueIcon !== false,
    showPlayerIcon: queuedIcon?.enabled === true,
    swingHeight: Number(settings?.swingHeight ?? 7),
    offHeight: Number(settings?.ohSwingHeight ?? 5),
    shout: settings?.showShoutReminder !== false,
    preferOwn: strongerShout(config),
    overpower: settings?.showOverpowerPopup !== false,
    execute: settings?.popupExecute !== false,
    rows: rows.map((id) => {
      const saved = slots?.[id];
      const names = Array.isArray(saved) ? saved : defaults[id];
      const icons = names
        .filter((n): n is string => typeof n === "string" && n !== "None")
        .slice(0, layout.cues[id].count)
        .map((key) => {
          const name = key === "Interrupt" ? "Pummel" : key.replace(/([a-z])([A-Z])/g, "$1 $2");
          return { name, command: lookup(name), glow: !disabled?.[key], interrupt: key === "Interrupt" };
        });
      return { id, icons };
    }),
  };
}

export type Settings = ReturnType<typeof cueSettings>;
type Icon = Settings["rows"][number]["icons"][number];

export function durationText(seconds: number, split = false) {
  const n = Math.ceil(seconds);
  if (n >= 60) return Math.ceil(n / 60) + (split ? " m" : "m");
  return n + (split ? " s" : "");
}

function shoutTime(buff: AuraView) {
  if (buff.setting === "buffs.raidBattleShout") return "Raid";
  if (buff.remaining === null) return "";
  const seconds = Math.ceil(buff.remaining);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

const dashOffset = (t: number) => -25 * ((t % 0.8) / 0.8);
const glow = (t: number) => (1 - Math.cos((t * Math.PI * 2) / 1.75)) / 2;
const animateDash = track<SVGSVGElement>((el, s) => {
  el.style.setProperty("--dash", String(dashOffset(s.elapsed ?? s.t)));
});
const pulse = track<HTMLElement>((el, s) => {
  el.style.setProperty("--glow", String(glow(s.elapsed ?? s.t)));
});

function Dash() {
  return (
    <svg ref={animateDash} className="cue-dash" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="4" y="4" width="92" height="92" pathLength="100" />
    </svg>
  );
}

function Cue({
  icon,
  s,
  tracker,
  activity,
  shout,
}: {
  icon: Icon;
  s: Snapshot;
  tracker: boolean;
  activity: Activity;
  shout?: AuraView;
}) {
  const { glow } = icon;
  const command = icon.interrupt && activity.interrupt ? activity.interrupt : icon.command;
  const name = command?.name ?? icon.name;
  const {
    state,
    distant,
    short,
    seconds: cooldown,
    sweep,
    highlight,
    queueable,
  } = ability(name, command, s, activity);
  const debuff = ["Sunder Armor", "Demoralizing Shout", "Hamstring", "Rend"].includes(name);
  const auras = s.actors?.find((actor) => actor.id === (debuff ? "target" : "player"))?.auras
    ?? (debuff ? s.targetAuras : s.auras);
  const aura = !tracker ? undefined : name === "Battle Shout" ? shout : auras.find((a) => a.name === name);
  const queued = state === "queued";
  const needed =
    tracker &&
    glow &&
    inCombat(s) &&
    (name === "Sunder Armor"
      ? (aura?.stacks ?? 0) < 5
      : name === "Battle Shout"
        ? !aura
        : debuff && !aura && state === "ready");
  const status = aura && (!command || state === "ready") ? "active"
    : tracker && !command ? "unavailable" : state;
  const seconds = aura?.remaining ?? cooldown;
  const timer = seconds > 0 ? durationText(seconds) : "";
  const size = timer.length > 2 ? "long" : timer.endsWith("m") ? "minutes" : undefined;
  return (
    <div
      className="cue"
      data-state={status}
      aria-label={name}
      data-highlight={highlight}
      data-range={distant ? "out" : undefined}
      data-short={short || undefined}
      data-sweep={!!sweep || undefined}
      data-queueable={queueable || undefined}
      title={name + " · " + (queueable ? "Can queue now" : describe(status, sweep, name))}
    >
      <Picture name={name} />
      <Sweep degrees={sweep} command={command} own={cooldown > 0} />
      <LockMark state={status} name={name} />
      {queued && <span className="held">HELD</span>}
      {timer && <b className={size} data-stacked={(aura?.stacks ?? 0) > 1 || undefined}>{timer}</b>}
      {aura && aura.stacks > 1 && <span className="stacks">{aura.stacks}</span>}
      {needed && highlight !== "advised" && <Dash />}
    </div>
  );
}

function fillWidth(timer: Timer) {
  const fill = timer.total > 0 ? Math.min(1, Math.max(0, 1 - timer.remaining / timer.total)) : 0;
  return fill * 100 + "%";
}

function swingTimer(hand: "main" | "off") {
  return track<HTMLElement>((el, s, prior) => {
    const next = s.swing[hand], last = prior?.swing[hand];
    if (next && (next.remaining !== last?.remaining || next.total !== last.total)) el.style.width = fillWidth(next);
  });
}

const mainSwing = swingTimer("main");
const offSwing = swingTimer("off");

function Swing({ timer, color, height, off }: { timer: Timer; color: string; height: number; off?: boolean }) {
  return (
    <div style={{ height: (height * 0.928 * 100) / 1117 + "vh" }}>
      <i ref={off ? offSwing : mainSwing} style={{ width: fillWidth(timer), backgroundColor: color }} />
    </div>
  );
}

export function windows(s: Snapshot, settings: Settings) {
  const alerts: { name: string; seconds: number }[] = [];
  if (s.finished || s.t >= s.duration) return alerts;
  if (
    settings.overpower &&
    s.overpowerWindow > 0 &&
    (!settings.stanceOnly || s.stance === "battle")
  )
    alerts.push({ name: "Overpower", seconds: s.overpowerWindow });
  if (settings.execute && s.inExecute)
    alerts.push({ name: "Execute", seconds: s.duration - s.t });
  return alerts;
}

function sameWindows(a: Snapshot, b: Snapshot) {
  return a.inExecute === b.inExecute && a.finished === b.finished &&
    a.stance === b.stance && (a.t >= a.duration) === (b.t >= b.duration) &&
    Math.ceil(a.overpowerWindow * 10) === Math.ceil(b.overpowerWindow * 10) &&
    (!b.inExecute || Math.ceil((a.duration - a.t) * 10) === Math.ceil((b.duration - b.t) * 10));
}

const Popups = memo(function Popups({ initial, settings }: { initial: Snapshot; settings: Settings }) {
  const s = useReadout(sameWindows) ?? initial;
  const alerts = windows(s, settings);
  if (!alerts.length) return null;
  const { x, y, scale } = settings.popup;
  const bounds = popupBox(x, y, scale, alerts.length);
  const style = {
    ...place(bounds),
    "--alert-left": bounds.left,
    "--alert-right": bounds.right,
    "--alert-top": bounds.top,
    "--alert-bottom": bounds.bottom,
  } as CSSProperties;
  return (
    <div className="windows" role="status" style={style}>
      {alerts.map(({ name, seconds }) => (
        <div key={name} className="window" data-name={name}>
          <Picture name={name} />
          <strong>{name}</strong>
          <b>{(Math.ceil(seconds * 10) / 10).toFixed(1)}s</b>
        </div>
      ))}
    </div>
  );
}, (a, b) => a.settings === b.settings);

export function Cues({
  s,
  settings,
  activity = {},
}: {
  s: Snapshot;
  settings: Settings;
  activity?: Activity;
}) {
  const { cues, cluster } = layout;
  const combat = inCombat(s);
  const preparing = s.phase === "prepull" && !s.finished &&
    (s.rage > 0 || s.moving || s.travel || s.gcd.remaining > 0 || !!s.castRemaining);
  const auras = s.actors?.find((actor) => actor.id === "player")?.auras ?? s.auras;
  const shout = activeShout(auras, settings.preferOwn);
  const nextSwing = combat && (s.heroicStrikeQueued ? "Heroic Strike" : s.cleaveQueued ? "Cleave" : undefined);
  const ready = settings.heroic;
  const lit = s.rage >= ready.threshold && s.commands.heroic_strike?.reason !== "swing_queued";
  const heroic = !lit ? "unavailable" : s.heroicStrikeQueued ? "queued" : "ready";
  const style = {
    ...place(cluster),
    opacity: combat || preparing ? 1 : settings.fade,
  };
  return (
    <>
      <div className="cluster" style={style}>
        {combat && settings.shout && (
          <>
            {!shout && (
              <div className="reminder" style={place(cues.reminder, cluster)}>
                BATTLE SHOUT!
              </div>
            )}
            <div className="cue shout" aria-label="Battle Shout" style={place(cues.shout, cluster)}>
              <Picture name="Battle Shout" />
              <b>{shout ? shoutTime(shout) : "!"}</b>
              {!shout && <Dash />}
            </div>
          </>
        )}
        {settings.rows.map(({ id, icons }) => (
          <div key={id} className={"cue-row " + id} style={strip(cues[id], cluster)}>
            {icons.map((icon, i) => (
              <Cue key={i} icon={icon} s={s} tracker={id === "row2"} activity={activity} shout={shout} />
            ))}
          </div>
        ))}
        <div className="rage" style={place(cues.rage, cluster)}>
          <i ref={trackRage} style={{ width: s.rage + "%" }} />
          <b>{Math.floor(s.rage)}{s.autoAttacking === false && " · Auto attack off"}</b>
          {nextSwing && settings.showQueue && (
            <span className="queued-icon" aria-label={nextSwing + " on next swing"}>
              <Picture name={nextSwing} />
            </span>
          )}
        </div>
        {s.autoAttacking !== false && <div className="swings" style={{ ...place(cues.swings, cluster), height: "auto" }}>
          <Swing
            timer={s.swing.main}
            height={settings.swingHeight}
            color={
              s.heroicStrikeQueued
                ? settings.queued
                : s.cleaveQueued
                  ? settings.cleave
                  : settings.main
            }
          />
          {s.swing.off && settings.showOff && !s.equipment?.shield && !s.equipment?.twoHanded &&
            <Swing off timer={s.swing.off} color={settings.off} height={settings.offHeight} />}
        </div>}
        {combat &&
          ready.enabled &&
          (lit || ready.track) &&
          !(s.heroicStrikeQueued && ready.hideQueued) && (
            <div
              ref={lit && ready.pulse ? pulse : undefined}
              className="heroic"
              data-state={heroic}
              data-pulse={(lit && ready.pulse) || undefined}
              style={place(cues.heroic, cluster)}
            />
          )}
        {nextSwing && settings.showPlayerIcon && (
          <div className="queued-swing" aria-label={nextSwing + " queued"} style={place(cues.heroic, cluster)}>
            <Picture name={nextSwing} />
          </div>
        )}
      </div>
      {combat && <Popups initial={s} settings={settings} />}
    </>
  );
}
