import { describe, expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import sample from "../../public/profile/profile.sample.json";
import { capture, keyName, slotNumber } from "./binds";
import { interpret, resolveSlot, selectClause } from "./macros";

const p = sample as Profile;
const base = { altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, repeat: false };
it("uses physical keys, including macOS Alt and simultaneous modifiers", () => {
  expect(
    keyName({
      ...base,
      code: "Digit2",
      altKey: true,
      metaKey: true,
      ctrlKey: true,
      shiftKey: true,
    }),
  ).toBe("ALT-CTRL-SHIFT-META-2");
  expect(keyName({ ...base, code: "KeyF", altKey: true })).toBe("ALT-F");
  expect(keyName({ ...base, code: "KeyX", repeat: true })).toBeNull();
  expect(keyName({ ...base, code: "ShiftLeft" })).toBeNull();
  expect(["Digit0", "Minus", "Equal"].map((code) => keyName({ ...base, code }))).toEqual([
    "0",
    "-",
    "=",
  ]);
});
it("keeps the seven auxiliary bars fixed and rejects invalid indices", () => {
  expect(
    [1, 2, 3, 4, 5, 6, 7].map((i) =>
      slotNumber("MULTIACTIONBAR" + i + "BUTTON1", p.stancePages, "battle"),
    ),
  ).toEqual([61, 49, 25, 37, 145, 157, 169]);
  expect(slotNumber("ACTIONBUTTON13", p.stancePages, "battle")).toBeNull();
  expect(slotNumber("MULTIACTIONBAR5BUTTON7", p.stancePages, "berserker")).toBe(151);
});
const cases = [
  ["battle", 73, 84, "Overpower", "Berserker Stance", "Berserker Stance", "Berserker Stance"],
  [
    "defensive",
    85,
    96,
    "Battle Stance",
    "Berserker Stance",
    "Berserker Stance",
    "Berserker Stance",
  ],
  ["berserker", 97, 108, "Battle Stance", "Whirlwind", "Pummel", "Berserker Rage"],
] as const;
for (const [stance, first, last, op, ww, kick, fear] of cases)
  describe(stance, () => {
    it("pages the entire number row", () => {
      expect(slotNumber("ACTIONBUTTON1", p.stancePages, stance)).toBe(first);
      expect(slotNumber("ACTIONBUTTON12", p.stancePages, stance)).toBe(last);
    });
    for (const combat of [true, false]) {
      const ctx = { stance, combat, equipped: [] };
      const expected = {
        OPweave: ["startattack", op],
        ToWhirl: ["startattack", ww],
        GapBD: ["startattack", combat ? "Berserker Stance" : "Charge"],
        Kick: ["startattack", kick],
        FearBreak: [fear],
        Strike: ["startattack", "Bloodthirst"],
      };
      for (const [name, actions] of Object.entries(expected))
        it(name + " combat=" + combat, () => {
          const { steps } = resolveSlot(p, { type: "macro", name, id: null }, ctx);
          expect(steps.map((x) => x.action)).toEqual(actions);
        });
      it("chooses Shield Bash only outside Berserker with a shield, combat=" + combat, () => {
        const lines = interpret(p.macros.Kick.body, { ...ctx, equipped: ["Shields"] });
        expect(lines.at(-1)?.action).toBe(stance === "berserker" ? "Pummel" : "Shield Bash");
      });
    }
  });
it("handles target fallbacks, adjacent conditions, rank suffixes, and ordered skips", () => {
  const ctx = { stance: "defensive", combat: true, equipped: [] } as const;
  const state = { ...ctx, equipped: [] };
  expect(
    selectClause("[@mouseover,harm,nodead] A; [stance:1/2,combat,harm,nodead] B; C", state),
  ).toBe("B");
  expect(selectClause("[@mouseover][] D", state)).toBe("D");
  const taunt = "/cast [@mouseover,harm,nodead][] Taunt";
  expect(interpret(taunt, state)).toEqual([{ action: "Taunt" }]);
  expect(interpret(taunt, { ...state, mouseover: true })).toEqual([
    { action: "Taunt", target: "mouseover" },
  ]);
  const steps = interpret(
    "#showtooltip\n/stopattack\n/stopcasting\n/use [@player] 13\n/cast [@cursor] Strike(Rank 2)\n/equipslot 17 Axe\n/castsequence X\n/itemrack Z\n/tm 1\n/target X\n/targetexact Y\n/cleartarget",
    state,
  );
  expect(steps.slice(0, 4)).toEqual([
    { action: "stopattack" },
    { action: "stopcasting" },
    { action: "13", target: "player" },
    { action: "Strike", target: "cursor" },
  ]);
  expect(steps.filter((x) => x.skip).map((x) => x.action)).toEqual([
    "/equipslot 17 Axe",
    "/castsequence X",
    "/itemrack Z",
    "/tm 1",
    "/target X",
    "/targetexact Y",
    "/cleartarget",
  ]);
});

it("captures physical wheel and middle button events only while active, blocking scroll and repeats", () => {
  const target = new EventTarget();
  const keys: string[] = [];
  let active = false;
  capture(
    () => active,
    (key) => keys.push(key),
    target as Window,
  );
  const send = (type: string, fields: Record<string, unknown>) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
  expect(send("wheel", { deltaY: -5 })).toBe(true);
  active = true;
  expect(send("wheel", { deltaY: -5 })).toBe(false);
  expect(send("wheel", { deltaY: 40, shiftKey: true })).toBe(false);
  expect(send("wheel", { deltaY: 40, metaKey: true })).toBe(false);
  expect(send("mousedown", { button: 1 })).toBe(false);
  expect(send("keydown", { code: "Digit5", repeat: true })).toBe(false);
  expect(send("keydown", { code: "Digit5", shiftKey: true, metaKey: true })).toBe(false);
  expect(keys).toEqual([
    "MOUSEWHEELUP",
    "SHIFT-MOUSEWHEELDOWN",
    "META-MOUSEWHEELDOWN",
    "BUTTON3",
    "SHIFT-META-5",
  ]);
});
