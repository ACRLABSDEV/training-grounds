import type { AuraView, Snapshot, Timer } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import type { App } from "../controller";
import { ability, describe, inCombat, Sweep, type Activity } from "./ability";
import { Picture } from "./Picture";
import { layout, place, popupBox, strip } from "./layout";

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

export function cueSettings(hud: Profile["hud"], lookup: App["lookup"]) {
  const settings = hud.foreverWarriorHud;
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
    shout: settings?.showShoutReminder !== false,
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
          return { name, command: lookup(name), glow: !disabled?.[key] };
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
  if (buff.remaining === null) return "";
  const seconds = Math.ceil(buff.remaining);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function Dash() {
  return (
    <svg className="cue-dash" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="4" y="4" width="92" height="92" pathLength="100" />
    </svg>
  );
}

function Cue({
  icon,
  s,
  tracker,
  activity,
}: {
  icon: Icon;
  s: Snapshot;
  tracker: boolean;
  activity: Activity;
}) {
  const { name, command, glow } = icon;
  const {
    state,
    distant,
    seconds: cooldown,
    sweep,
    highlight,
  } = ability(name, command, s, activity);
  const debuff = ["Sunder Armor", "Demoralizing Shout", "Hamstring", "Rend"].includes(name);
  const aura = tracker
    ? (debuff ? s.targetAuras : s.auras).find((a) => a.name === name)
    : undefined;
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
  const status = aura && (!command || state === "ready") ? "active" : state;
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
      title={name + " · " + describe(status, sweep)}
    >
      <Picture name={name} />
      <Sweep degrees={sweep} />
      {queued && <span className="held">HELD</span>}
      {timer && <b className={size}>{timer}</b>}
      {aura && aura.stacks > 1 && <span className="stacks">{aura.stacks}</span>}
      {needed && highlight !== "advised" && <Dash />}
    </div>
  );
}

function Swing({ timer, color }: { timer: Timer; color: string }) {
  const fill = timer.total > 0 ? Math.max(0, 1 - timer.remaining / timer.total) : 0;
  return (
    <div>
      <i style={{ width: fill * 100 + "%", backgroundColor: color }} />
    </div>
  );
}

export function windows(s: Snapshot, settings: Settings) {
  const alerts = [];
  if (
    settings.overpower &&
    s.overpowerWindow > 0 &&
    (!settings.stanceOnly || s.stance === "battle")
  )
    alerts.push({ name: "Overpower", seconds: s.overpowerWindow });
  if (settings.execute && s.inExecute)
    alerts.push({ name: "Execute", seconds: Math.max(0, s.duration - s.t) });
  return alerts;
}

function Popups({ s, settings }: { s: Snapshot; settings: Settings }) {
  const alerts = windows(s, settings);
  if (!alerts.length) return null;
  const { x, y, scale } = settings.popup;
  return (
    <div className="windows" role="status" style={place(popupBox(x, y, scale, alerts.length))}>
      {alerts.map(({ name, seconds }) => (
        <div key={name} className="window" data-name={name}>
          <Picture name={name} />
          <strong>{name}</strong>
          <b>{(Math.ceil(seconds * 10) / 10).toFixed(1)}s</b>
        </div>
      ))}
    </div>
  );
}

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
  const shout = s.auras.find((a) => a.name === "Battle Shout");
  const ready = settings.heroic;
  const lit = s.rage >= ready.threshold && s.commands.heroic_strike?.reason !== "swing_queued";
  const heroic = !lit ? "unavailable" : s.heroicStrikeQueued ? "queued" : "ready";
  return (
    <>
      <div className="cluster" style={{ ...place(cluster), opacity: combat ? 1 : settings.fade }}>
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
              <Cue key={i} icon={icon} s={s} tracker={id === "row2"} activity={activity} />
            ))}
          </div>
        ))}
        <div className="rage" style={place(cues.rage, cluster)}>
          <i style={{ width: s.rage + "%" }} />
          <b>{Math.floor(s.rage)}{s.autoAttacking === false && " · Auto attack off"}</b>
        </div>
        {s.autoAttacking !== false && <div className="swings" style={place(cues.swings, cluster)}>
          <Swing
            timer={s.swing.main}
            color={
              s.heroicStrikeQueued
                ? settings.queued
                : s.cleaveQueued
                  ? settings.cleave
                  : settings.main
            }
          />
          {s.swing.off && settings.showOff && <Swing timer={s.swing.off} color={settings.off} />}
        </div>}
        {combat &&
          ready.enabled &&
          (lit || ready.track) &&
          !(s.heroicStrikeQueued && ready.hideQueued) && (
            <div
              className="heroic"
              data-state={heroic}
              data-pulse={(lit && ready.pulse) || undefined}
              style={place(cues.heroic, cluster)}
            />
          )}
      </div>
      {combat && <Popups s={s} settings={settings} />}
    </>
  );
}
