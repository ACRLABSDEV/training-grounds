import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { mockEngine } from "../engine/mockEngine";
import { Units } from "./Units";

it("shows the player alone before combat and mirrors the dummy, auras, level and player's rage in combat", () => {
  const player = { name: "Quanta", level: 60, race: "Troll", class: "Warrior" };
  const session = mockEngine.createSession(mockEngine.defaultConfig("troll"), 42, "manual");
  const before = renderToStaticMarkup(<Units s={session.snapshot()} player={player} level={63} />);
  expect(before).toContain("<b>60</b>");
  expect(before).not.toContain("Training dummy");
  session.start();
  const s = {
    ...session.snapshot(),
    rage: 56,
    targetHealthPct: 0.375,
    auras: [{ id: "flurry", name: "Flurry", remaining: 7.4, stacks: 3 }],
    targetAuras: [{ id: "rend", name: "Rend", remaining: 8.2, stacks: 1 }],
  };
  const active = renderToStaticMarkup(<Units s={s} player={player} level={63} />);
  expect(active.match(/>Quanta</g)).toHaveLength(2);
  expect(active.match(/>Training dummy</g)).toHaveLength(2);
  expect(active.match(/>63</g)).toHaveLength(2);
  expect(active.match(/width:37.5%"/g)).toHaveLength(2);
  expect(active.match(/width:56%"/g)).toHaveLength(2);
  expect(active.match(/aria-label="Rend"/g)).toHaveLength(2);
  expect(active).toContain("<b>9</b>");
  expect(active).toContain('<b>8 s</b><span class="stacks">3</span>');
  session.dispose();
});
