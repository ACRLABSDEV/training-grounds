import assert from "node:assert/strict";
import { drive, open } from "./drive.mjs";

const wait = (ms = 180) => ({ do: "wait", ms });
const key = (k) => ({ do: "realkey", k, quiet: true });
const sample = (path) => ({ do: "shot", path });
const click = (x, y) => [
  { do: "mouse", action: "move", x, y }, { do: "mouse", action: "down" }, { do: "mouse", action: "up" }, wait(),
];
const read = () => {
  const api = window.__trainer;
  const { settings, saved, running, blocked, playing, log } = api.audio();
  const panel = document.querySelector('.trainer-sound[data-slot="popover-content"]');
  const buffs = [...document.querySelectorAll(".hud .buffs > div, .hud .buffs b")];
  const rect = panel?.getBoundingClientRect();
  const overlap = rect && buffs.some((node) => {
    const b = node.getBoundingClientRect();
    return b.right > rect.left && b.left < rect.right && b.bottom > rect.top && b.top < rect.bottom;
  });
  const lines = [...document.querySelectorAll(".hud .log > div")].map((node) => node.textContent);
  const actions = log.filter((n) => n.event.kind === "control" || n.event.kind === "denied").map((n) => n.kind);
  return { settings, saved, running, blocked, playing, sources: log.length, actions, lines,
    panel: rect?.toJSON(), overlap, options: document.querySelectorAll('[role="option"]').length,
    chosen: document.querySelector('.trainer-sound [aria-label="Choose a sound"]')?.textContent };
};
const check = { do: "eval", js: "(" + read.toString() + ")()" };
const button = click(1666, 31);
const data = await drive([
  open, { do: "viewport", w: 1728, h: 1117, quiet: true }, ...button,
  ...click(1479, 260), check, ...click(1555, 260), check, sample("audition.png"), ...click(1613, 260),
  ...click(1580, 226), check, key("End"), key("Enter"), wait(), ...click(1479, 260), check,
  ...click(1613, 260), ...click(1461, 120), ...click(1688, 154), check,
  open, check, { do: "start", mode: "manual", seed: 7, quiet: true },
  ...button, check, sample("prepull.png"),
  ...click(1688, 197), ...click(1687, 164), check,
  ...click(1570, 164), key("Digit4"), check, key("Escape"), key("Digit4"), wait(), check,
  ...button, { do: "eval", js: "__trainer.hud(false); true" }, wait(), check,
  open, { do: "eval", js: "window.originalAudio = AudioContext; window.AudioContext = class { constructor(){ throw new DOMException('Test', 'NotAllowedError') } }; true" },
  key("Shift"), wait(), ...button, check, sample("blocked.png"),
  { do: "eval", js: "window.AudioContext = originalAudio; true" }, key("Shift"), wait(), check,
  open, key("Shift"), { do: "start", mode: "autopilot", seed: 5, quiet: true },
  wait(4600), ...button, check, sample("fighting.png"),
], "controls");
const states = data.filter((d) => d?.settings);
const [one, mix, menu, select, changed, saved, prep, adjusted, editing, escaped, hidden, denied, retry, fight] = states;
for (const s of states) console.log(s.running, s.blocked, s.settings, s.playing, s.sources, s.options,
  s.panel?.top, s.overlap, s.chosen, s.actions, s.lines.slice(-1));
assert(one.running && one.playing === "mh_hit" && mix.playing === "mix");
assert(menu.options >= 80 && select.playing === "banners");
assert(changed.saved && changed.settings.volume === 70 && changed.settings.muted);
assert.deepEqual(saved.settings, changed.settings);
assert(!saved.running && prep.running && prep.panel && !prep.overlap);
assert(!adjusted.settings.muted && adjusted.settings.volume === 75);
assert(!editing.actions.length && editing.lines.length === 1);
assert.deepEqual(escaped.actions, ["press", "deny_range"]);
assert(!escaped.panel);
assert(!hidden.panel && denied.blocked && !denied.running && retry.running && !retry.blocked);
assert(fight.running && fight.panel && !fight.overlap && !fight.chosen);
