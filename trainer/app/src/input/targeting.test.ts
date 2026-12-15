import { readFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import type { ActorView } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { picker } from "../scene/stagePick";
import { METRES_PER_YARD } from "../scene/travel";
import { capture } from "./binds";
import { resolveSlot } from "./macros";
import { createTargeting, needsTarget, type TargetPick, type TargetResult } from "./targeting";

const profile: Profile = JSON.parse(readFileSync("../profile/profile.json", "utf8"));
const actor = (id: ActorView["id"]): ActorView => ({
  id, name: id === "target" ? "Training Dummy" : "Player",
  position: { x: 0, y: 0, z: id === "target" ? 0 : 15 },
  velocity: { x: 0, y: 0, z: 0 }, grounded: true, facing: 0, turn: 0,
  health: 1, maxHealth: 1, auras: [],
});
const state = {
  finished: false, autoAttacking: true, targetHealthPct: 1, actors: [actor("player"), actor("target")],
};

it("distinguishes directed abilities from self, ground, queued and caster-centered effects", () => {
  expect(profile.slots[93].name).toBe("Taunt");
  expect(profile.slots[67].name).toBe("IntimShout");
  for (const id of ["taunt", "intimidating_shout", "shield_bash", "charge", "intercept", "bloodthirst"])
    expect(needsTarget({ id }), id).toBe(true);
  for (const id of [
    "challenging_shout", "demoralizing_shout", "piercing_howl", "thunder_clap", "whirlwind",
    "battle_shout", "thorium_grenade", "start_attack", "stop_attack", "heroic_strike", "cleave",
  ]) expect(needsTarget({ id }), id).toBe(false);
});

it("keeps the saved defensive Taunt mouseover separate from the fallback selection", () => {
  const targets = createTargeting();
  targets.reset(null);
  const taunt = (pick?: TargetPick) => resolveSlot(profile, profile.slots[93], {
    stance: "defensive", equipped: [], combat: true, mouseover: targets.mouseover(pick, state),
  }).steps;
  expect(taunt({ target: true, actorId: "target" })).toEqual([{ action: "Taunt", target: "mouseover" }]);
  expect(targets.selected).toBeNull();
  expect(taunt({ target: false, actorId: "player" })).toEqual([{ action: "Taunt" }]);
  expect(taunt()).toEqual([{ action: "Taunt" }]);
});

it("places the owner's Cross and Skull on a live mouseover or the selected enemy without starting attack", () => {
  const targets = createTargeting();
  const mark = (key: "ALT-0" | "ALT--", pick?: TargetPick) => {
    const slot = profile.binds.find((bind) => bind.key === key)!.slot!;
    const [step] = resolveSlot(profile, profile.slots[slot], {
      stance: "berserker", equipped: [], combat: false, mouseover: targets.mouseover(pick, state),
    }).steps;
    expect(step.mark).toBeDefined();
    return targets.mark(step.mark!, step.target === "mouseover", state);
  };
  expect(mark("ALT-0")).toEqual({
    handled: true, selected: "target", marker: 7, message: "Target mark · Cross",
  });
  expect(targets.command("CLEARTARGET", state)).toMatchObject({ marker: 7, selected: null });
  expect(mark("ALT--", { actorId: "player", target: false })).toMatchObject({
    denied: true, marker: 7, selected: null, message: "No target selected",
  });
  const over = { actorId: "target", target: true } as const;
  expect(mark("ALT--", over)).toEqual({
    handled: true, selected: null, marker: 8, message: "Target mark · Skull",
  });
  expect(mark("ALT--", over).marker).toBe(8);
  expect(targets.command("TARGETNEARESTENEMY", state)).toMatchObject({ marker: 8, selected: "target" });
  expect(targets.mark(7, true, { ...state, finished: true })).toMatchObject({ denied: true, marker: 8 });
  targets.reset();
  expect(targets.marker).toBeNull();
  expect(targets.selected).toBe("target");
  targets.reset(null, 7);
  expect(targets.marker).toBe(7);
  expect(targets.selected).toBeNull();
});

it("routes the imported Alt wheel and middle-button chords without attacking or targeting the player", () => {
  const targets = createTargeting();
  targets.reset(null);
  const events = new EventTarget();
  const results: TargetResult[] = [];
  capture(() => true, (key) => {
    const bind = profile.binds.find((entry) => entry.key === key && entry.origin === "bindings-file");
    results.push(targets.command(bind!.command, state));
  }, events as Window);
  const emit = (name: string, fields: object) =>
    events.dispatchEvent(Object.assign(new Event(name, { cancelable: true }), fields));
  emit("mousedown", { button: 1, altKey: true });
  emit("wheel", { deltaY: -1, altKey: true });
  emit("wheel", { deltaY: 1, altKey: true });
  emit("mousedown", { button: 1, altKey: true });
  emit("wheel", { deltaY: -120, altKey: true });
  expect(results).toMatchObject([
    { handled: true, selected: null, message: "No target selected" },
    { handled: true, selected: null, message: "No enemy players in solo practice" },
    { handled: true, selected: "target", message: "Target · Training Dummy" },
    { handled: true, selected: "target", message: "The training dummy has no interaction" },
    { handled: true, selected: "target", message: "No enemy players in solo practice" },
  ]);
  expect(results.every((result) => result.attack === undefined)).toBe(true);
});

it("keeps selecting, stopping, clearing and reacquiring the dummy separate", () => {
  const targets = createTargeting();
  targets.reset(null);
  expect(targets.command("TARGETNEARESTENEMY", state)).toMatchObject({ selected: "target" });
  expect(targets.command("stop_attack", state)).toEqual({ handled: false, selected: "target", marker: null });
  expect(targets.command("CLEARTARGET", state)).toMatchObject({ selected: null, attack: false });
  expect(targets.command("start_attack", state)).toEqual({ handled: true, selected: "target", marker: null, attack: true });
  expect(targets.command("CLEARTARGET", { ...state, autoAttacking: false }).attack).toBeUndefined();
  targets.reset("target");
  expect(targets.selected).toBe("target");
  targets.reset(null);
  expect(targets.selected).toBeNull();
});

it("does not acquire an absent or dead actor even if the old health fraction is positive", () => {
  const targets = createTargeting();
  for (const unavailable of [
    { ...state, actors: [actor("player")] },
    { ...state, actors: [{ ...actor("target"), health: 0 }] },
    { ...state, finished: true },
  ]) {
    targets.reset();
    expect(targets.command("TARGETNEARESTENEMY", unavailable)).toMatchObject({ denied: true, selected: null });
    expect(targets.command("start_attack", unavailable).attack).toBeUndefined();
    expect(targets.mouseover({ target: true, actorId: "target" }, unavailable)).toBe(false);
  }
});

it("reports solo pings without treating them as combat denials", () => {
  const targets = createTargeting();
  targets.reset(null);
  for (const command of ["TOGGLEPINGLISTENER", "PINGWARNING", "PINGATTACK"]) {
    expect(targets.command(command, state)).toEqual({
      handled: true, selected: null, marker: null, message: "No group to ping in solo practice",
    });
  }
});

it("takes the nearest visible mesh for selection but keeps the cursor's independent ground projection", () => {
  const targets = createTargeting();
  targets.reset(null);
  const camera = new PerspectiveCamera(50, 1.5, 0.1, 100);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const canvas = {
    getBoundingClientRect: () => ({ left: 50, top: 20, width: 900, height: 600 }),
  } as HTMLCanvasElement;
  const player = new Group();
  const target = new Group();
  const box = new BoxGeometry();
  player.add(new Mesh(box));
  target.add(new Mesh(box));
  player.position.set(0, 5.5, 5);
  target.position.set(0, 1, 0);
  player.updateMatrixWorld();
  target.updateMatrixWorld();
  const pick = picker(canvas, camera, { player, target });
  const blocked = pick(500, 320);
  expect(blocked?.actorId).toBe("player");
  expect(targets.mouseover(blocked, state)).toBe(false);
  expect(targets.click(0, blocked, state).selected).toBeNull();
  player.visible = false;
  const visible = pick(500, 320);
  expect(targets.mouseover(visible, state)).toBe(true);
  expect(targets.selected).toBeNull();
  expect(targets.click(1, visible, state).handled).toBe(false);
  for (const button of [0, 2]) {
    targets.reset(null);
    const result = targets.click(button, visible, state);
    expect(result.selected).toBe("target");
    expect(result.attack).toBeUndefined();
  }
  expect(targets.aim(visible, state).ground?.z).toBeCloseTo(-10 / 9 / METRES_PER_YARD, 5);
  const offTarget = new Vector3(8 * METRES_PER_YARD, 0, -2 * METRES_PER_YARD).project(camera);
  const yard = pick(500 + offTarget.x * 450, 320 - offTarget.y * 300);
  expect(targets.click(0, yard, state)).toEqual({ handled: false, selected: "target", marker: null });
  const aim = targets.aim(yard, state);
  expect(aim.ground?.x).toBeCloseTo(8, 5);
  expect(aim.ground?.z).toBeCloseTo(-2, 5);
  expect(aim.selected).toBe("target");
  expect(targets.aim(pick(-1, -1), state).denied).toBe(true);
  box.dispose();
});

it("never substitutes the selected actor for a sky ray, invalid coordinates or a stale cast", () => {
  const targets = createTargeting();
  for (const pick of [
    undefined,
    { target: true },
    { target: false, ground: { x: Infinity, y: 0, z: 1 } },
    { target: false, ground: { x: 1, y: 0, z: NaN } },
  ]) {
    const result = targets.aim(pick, state);
    expect(result.denied).toBe(true);
    expect(result.ground).toBeUndefined();
  }
  expect(targets.aim({ target: true, ground: { x: 1, y: 0, z: 2 } }, { ...state, finished: true }).denied).toBe(true);
});
