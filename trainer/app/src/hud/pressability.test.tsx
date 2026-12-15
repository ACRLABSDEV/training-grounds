import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import type { Stance } from "../../../contracts/engine";
import { createPractice, useFrame, type App } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { Bars } from "./Bars";
import { cueSettings } from "./Cues";
import { emblems } from "./emblems";
import { Units } from "./Units";

const pkg = (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") + "/forever_trainer_engine";
const path = "../profile/profile.json";
const available = existsSync(path) && existsSync(pkg + "_bg.wasm");

async function practice() {
  const engine = await import(pkg + ".js");
  engine.initSync({ module: readFileSync(pkg + "_bg.wasm") });
  const profile: Profile = JSON.parse(readFileSync(path, "utf8"));
  const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
  return createPractice(wrap(engine), profile, false, scene, "");
}

function render(app: App, mode = "manual") {
  const settings = cueSettings(app.profile.hud, app.lookup);
  const { marker, selected } = useFrame.getState();
  return renderToStaticMarkup(
    <Bars app={app} mode={mode} s={app.state().snapshot!} settings={settings}
      selected={selected !== null} marker={marker ?? undefined} />,
  );
}

function reset(app: App, stance: Stance, combat: boolean) {
  app.start("manual", 7);
  app.pressKey("ALT-MOUSEWHEELDOWN");
  if (combat) {
    app.pressKey("X");
    app.pressKey("G");
    app.step(1.6);
    app.pressKey("1");
    app.step(1.15);
    app.pressKey("META-1");
    app.pressKey("2");
    app.step(1.1);
  }
  if (app.state().snapshot?.stance !== stance)
    app.pressKey({ battle: "META-1", defensive: "META-2", berserker: "META-3" }[stance]);
  app.step(2);
}

it.skipIf(!available)("keeps a distinct painting for every occupied modifier key during use", async () => {
  const app = await practice();
  const inspect = () => {
    const keys = new Map<number, string>();
    for (const [html, id] of render(app).matchAll(/<button [^>]*data-slot="(\d+)"[^>]*>[\s\S]*?<\/button>/g)) {
      const slot = Number(id);
      if (slot < 25 || slot > 72 || keys.has(slot) || html.includes('data-state="empty"')) continue;
      const name = html.match(/data-paint="([^"]+)"/)?.[1];
      expect(name, "slot " + slot).toBeDefined();
      expect(name).not.toBe("Jewel");
      expect(emblems.has(name!)).toBe(true);
      keys.set(slot, name!);
    }
    expect(keys.size).toBe(45);
    expect([keys.get(31), keys.get(32), keys.get(33)]).toEqual(["Gadget", "Helm", "LipTaunt"]);
    expect(new Set([...keys.values()].map((name) => emblems.get(name)?.backgroundPosition)).size).toBe(45);
    return keys;
  };
  app.start("manual", 7);
  const original = inspect();
  reset(app, "berserker", true);
  app.pressKey("SHIFT-1");
  expect(inspect()).toEqual(original);
  app.pressKey("5");
  for (const delay of [0.05, 0.65, 0.9]) {
    app.step(delay);
    expect(inspect()).toEqual(original);
  }
  app.back();
});

it.skipIf(!available)("accepts each advertised button through its real slot in all three stances", async () => {
  const app = await practice();
  const failures = [];
  for (const combat of [false, true]) {
    for (const stance of ["battle", "defensive", "berserker"] as const) {
      reset(app, stance, combat);
      expect(app.state().phase).toBe(combat ? "fight" : "prepull");
      expect(app.state().snapshot?.stance).toBe(stance);
      const controls = [...render(app).matchAll(/<button [^>]+>/g)].map(([html]) => html);
      expect(controls).toHaveLength(74);
      const ready = controls.filter((html) => html.includes('data-ready="true"'));
      expect(ready.length).toBeGreaterThan(0);
      const checked = new Set<number>();
      for (const html of ready) {
        const slot = Number(html.match(/data-slot="(\d+)"/)?.[1]);
        const command = html.match(/data-command="([^"]+)"/)?.[1];
        const marker = Number(html.match(/data-marker="([78])"/)?.[1]);
        if (checked.has(slot)) continue;
        checked.add(slot);
        reset(app, stance, combat);
        if (marker) {
          app.pressSlot(slot);
          expect(useFrame.getState().marker).toBe(marker);
          expect(useFrame.getState().refusal).toBeUndefined();
          continue;
        }
        expect(command && app.state().snapshot!.commands[command]?.usable).toBe(true);
        const before = useFrame.getState().press;
        app.pressSlot(slot);
        const { refusal, press, log } = useFrame.getState();
        if (refusal || !press || press === before || press.result.reason || log.at(-1)?.includes("Skipped"))
          failures.push({ combat, stance, slot, command, refusal, log });
      }
    }
  }
  app.back();
  expect(failures).toEqual([]);
}, 30000);

it.skipIf(!available)("tracks actual uses separately from the captured stock, including reset", async () => {
  const app = await practice();
  const count = app.profile.itemCounts?.["Great Rage Potion"];
  expect(count).toBe(8);
  const potion = () => render(app).split('data-slot="61"')[1].split("</button>")[0];
  app.start("manual", 7);
  expect(potion()).toContain('class="stock">8</em>');
  app.pressKey("SHIFT-1");
  expect(potion()).toContain('class="stock">7</em>');
  expect(potion()).toContain("in bags at capture · 8 · 7 remaining");
  app.pressKey("SHIFT-1");
  expect(potion()).toContain('class="stock">7</em>');
  app.start("manual", 7);
  expect(potion()).toContain('class="stock">8</em>');
  app.back();
});

it.skipIf(!available)("leaves a successful use in the HUD while retaining each denied retry in Results", async () => {
  const app = await practice();
  reset(app, "berserker", true);
  app.pressKey("SHIFT-1");
  expect(useFrame.getState().press?.result.outcome).toBe("cast");
  app.step(0.5);
  for (let i = 0; i < 30; i++) {
    app.pressKey("SHIFT-1");
    expect(useFrame.getState().press?.result.reason).toBe("cooldown");
    app.step(0.196);
  }
  const potion = (lines: string[]) => lines.filter((line) => line.includes("Great Rage Potion"));
  const visible = potion(useFrame.getState().log);
  expect(visible).toHaveLength(2);
  expect(visible[0]).toContain("Great Rage Potion · cast");
  expect(visible[1]).toMatch(/^30× /);
  app.step(app.config.encounter.duration + 1);
  const raw = potion(app.report()!.inputLog);
  expect(raw).toHaveLength(31);
  expect(raw.at(-1)).toBe(visible[1].slice(4));
  app.back();
});

it.skipIf(!available).each([0.1, 0.196])("groups alternating out-of-range keys through six seconds at %s s intervals", async (gap) => {
  const app = await practice();
  app.start("manual", 7);
  app.step(0.2);
  const n = Math.ceil(6 / gap);
  for (let i = 0; i < n; i++) {
    app.pressKey(i % 2 ? "5" : "4");
    expect(useFrame.getState().press?.result.reason).toBe("out_of_range");
    app.step(gap);
  }
  const lines = useFrame.getState().log.filter((line) => line.includes("Out of"));
  expect(lines).toHaveLength(2);
  expect(lines.find((line) => line.includes("Whirlwind"))).toContain(Math.ceil(n / 2) + "× ");
  expect(lines.find((line) => line.includes("Bloodthirst"))).toContain(Math.floor(n / 2) + "× ");
  app.back();
});

it.skipIf(!available)("tracks exit and recovery without a key denial or stale error, respecting the saved opt-out", async () => {
  const app = await practice();
  const visible = () => render(app).includes("OUT OF RANGE");
  app.start("manual", 7);
  expect(app.profile.hud.foreverWarriorHud?.showOutOfRange).toBe(true);
  expect(visible()).toBe(true);
  app.profile.hud.foreverWarriorHud!.showOutOfRange = false;
  expect(visible()).toBe(false);
  app.profile.hud.foreverWarriorHud!.showOutOfRange = true;
  app.pressKey("ESCAPE");
  expect(visible()).toBe(false);
  app.pressKey("ALT-MOUSEWHEELDOWN");
  expect(visible()).toBe(true);
  app.pressKey("W");
  app.step(1.415);
  expect(app.state().distance).toBeGreaterThan(5);
  expect(visible()).toBe(true);
  app.step(0.03);
  app.releaseKey("W");
  expect(app.state().distance).toBeLessThan(5);
  expect(visible()).toBe(false);
  app.pressKey("S");
  app.step(0.1);
  app.releaseKey("S");
  expect(app.state().distance).toBeGreaterThan(5);
  expect(visible()).toBe(true);
  app.step(1.4);
  expect(visible()).toBe(true);
  app.pressKey("8");
  expect(useFrame.getState().refusal?.reason).toBe("out_of_range");
  expect(visible()).toBe(true);
  app.pressKey("W");
  app.step(0.12);
  app.releaseKey("W");
  expect(app.state().distance).toBeLessThan(5);
  expect(visible()).toBe(false);
  app.back();
});

it.skipIf(!available)("distinguishes mouseover, selection and automatic reacquisition", async () => {
  const app = await practice();
  reset(app, "defensive", true);
  app.pressKey("ALT-0");
  expect(render(app)).toContain('data-state="active" data-slot="34"');
  app.pressKey("ESCAPE");
  expect(useFrame.getState().selected).toBeNull();
  const cleared = render(app);
  expect(cleared).toContain('data-state="active" data-slot="34"');
  expect(cleared).toContain('data-state="mouseover" data-slot="35"');
  expect(cleared).toContain('data-state="select" data-slot="67"');
  expect(cleared).toContain('data-state="mouseover" data-slot="93"');
  expect(cleared).not.toContain('data-state="select" data-slot="89"');
  app.pressSlot(89);
  expect(useFrame.getState().selected).toBe("target");
  app.pressKey("ALT--");
  expect(render(app)).toContain('data-state="active" data-slot="35"');
  app.back();
});

it.skipIf(!available)("keeps macro counts off the bar while reporting empty bags and practice supply", async () => {
  const app = await practice();
  const button = () => render(app).match(/<button [^>]*data-slot="27"[^]*?<\/button>/)![0];
  app.start("manual", 7);
  expect(button()).toContain('data-state="no_stock"');
  expect(button()).not.toContain('class="stock"');
  expect(button()).toContain("None in bags");
  app.back();
  const config = structuredClone(app.config);
  config.consumables.dynamite = true;
  app.setup.apply(config);
  app.start("manual", 7);
  expect(button()).toContain("Supplied for practice");
  expect(button()).toContain("<strong>SIM</strong></em>");
  expect(button()).toContain("point at the ground");
  app.back();
  const alternate = structuredClone(config);
  alternate.consumables.dynamiteName = "Ez-Thro Dynamite II";
  alternate.consumables.dynamiteDamage = "[213.0,287.0]";
  app.setup.apply(alternate);
  app.start("manual", 7);
  expect(button()).toContain("Ez-Thro Dynamite II");
  expect(button()).not.toContain('class="stock"');
  expect(button()).not.toContain("in bags");
  app.back();
});

it.skipIf(!available)("shows direct bag counts, worn items and the actual Battle 9 action", async () => {
  const app = await practice();
  reset(app, "battle", false);
  const html = render(app);
  const slots = (attribute: string) => [...html.matchAll(/<button [^>]*data-slot="(\d+)"[^>]*>/g)]
    .filter(([tag]) => tag.includes(attribute))
    .map(([, slot]) => Number(slot));
  expect(slots("data-worn")).toEqual([31, 32, 52, 53]);
  expect(slots("data-stock")).toEqual([25, 26, 28, 29, 30, 36, 61, 63, 42]);
  expect(html).not.toContain("lock-mark off");
  const fearBreak = html.match(/<button [^>]*data-slot="81"[^]*?<\/button>/)![0];
  expect(fearBreak).toContain('data-command="berserker_stance"');
  expect(fearBreak).toContain('data-ready="true"');
  expect(fearBreak).toContain('data-paint="FearBreak"');
  app.pressSlot(81);
  expect(app.state().snapshot?.stance).toBe("berserker");
  const rage = render(app).match(/<button [^>]*data-slot="105"[^]*?<\/button>/)![0];
  expect(rage).toContain('data-command="berserker_rage"');
  expect(rage).toContain('data-paint="Berserker Rage"');
  app.back();
});

it.skipIf(!available)("keeps the state display but disables every action in autopilot", async () => {
  const app = await practice();
  app.start("autopilot", 7);
  app.step(8);
  const html = render(app, "autopilot");
  expect(html).toContain('class="action-bars" inert=""');
  expect(html.match(/Autopilot/g)).toHaveLength(1);
  expect(html.match(/<button [^>]* disabled=""/g)).toHaveLength(74);
  expect(html).not.toContain('data-ready="true"');
  app.back();
});

it.skipIf(!available)("draws the real player cast for Slam through its release and updates health", async () => {
  const app = await practice();
  reset(app, "berserker", true);
  app.pressKey("META-6");
  app.step(0.2);
  const draw = () => renderToStaticMarkup(
    <Units s={app.state().snapshot!} player={app.profile.character} level={63} />,
  );
  const snapshot = app.state().snapshot!;
  const player = snapshot.actors!.find((actor) => actor.id === "player")!;
  expect(snapshot.casts?.some((cast) => cast.actorId === "player" && cast.id === "slam")).toBe(true);
  expect(draw()).toContain('aria-label="Slam"');
  expect(draw()).toContain(Math.round(player.health) + " / " + Math.round(player.maxHealth));
  app.step(snapshot.castRemaining! + 0.01);
  expect(draw()).not.toContain('aria-label="Slam"');
  app.back();
});

it.skipIf(!available)("opens the live queue on both Sunder icons and accepts the next input", async () => {
  const app = await practice();
  reset(app, "berserker", true);
  app.pressKey("SHIFT-1");
  app.pressKey("5");
  app.step(1.2);
  const html = render(app);
  expect(app.state().snapshot!.commands.sunder_armor.queueable).toBe(true);
  expect(html).toMatch(/data-slot="104"[^>]*data-queueable="true"/);
  expect(html).toMatch(/aria-label="Sunder Armor"[^>]*data-queueable="true"/);
  app.pressKey("8");
  expect(useFrame.getState().press?.result.outcome).toBe("queued");
  app.step(0.4);
  expect(useFrame.getState().press?.result).toMatchObject({ command: "sunder_armor", outcome: "cast" });
  app.back();
});
