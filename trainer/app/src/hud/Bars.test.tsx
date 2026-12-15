import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import { createPractice } from "../controller";
import { mockEngine } from "../engine/mockEngine";
import { Bars, buttons } from "./Bars";
import { cueSettings } from "./Cues";
import { layout } from "./layout";

const path = "../profile/profile.json";
function practice() {
  const profile: Profile = JSON.parse(readFileSync(path, "utf8"));
  const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
  return createPractice(mockEngine, profile, false, scene, "");
}

it.skipIf(!existsSync(path))(
  "places the owner's five 12-slot bars, compact bar and auxiliary buttons",
  () => {
    const app = practice();
    const groups = buttons(app, "berserker", true);
    const cells = Object.fromEntries(groups.map(({ id, cells }) => [id, cells]));
    expect(groups.map((g) => g.cells.length)).toEqual([12, 12, 12, 12, 12, 9, 3, 2]);
    for (const [id, prefix, x, y] of [
      ["main", "", 0.177, 0.961],
      ["right", "a-", 0.189, 0.863],
      ["bottomLeft", "s-", 0.189, 0.903],
      ["left", "s-m-", 0.503, 0.863],
      ["bottomRight", "m-", 0.503, 0.903],
    ] as const) {
      expect(layout[id]).toMatchObject({ left: x, top: y, cell: 0.023 });
      expect(cells[id].map((c) => c.bind)).toEqual([..."1234567890-="].map((n) => prefix + n));
    }
    expect(cells.left.filter((c) => !c.name).map((c) => c.bind)).toEqual([
      "s-m-9",
      "s-m-0",
      "s-m-=",
    ]);
    expect(cells.bar5.map((c) => c.bind)).toEqual([
      "Mous...",
      "Mous...",
      "m-Mo...",
      "m-Mo...",
      "F",
      "G",
      "X",
      "",
      "",
    ]);
    expect(cells.bar5.slice(0, 2).map((c) => c.macro)).toEqual(["Heroi...", "Cleave"]);
    expect(cells.bar5.slice(0, 4).map((c) => c.wheel)).toEqual([
      "Wheel up", "Wheel down", "Command + Wheel up", "Command + Wheel down",
    ]);
    expect(cells.main[4]).toMatchObject({ macro: "Strike", name: "Bloodthirst", slot: 101 });
    expect(cells.main[2]).toMatchObject({ macro: "OP...", name: "Overpower" });
    expect(cells.bottomRight[5]).toMatchObject({ macro: "ToS...", macroName: "Slam" });
    expect(cells.stances.map((c) => c.slot)).toEqual([49, 50, 51]);
    expect(cells.trinkets.map((c) => [c.slot, c.name])).toEqual(
      app.profile.talents.saved.spec === "fury"
        ? [[53, "Greater Insignia of the Horde"], [52, "Diamond Flask"]]
        : [[53, "Heart of Wyrmthalak"], [52, "Darkmoon Card: Maelstrom"]],
    );
    const battleRows = buttons(app, "battle", true);
    const battle = battleRows.find((g) => g.id === "main")!;
    expect(battleRows.find((g) => g.id === "stances")?.cells[2].slot).toBe(51);
    expect(battle.cells[2]).toMatchObject({ macro: "Ove...", name: "Overpower", slot: 75 });
  },
);

it.skipIf(!existsSync(path))(
  "keeps labels visible during cooldowns and retains keys on empty slots",
  () => {
    const app = practice();
    app.start("manual", 42);
    app.fastForward(0);
    app.pressKey("5");
    const html = renderToStaticMarkup(<Bars app={app} s={app.state().snapshot!} mode="manual" />);
    const button = (slot: number) => html.split(`data-slot="${slot}"`)[1].split("</button>")[0];
    expect(button(101)).toContain("<b>6</b><small>5</small><span>Strike</span>");
    expect(button(101)).toContain('data-countdown="true" data-sweep="true"');
    expect(button(45)).toContain("<small>s-m-9</small>");
    expect(button(45)).not.toContain("<svg");
    expect(button(151)).toContain("<small>X</small>");
    app.fastForward(180);
    app.back();
  },
);

it.skipIf(!existsSync(path))(
  "highlights the active stance in both rows, lights Overpower, and draws pictures on every filled slot",
  () => {
    const app = practice();
    app.start("manual", 43);
    app.fastForward(0);
    const s = { ...app.state().snapshot!, overpowerWindow: 1.9 };
    const render = () => renderToStaticMarkup(<Bars app={app} s={s} mode="manual" />);
    const berserker = render();
    expect(berserker.match(/data-state="active" data-slot="51"/g)).toHaveLength(2);
    expect(berserker).toContain('data-state="stance" data-slot="99" data-highlight="opportunity"');
    expect(berserker.split('data-slot="99"')[1].split("</button>")[0]).toContain('class="lock-mark stance"');
    expect(berserker.match(/<button /g)).toHaveLength(74);
    expect(berserker.match(/class="picture"/g)).toHaveLength(69);
    expect(berserker).not.toContain("<strong>");
    const rapid = berserker.match(/<button [^>]*data-slot="37"[^>]*>/)![0];
    expect(rapid).toContain('data-state="passive"');
    expect(rapid).toContain('data-ready="false"');
    expect(rapid).toContain('disabled=""');
    expect(rapid).toContain("Rapid Regeneration · Passive");
    expect(rapid).toContain("No button press required.");
    expect(berserker.split('data-slot="37"')[1].split("</button>")[0]).not.toContain("lock-mark");
    s.stance = "battle";
    const battle = render();
    expect(battle.match(/data-state="active" data-slot="49"/g)).toHaveLength(2);
    expect(battle).not.toContain('data-state="active" data-slot="51"');
    expect(battle).toContain('data-slot="75" data-highlight="opportunity"');
    app.fastForward(180);
    app.back();
  },
);

it.skipIf(!existsSync(path))(
  "keeps the clock at zero until the pull and marks distance while moving",
  () => {
    const app = practice();
    app.start("manual", 42);
    app.fastForward(0);
    const s = app.state().snapshot!;
    const prep = renderToStaticMarkup(
      <Bars app={app} mode="manual" s={{ ...s, t: 8, phase: "prepull", distance: 15 }} />,
    );
    expect(prep).toContain("Pre-pull<span>15 yd</span><b>0:00 /");
    expect(prep).toContain('data-state="out_of_range" data-slot="101" data-range="out"');
    expect(prep).not.toContain('data-slot="62" data-range="out"');
    expect(prep).not.toContain("data-combat");
    const travel = { kind: "charge" as const, from: 15, to: 4.5, start: 8, duration: 0.5 };
    const pulling = renderToStaticMarkup(
      <Bars app={app} mode="manual" s={{ ...s, phase: "fight", distance: 4.8, travel }} />,
    );
    expect(pulling).toContain("charge<span>4.8 yd</span><b>0:00 /");
    expect(pulling).toContain('data-state="out_of_range" data-slot="101"');
    const arrived = renderToStaticMarkup(
      <Bars app={app} mode="manual" s={{ ...s, t: 3, phase: "fight", distance: 4.5, inMelee: true }} />,
    );
    expect(arrived).toContain("manual<span>4.5 yd</span><b>0:03 /");
    expect(arrived).toContain('data-state="ready" data-slot="101"');
    expect(arrived).toContain('data-state="not modeled" data-slot="62" data-range="out"');
    expect(arrived).toContain('data-combat="true"');
    app.fastForward(180);
    app.back();
  },
);

it.skipIf(!existsSync(path))(
  "puts one mask on both views of the same ability and keeps the underlying reason visible",
  () => {
    const app = practice();
    app.start("manual", 5);
    app.fastForward(0);
    const snapshot = app.state().snapshot!;
    const s = {
      ...snapshot,
      rage: 52,
      gcd: { total: 1.5, remaining: 0.75 },
      advised: "Sunder Armor",
    };
    const settings = cueSettings(app.profile.hud, app.lookup);
    const draw = () =>
      renderToStaticMarkup(<Bars app={app} s={s} mode="manual" settings={settings} />);
    const html = draw();
    for (const label of [
      'data-slot="101"',
      'aria-label="Bloodthirst"',
      'data-slot="104"',
      'aria-label="Sunder Armor"',
    ]) {
      const icon = html.split(label)[1].split(/<\/(?:button|div)>/)[0];
      expect(icon.match(/class="sweep"/g)).toHaveLength(1);
      expect(icon).toContain("transparent 180deg");
    }
    expect(html).toContain('data-state="ready" data-slot="104" data-highlight="advised"');
    expect(html).toContain('aria-label="Sunder Armor" data-highlight="advised"');
    expect(html).toContain('data-state="unavailable" aria-label="Execute"');
    expect(html).toContain('data-state="unavailable" data-slot="103"');
    for (const id of [99, 103]) {
      const locked = html.split(`data-slot="${id}"`)[1].split("</button>")[0];
      expect(locked).toContain('class="lock-mark waiting"');
      expect(locked).toContain('data-sweep="true"');
      expect(locked).not.toContain('data-countdown');
    }
    const idle = renderToStaticMarkup(
      <Bars app={app} mode="manual" s={{ ...s, gcd: { total: 1.5, remaining: 0 } }} settings={settings} />,
    );
    for (const label of ['data-slot="104"', 'aria-label="Sunder Armor"']) {
      const icon = idle.split(label)[1].split(/<\/(?:button|div)>/)[0];
      expect(icon).toContain('class="sweep"');
      expect(icon).not.toContain("data-sweep");
      expect(icon).not.toContain("conic-gradient");
    }
    const end = renderToStaticMarkup(<Bars app={app} mode="manual" s={{ ...s, t: s.duration }} />);
    expect(end).toContain('class="action-bars" inert=""');
    expect(end.match(/Practice complete/g)).toHaveLength(1);
    s.commands = {
      ...s.commands,
      Bloodthirst: { usable: false, reason: "gcd", cooldown: { total: 6, remaining: 0 } },
    };
    s.rage = 16;
    const low = draw();
    expect(low).toContain('data-state="rage" aria-label="Bloodthirst"');
    expect(low).toContain('data-state="rage" data-slot="101"');
    app.fastForward(180);
    app.back();
  },
);
