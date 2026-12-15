import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { ActorView, Snapshot } from "../../../contracts/engine";
import { mockEngine } from "../engine/mockEngine";
import { Cues, cueSettings } from "./Cues";
import { effectIcon } from "./effects";
import { direction, Position } from "./Position";
import { RangeWarning } from "./RangeWarning";
import { Units } from "./Units";

const player = { name: "Player", level: 60, race: "Troll", class: "Warrior" };
const session = mockEngine.createSession(mockEngine.defaultConfig("troll"), 42, "manual");
const target: ActorView = {
  id: "target",
  name: "Training target",
  position: { x: 0, y: 0, z: 0 },
  facing: 0,
  velocity: { x: 0, y: 0, z: 0 },
  grounded: true,
  turn: 0,
  health: 0.5,
  maxHealth: 1,
  auras: [{ id: "rend", name: "Rend", stacks: 1, remaining: 8 }],
};
const hero: ActorView = {
  ...target,
  id: "player",
  name: player.name,
  position: { x: 0, y: 0, z: 15 },
  health: 3000,
  maxHealth: 4000,
  auras: [{ id: "flurry", name: "Flurry", stacks: 3, remaining: 2 }],
};
const prep: Snapshot = {
  ...session.snapshot(),
  actors: [target, hero],
  phase: "prepull",
  elapsed: 3.5,
  t: 0,
  distance: 15,
  inMelee: false,
  facingTarget: true,
  targetHealthPct: 0.9,
};
session.dispose();

function draw(s: Snapshot) {
  return renderToStaticMarkup(<Units s={s} player={player} level={63} executeFraction={0.2} />);
}

it("projects health and auras from actors by id before the first hit, including the execute marker", () => {
  const html = draw(prep);
  expect(html.match(/>Training target</g)).toHaveLength(2);
  expect(html.match(/width:75%"/g)).toHaveLength(2);
  expect(html).toContain("3000 / 4000");
  expect(html.match(/width:50%"/g)).toHaveLength(2);
  expect(html.match(/aria-label="Rend"/g)).toHaveLength(2);
  expect(html).toContain('aria-label="Flurry"');
  expect(html.match(/class="execute-mark" style="left:20%"/g)).toHaveLength(2);
  expect(draw({ ...prep, actors: [hero] })).not.toContain("Training target");
  expect(draw({ ...prep, actors: [] })).not.toContain("unit-health");
});

it("labels permanent effects at their exact ranks without inventing timers", () => {
  const aura = (setting: string, name: string, stacks = 1) => ({
    id: "setting:" + setting, name, setting, stacks, remaining: null,
  });
  const auras = [
    aura("buffs.raidBattleShout", "Raid Battle Shout (+139 AP)"),
    aura("consumables.statItems", "Winterfall Firewater (+35 AP)"),
    aura("consumables.offHandStone", "Off-hand stone (+8 damage)"),
  ];
  const s: Snapshot = { ...prep, phase: "fight", started: true, actors: [
    { ...hero, auras },
    { ...target, auras: [aura("debuffs.sunderArmor", "Sunder Armor", 5)] },
  ] };
  const html = draw(s);
  const buffs = html.split('class="effects buffs"')[1].split('class="target"')[0];
  for (const row of auras) expect(buffs).toContain(`data-setting="${row.setting}" title="${row.name}"`);
  expect(buffs).not.toContain("<b>");
  expect(html.match(/class="stacks">5/g)).toHaveLength(2);
  expect(effectIcon(auras[1].name, auras[1].setting)).toBe("Attack power elixir");
  const config = mockEngine.defaultConfig("troll");
  config.buffs.raidBattleShout = 2;
  const cues = (battleShoutAp: number) => {
    config.rotation = { ...config.rotation, battleShoutAp, ownBattleShout: true };
    const settings = cueSettings({ foreverWarriorHud: null, swingsmith: null }, () => undefined, config);
    return renderToStaticMarkup(<Cues s={s} settings={settings} />);
  };
  expect(cues(115)).toContain("<b>Raid</b>");
  expect(cues(139)).not.toContain("BATTLE SHOUT!");
  expect(cues(169)).toContain("BATTLE SHOUT!");
});

it("keeps the nameplate and debuff boxes fixed through a dodge and changing execute state", () => {
  const before = draw(prep);
  const active = draw({ ...prep, phase: "fight", started: true, overpowerWindow: 4, inExecute: true });
  for (const key of ['class="effects plateDebuffs"', 'class="nameplate"']) {
    expect(before).toContain(key);
    expect(active.split(key)[1].split(">")[0]).toBe(before.split(key)[1].split(">")[0]);
  }
});

it("leaves room for timers when buffs wrap, and grows the plate debuffs upwards", () => {
  const auras = Array.from({ length: 16 }, (_, i) => ({
    id: "a" + i, name: "Buff " + i, remaining: 12, stacks: 1,
  }));
  const html = draw({ ...prep, actors: [{ ...hero, auras }, { ...target, auras: auras.slice(0, 8) }] });
  expect(html).toContain("row-gap:1.5vh");
  expect(html).toContain('aria-label="Buff 15" style="grid-column:14;grid-row:2"');
  const plate = html.split('class="effects plateDebuffs"')[1];
  expect(plate).toContain('aria-label="Buff 0" style="grid-column:4;grid-row:2"');
  expect(plate).toContain('aria-label="Buff 6" style="grid-column:4;grid-row:1"');
});

it("shows the standing warning only beyond melee reach with living actors and clears on the boundary", () => {
  const read = (changes: Partial<Snapshot>) => renderToStaticMarkup(<RangeWarning s={{ ...prep, ...changes }} />);
  expect(read({ distance: 5.01, facingTarget: false })).toContain("OUT OF RANGE");
  expect(read({ distance: 5, inMelee: true, facingTarget: false })).toBe("");
  expect(read({ distance: 5, inMelee: undefined })).toBe("");
  expect(read({ distance: 5.01, inMelee: undefined })).toContain("OUT OF RANGE");
  expect(read({ distance: undefined, inMelee: undefined })).toBe("");
  expect(read({ actors: [target] })).toBe("");
  expect(read({ actors: [hero, { ...target, health: 0 }] })).toBe("");
  expect(read({ finished: true })).toBe("");
});

it("keeps the contact-sampled edge separate from the current target percentage", () => {
  const html = renderToStaticMarkup(<Units s={prep} player={player} level={63} healthPct={0.63} />);
  expect(html.match(/width:63%"/g)).toHaveLength(2);
  expect(html).toContain("Target health 50%");
  expect(html).toContain("<strong>50%</strong>");
});

it("keeps the world plate when the target is cleared and removes both selected frames", () => {
  const html = renderToStaticMarkup(<Units s={prep} player={player} level={63} selected={false} marker={7} />);
  expect(html).toContain('class="nameplate" data-selected="false"');
  expect(html).toContain('aria-label="Cross marker"');
  expect(html).toContain('class="effects plateDebuffs"');
  expect(html).not.toContain('class="target"');
  expect(html).not.toContain('class="target-of-target"');
  expect(html).not.toContain('class="effects targetDebuffs"');
});

it("displays simultaneous casts, uses elapsed seconds during preparation and expires on the release frame", () => {
  const casts = [
    { id: "a", actorId: "player", name: "Practice cast", duration: 1, start: 3, interruptible: false },
    { id: "b", actorId: "target", name: "Fixture", duration: 2, start: 3, interruptible: true },
  ];
  const active = draw({ ...prep, casts });
  expect(active).toContain('data-interruptible="true"');
  expect(active).toContain("scaleX(0.5)");
  expect(active).toContain("scaleX(0.25)");
  expect(active).toContain("<span>1.5s</span>");
  expect(draw({ ...prep, casts, elapsed: 4 })).not.toContain("Practice cast");
  expect(draw({ ...prep, casts, phase: "fight", t: 3.75, elapsed: 12 })).toContain("scaleX(0.75)");
  expect(draw({ ...prep, casts, phase: "fight", t: 5 })).not.toContain("cast-bar");
});

it("keeps bearing, attack arc and target side independent even across an angle wrap", () => {
  const read = (s: Snapshot) => renderToStaticMarkup(<Position s={s} />);
  expect(direction(prep)).toBe(0);
  expect(read(prep)).toContain("Out of melee");
  const near = { ...prep, distance: 4.5, inMelee: true, inFront: false };
  expect(read(near)).toContain("Behind");
  const left = { ...near, facingTarget: false, actors: [target, { ...hero, facing: 2.3 }] };
  expect(direction(left)).toBeCloseTo(-2.3);
  expect(read(left)).toContain("Turn left");
  const binds = [
    { command: "TURNLEFT", key: "Q", slot: null, paged: false, origin: "owner-confirmed" as const },
    { command: "TURNRIGHT", key: "E", slot: null, paged: false, origin: "owner-confirmed" as const },
  ];
  expect(renderToStaticMarkup(<Position s={left} binds={binds} />)).toContain("<kbd>Q</kbd>");
  const right = { ...left, inFront: true, actors: [target, { ...hero, facing: 4.2 }] };
  expect(direction(right)).toBeCloseTo(2.0831853);
  expect(read(right)).toContain("Turn right");
  expect(renderToStaticMarkup(<Position s={right} binds={binds} />)).toContain("<kbd>E</kbd>");
  expect(read(right)).toContain("Front");
  const steer = renderToStaticMarkup(<Position s={right} binds={binds} steering />);
  expect(steer).toContain("Steer right");
  expect(steer).not.toContain("<kbd>");
  expect(renderToStaticMarkup(<Position s={left} binds={binds} steering />)).toContain("Steer left");
});
