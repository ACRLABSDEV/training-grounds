import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { CommandInfo, Snapshot } from "../../../contracts/engine";
import { mockEngine } from "../engine/mockEngine";
import { ability, Sweep, type Activity } from "./ability";

const config = mockEngine.defaultConfig("troll");
const session = mockEngine.createSession(config, 42, "manual");
session.start();
const base = session.snapshot();
session.dispose();

function view(name: string, override: Partial<Snapshot> = {}, activity: Activity = {}) {
  const command: CommandInfo = {
    id: "cast",
    kind: "ability",
    name,
    onGcd: true,
    spellNames: [name],
    stances: name === "Rend" || name === "Overpower" ? ["battle"] : null,
    rageCost: name === "Bloodthirst" ? 30 : 15,
    cooldown: 0,
  };
  const snapshot: Snapshot = {
    ...base,
    stance: "berserker",
    rage: 52,
    gcd: { remaining: 0.75, total: 1.5 },
    commands: { cast: { usable: false, reason: "gcd", cooldown: { remaining: 0, total: 0 } } },
    ...override,
  };
  return ability(name, command, snapshot, activity);
}

it("keeps stance, windows, cost, talents and advice independent of the global lock", () => {
  expect(view("Sunder Armor")).toMatchObject({ state: "ready", sweep: 180 });
  expect(view("Rend")).toMatchObject({ state: "stance", sweep: 180 });
  expect(view("Execute").state).toBe("unavailable");
  expect(view("Overpower").state).toBe("unavailable");
  expect(view("Overpower", { overpowerWindow: 2 })).toMatchObject({
    state: "stance",
    highlight: "opportunity",
  });
  expect(view("Execute", { inExecute: true })).toMatchObject({
    state: "ready",
    highlight: "opportunity",
  });
  expect(view("Bloodthirst", { rage: 29 }).state).toBe("rage");
  expect(view("Bloodthirst", { rage: 30 }, { advised: "cast" })).toMatchObject({
    state: "ready",
    highlight: "advised",
  });
  expect(view("Bloodthirst", {}, { fury: "0505300451221" }).state).toBe("unavailable");
  expect(view("Bloodthirst", {}, { held: "cast" }).state).toBe("queued");
});

it("reads a personal cooldown once and leaves text and highlighted states independent of the sweep", () => {
  const commands = {
    cast: { usable: false, reason: "gcd" as const, cooldown: { remaining: 4.5, total: 6 } },
  };
  expect(view("Bloodthirst", { commands })).toMatchObject({
    state: "cooling",
    seconds: 5,
    sweep: 270,
  });
  const lock = {
    cast: { usable: false, reason: "unavailable" as const, cooldown: { remaining: 0, total: 0 } },
  };
  expect(view("Bloodthirst", { commands: lock }).state).toBe("unavailable");
  expect(view("Bloodthirst", { commands: lock }, { mode: "autopilot" }).state).toBe("ready");
  expect(view("Bloodthirst", { commands: lock, rage: 10 }, { mode: "autopilot" }).state).toBe(
    "rage",
  );
});

it("reveals the right half first and leaves no mask at the end", () => {
  const samples = [1.5, 1.125, 0.75, 0.375, 0].map((remaining) => {
    const { sweep } = view("Sunder Armor", { gcd: { total: 1.5, remaining } });
    return renderToStaticMarkup(<Sweep degrees={sweep} />);
  });
  expect(samples.slice(0, 4).map((s) => s.match(/transparent (\d+)deg/)?.[1])).toEqual([
    "0",
    "90",
    "180",
    "270",
  ]);
  expect(samples[4]).toBe("");
});
