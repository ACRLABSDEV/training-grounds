import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createSetup } from "../setup/config";
import { wrap } from "../engine/wasmEngine";
import { sunderChange, visibleAdvice } from "./advice";

const pkg = (process.env.TRAINER_TEST_ENGINE ?? process.cwd() + "/../engine-wasm/pkg") + "/forever_trainer_engine";

const profilePath = "../profile/profile.json";
const runs = [1, 5, 7, 42, 99].flatMap((seed) =>
  ["script", "wait", "battle"].map((mode) => ({ mode, seed })),
);

it.skipIf(!existsSync(pkg + "_bg.wasm") || !existsSync(profilePath)).each(runs)(
  "checks highlights against live advisor decisions across a manual rotation, $mode seed $seed",
  async ({ mode, seed }) => {
    const wasm = await import(pkg + ".js");
    wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
    const engine = wrap(wasm);
    const profile = JSON.parse(readFileSync(profilePath, "utf8"));
    const config = createSetup(engine, profile, "?duration=60").current.config;
    const fight = engine.createSession(config, seed, "manual");
    fight.start();
    if (mode === "battle") fight.press("battle_stance");
    let change = sunderChange(fight.snapshot());
    const differences = [];
    const picks = new Set<string>();
    try {
      for (let i = 0; i < 590; i++) {
        fight.advance(0.1);
        const s = fight.snapshot();
        const command = fight.advise();
        change = sunderChange(s, change);
        const highlight = visibleAdvice(s, config, change);
        if (highlight !== command)
          differences.push([s.t, command, highlight, s.stance, Math.floor(s.rage)]);
        if (command && mode !== "wait") {
          picks.add(command);
          if (s.commands[command]?.reason === "stance") fight.press("battle_stance");
          fight.press(command);
        }
        if (
          mode === "script" &&
          s.stance === "battle" &&
          !command &&
          s.commands.berserker_stance.usable
        )
          fight.press("berserker_stance");
      }
    } finally {
      fight.dispose();
    }
    expect(differences.slice(0, 10)).toEqual([]);
    if (mode !== "wait") expect(picks.size).toBeGreaterThanOrEqual(4);
  },
);
