import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import { wrap } from "../engine/wasmEngine";
import { createPractice } from "../controller";
import { atPull } from "../input/movementFixture";
import { Cues, cueSettings, windows } from "./Cues";

const pkg = (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") + "/forever_trainer_engine";
const path = "../profile/profile.json";
const available = existsSync(path) && existsSync(pkg + "_bg.wasm");

it.skipIf(!available)(
  "renders the imported rows, live casts, reminders, rage and queue through the practice controller",
  async () => {
    const engine = await import(pkg + ".js");
    engine.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const profile: Profile = JSON.parse(readFileSync(path, "utf8"));
    const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
    const app = createPractice(wrap(engine), profile, false, scene, "");
    app.setup.apply({ ...app.config, rotation: { ...app.config.rotation, ownBattleShout: false } });
    app.start("manual", 42);
    const settings = cueSettings(profile.hud, app.lookup);
    const render = () =>
      renderToStaticMarkup(<Cues s={app.state().snapshot!} settings={settings} />);
    const before = render();
    expect(before).toContain("opacity:0.15");
    expect(before).not.toMatch(/class="(heroic|reminder|cue shout)"/);
    expect([...before.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "Reckless Swings",
      "Bloodrage",
      "Intercept",
      "Berserker Rage",
      "Death Wish",
      "Recklessness",
      "Sunder Armor",
      "Demoralizing Shout",
      "Hamstring",
      "Rend",
      "Battle Shout",
      "Flurry",
      "Enrage",
      "Bloodthirst",
      "Whirlwind",
      "Heroic Strike",
      "Cleave",
      "Execute",
      "Pummel",
    ]);
    app.fastForward(0);
    expect(app.state().phase).toBe("prepull");
    app.pressKey("X");
    expect(render()).toContain("opacity:1");
    app.pressKey("G");
    app.fastForward(1.6);
    app.pressKey("SHIFT-1");
    app.pressKey("2");
    app.fastForward(0.6);
    expect(app.state().phase).toBe("fight");
    const start = render();
    expect(start).toContain("BATTLE SHOUT!");
    expect(start.split('aria-label="Sunder Armor"')[1].split("</div>")[0]).toContain("cue-dash");
    expect(start).toContain('class="heroic" data-state="ready"');
    app.pressKey("5");
    expect(render()).toMatch(/data-state="cooling" aria-label="Bloodthirst"[^]*?<b>6<\/b>/);
    app.fastForward(6.1);
    app.pressKey("META-MOUSEWHEELUP");
    const buffed = render();
    expect(buffed).toContain("<b>3:00</b>");
    expect(buffed).not.toContain("BATTLE SHOUT!");
    expect(buffed.split('aria-label="Sunder Armor"')[1].split("</div>")[0]).not.toContain(
      "cue-dash",
    );
    app.pressKey("MOUSEWHEELUP");
    const queued = render();
    expect(queued).toContain('class="heroic" data-state="queued"');
    const rage = app.state().snapshot!.rage;
    expect(queued).toContain(`<i style="width:${rage}%"></i><b>${Math.floor(rage)}</b>`);
    expect(queued).toContain("rgb(255, 209, 0)");
    expect(queued).toContain("rgb(82, 158, 217)");
    app.fastForward(180);
    expect(render()).toContain("opacity:0.15");
    expect(render()).not.toContain('class="heroic"');
    app.back();
  },
);

it.skipIf(!available)(
  "uses the saved popup position and Heroic Strike threshold independently of cost",
  async () => {
    const engine = await import(pkg + ".js");
    engine.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const profile: Profile = JSON.parse(readFileSync(path, "utf8"));
    const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
    const app = createPractice(atPull(wrap(engine)), profile, false, scene, "?duration=60");
    app.start("manual", 5);
    app.fastForward(0.02);
    const settings = cueSettings(profile.hud, app.lookup);
    expect(settings.popup).toEqual({ x: 0, y: 110, scale: 1 });
    const s = app.state().snapshot!;
    const draw = (rage: number, queued = false) =>
      renderToStaticMarkup(
        <Cues
          s={{
            ...s,
            t: 54.76,
            rage,
            heroicStrikeQueued: queued,
            overpowerWindow: 3.42,
            inExecute: true,
          }}
          settings={settings}
        />,
      );
    expect(draw(13)).toContain('class="heroic" data-state="unavailable"');
    expect(draw(39.99, true)).toContain('class="heroic" data-state="unavailable"');
    expect(draw(40)).toContain('class="heroic" data-state="ready" data-pulse="true"');
    expect(draw(41, true)).toContain('class="heroic" data-state="queued"');
    expect(draw(41)).not.toContain('class="queued-swing"');
    expect(draw(39.99, true)).toContain('class="queued-swing" aria-label="Heroic Strike queued"');
    expect(draw(41, true)).toContain('class="queued-icon" aria-label="Heroic Strike on next swing"');
    const cleave = renderToStaticMarkup(
      <Cues s={{ ...s, cleaveQueued: true }} settings={settings} />,
    );
    expect(cleave).toContain('data-state="queued" aria-label="Cleave"');
    expect(cleave).toContain('class="queued-swing" aria-label="Cleave queued"');
    expect(cleave).toContain("rgb(51, 230, 51)");
    const stopped = renderToStaticMarkup(
      <Cues s={{ ...s, autoAttacking: false, rage: 24 }} settings={settings} />,
    );
    expect(stopped).toContain("24 · Auto attack off");
    expect(stopped).not.toContain('class="swings"');
    expect(cleave).toContain('class="swings"');
    expect(draw(41)).toContain("<strong>Overpower</strong><b>3.5s</b>");
    expect(draw(41)).toContain("<strong>Execute</strong><b>5.3s</b>");
    expect(windows({ ...s, t: s.duration, inExecute: true, overpowerWindow: 2 }, settings)).toEqual([]);
    settings.heroic.threshold = 55;
    expect(draw(54)).toContain('class="heroic" data-state="unavailable"');
    app.fastForward(60);
    app.back();
  },
);
