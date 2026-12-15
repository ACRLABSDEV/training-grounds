import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import type { CombatEvent } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { createPractice, useFrame } from "../controller";
import { wrap } from "../engine/wasmEngine";
import { atPull } from "../input/movementFixture";
import { buttons } from "./Bars";
import { pressBrightness, pressFeedback, readSignals } from "./pressFeedback";

it("lights on frame zero, stays bright for five frames and dims for one", () => {
  expect([0, 1, 2, 3, 4, 5, 6].map((n) => pressBrightness(n / 30))).toEqual([
    "bright",
    "bright",
    "bright",
    "bright",
    "bright",
    "dim",
    undefined,
  ]);
});

const pkg = resolve(process.env.TRAINER_WASM_DIR ?? "../engine-wasm/pkg", "forever_trainer_engine");
const profilePath = "../profile/profile.json";
const withEngine = it.skipIf(!existsSync(pkg + "_bg.wasm") || !existsSync(profilePath));

async function fight(plainRend = false, preparing = false) {
  const wasm = await import(pkg + ".js");
  wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
  const profile: Profile = JSON.parse(readFileSync(profilePath, "utf8"));
  if (plainRend) profile.slots[102] = profile.slots[78];
  const events: CombatEvent[] = [];
  const scene = {
    standIn: true,
    noGL: true,
    show(event: CombatEvent) { events.push(event); },
    frame() {},
    zoom() {},
    home() {},
  };
  const engine = wrap(wasm);
  const app = createPractice(preparing ? engine : atPull(engine), profile, false, scene, "?duration=60");
  app.start("manual", 7);
  app.fastForward(0.2);
  const feedback = pressFeedback(app);
  const stop = feedback.watch(buttons(app, "berserker", true));
  const now = () => {
    const s = app.state().snapshot!;
    return readSignals(app, feedback.useSignals.getState(), s.elapsed ?? s.t);
  };
  return {
    app,
    events,
    feedback,
    now,
    end() {
      stop();
      app.fastForward(60);
      app.back();
    },
  };
}

withEngine(
  "reflects rejections on the bar and beside the cues, including a repeat on the same frame",
  async () => {
    const { app, now, end } = await fight();
    try {
      app.pressKey("4");
      expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: undefined });
      app.pressKey("4");
      expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: "WAIT" });
      expect(now().message).toBe("Global cooldown · 1.5 s");
      app.fastForward(1.6);
      expect(now().message).toBeUndefined();
      app.pressKey("4");
      expect(now().message).toMatch(/^On cooldown · \d+\.\d s$/);
      app.pressKey("META-1");
      app.pressKey("5");
      expect(now().forSlot(77)?.tag).toBe("RAGE");
      expect(now().message).toMatch(/^Not enough rage · needs 30, has \d+$/);
    } finally {
      end();
    }
  },
);

withEngine("marks the competing attack busy and clears its hint as soon as Stop works", async () => {
  const { app, now, end } = await fight();
  try {
    app.pressKey("MOUSEWHEELUP");
    app.pressKey("MOUSEWHEELDOWN");
    expect(now().forSlot(146)?.tag).toBe("BUSY");
    expect(now().message).toBe("Heroic Strike queued · Stop (Shift+=), then Wheel down");
    app.pressKey("SHIFT-=");
    expect(now().forSlot(146)?.tag).toBeUndefined();
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("keeps explicit wheel cancellations separate from successful cast retries", async () => {
  const { app, now, end } = await fight();
  try {
    const config = structuredClone(app.config);
    config.session.repeatHeroicStrikeCancels = true;
    app.setup.apply(config);
    app.start("manual", 7);
    app.step(0.2);
    app.pressKey("MOUSEWHEELUP");
    expect(app.state().heroicStrikeQueued).toBe(true);
    app.step(0.058);
    app.pressKey("MOUSEWHEELUP");
    expect(app.state().heroicStrikeQueued).toBe(false);
    expect(useFrame.getState().press?.result.clearedSwing).toBe("heroic_strike");
    expect(useFrame.getState().press?.repeat).not.toBe(true);
    expect(now().forSlot(145)).toMatchObject({ flash: "bright", tag: undefined, held: false });
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("a previously queued Heroic Strike landing between two 4s keeps the Whirlwind confirmation", async () => {
  const { app, now, end } = await fight();
  try {
    const config = structuredClone(app.config);
    config.rotation.startingRage = 80;
    app.setup.apply(config);
    app.start("manual", 7);
    app.step(0.2);
    app.pressKey("MOUSEWHEELUP");
    for (let i = 0; i < 300 && app.state().swing!.main.remaining > 0.045; i++) app.step(1 / 60);
    expect(app.state().heroicStrikeQueued).toBe(true);
    app.pressKey("4");
    expect(useFrame.getState().press?.result).toMatchObject({ command: "whirlwind", outcome: "cast" });
    app.step(0.058);
    expect(useFrame.getState().press?.result).toMatchObject({ command: "heroic_strike", outcome: "cast" });
    app.pressKey("4");
    expect(useFrame.getState().press?.repeat).toBe(true);
    app.step(0.15);
    expect(now().forSlot(100)).toMatchObject({ flash: "dim", tag: undefined });
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("shows wrong stance for an unguarded Rend and clears it on restart", async () => {
  const { app, now, end } = await fight(true);
  try {
    app.pressKey("6");
    expect(now().message).toBe("Wrong stance");
    expect(now().forSlot(102)?.tag).toBe("STANCE");
    app.start("manual", 8);
    app.fastForward(0.25);
    expect(now().message).toBeUndefined();
    expect(now().forSlot(102)).toBeUndefined();
  } finally {
    end();
  }
});

withEngine(
  "holds the queued slot until the GCD, including when the player changes the queue",
  async () => {
    const { app, now, end } = await fight();
    try {
      app.pressKey("4");
      app.fastForward(1.21);
      app.pressKey("5");
      expect(now().forSlot(101)?.held).toBe(true);
      expect(now().held).toBe("bloodthirst");
      app.pressKey("8");
      expect(now().forSlot(101)?.held).toBe(false);
      expect(now().held).toBe("sunder_armor");
      expect(now().forSlot(104)?.held).toBe(true);
      app.fastForward(0.28);
      expect(now().forSlot(104)?.held).toBe(true);
      app.fastForward(0.02);
      expect(now().forSlot(104)?.held).toBe(false);
      expect(app.state().gcd?.remaining).toBeGreaterThan(1);
    } finally {
      end();
    }
  },
);

withEngine("keeps a short fallback when a refusal has no detail", async () => {
  const { app, end } = await fight();
  try {
    expect(readSignals(app, [{ key: 5, time: 0, reason: "rage" }], 0.2).message).toBe(
      "NOT ENOUGH RAGE",
    );
  } finally {
    end();
  }
});

withEngine(
  "reports the engine sentence in pre-pull and times flashes before the fight clock starts",
  async () => {
    const { app, now, end, feedback } = await fight(false, true);
    try {
      app.start("manual", 7);
      expect(app.state().snapshot?.phase).toBe("prepull");
      const range = app.lookup("whirlwind")?.maxRange === 8 ? "Out of range · needs 8 yd" : "Out of melee range";
      app.pressKey("4");
      expect(now().message).toBe(range);
      expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: "RANGE" });
      app.fastForward(0.2);
      expect(now().forSlot(100)?.flash).toBeUndefined();
      expect(now().message).toBe(range);
      app.pressKey("5");
      expect(now().message).toBe("Out of melee range");
      expect(now().forSlot(101)?.tag).toBe("RANGE");
      app.fastForward(1.3);
      expect(now().message).toBeUndefined();
      app.pressKey("META-1");
      feedback.press(74);
      expect(app.state().snapshot?.travel?.kind).toBe("charge");
      expect(now().forSlot(74)?.flash).toBe("bright");
    } finally {
      end();
    }
  },
);

withEngine(
  "uses the typed Execute sentence and tags the actual threshold with or without a detail",
  async () => {
    const { app, now, end, feedback } = await fight();
    try {
      feedback.press(103);
      expect(now().message).toBe("Wait for execute range");
      expect(now().forSlot(103)).toMatchObject({ tag: "20%", flash: "bright" });
      const legacy = readSignals(
        app,
        [{ key: 7, time: 0, reason: "unavailable", command: "execute" }],
        0.1,
      );
      expect(legacy.message).toBe("Execute needs 20% health or less");
      expect(legacy.forSlot(103)?.tag).toBe("20%");
      expect(
        readSignals(app, [{ key: 7, time: 0, reason: "unavailable", command: "overpower" }], 0)
          .message,
      ).toBe("Wait for a dodge");
    } finally {
      end();
    }
  },
);

withEngine("keeps a successful Whirlwind readable through two quick retries without dropping the attempts", async () => {
  const { app, now, events, end } = await fight();
  try {
    app.pressKey("4");
    app.step(0.058);
    app.pressKey("4");
    expect(useFrame.getState().press).toMatchObject({
      slot: 100,
      repeat: true,
      result: { command: "whirlwind", outcome: "denied", reason: "gcd" },
    });
    expect(now().message).toBeUndefined();
    expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: undefined });
    app.step(0.15);
    app.pressKey("4");
    expect(useFrame.getState().press?.repeat).toBe(true);
    expect(useFrame.getState().log.filter((s) => s.includes("Global cooldown"))).toHaveLength(0);
    expect(events.filter((e) => e.kind === "denied" && e.repeat)).toHaveLength(2);
    expect(now().forSlot(100)).toMatchObject({ flash: "dim", tag: undefined });
    app.step(0.195);
    app.pressKey("4");
    expect(now().message).toMatch(/^Global cooldown/);
    expect(now().forSlot(100)?.tag).toBe("WAIT");
    expect(useFrame.getState().log.filter((s) => s.includes("Global cooldown"))).toHaveLength(1);
    app.step(60);
    expect(app.report()?.inputLog.filter((s) => s.includes("Global cooldown"))).toHaveLength(3);
    expect(app.report()?.presses.filter((p) => p.reason === "gcd")).toHaveLength(3);
  } finally {
    end();
  }
});

withEngine("a missed or dodged Bloodthirst still acknowledges the cast on a repeated input", async () => {
  const { app, events, now, end } = await fight();
  const seen = new Set<string>();
  try {
    const config = structuredClone(app.config);
    config.rotation.startingRage = 80;
    config.gear = config.gear.filter(({ slot }) => slot === "mainHand" || slot === "offHand");
    app.setup.apply(config);
    for (let seed = 1; seed <= 192 && seen.size < 2; seed++) {
      events.length = 0;
      app.start("manual", seed);
      app.step(0.2);
      app.pressKey("5");
      const hit = events.find((event) => event.kind === "damage" && event.source === "bloodthirst");
      if (hit?.kind !== "damage" || (hit.outcome !== "miss" && hit.outcome !== "dodge")) continue;
      expect(hit.amount).toBe(0);
      expect(useFrame.getState().press?.result.outcome).toBe("cast");
      app.step(0.1);
      app.pressKey("5");
      expect(useFrame.getState().press).toMatchObject({
        repeat: true,
        result: { command: "bloodthirst", outcome: "denied", reason: "gcd" },
      });
      expect(now().message).toBeUndefined();
      expect(now().forSlot(101)).toMatchObject({ flash: "bright", tag: undefined });
      seen.add(hit.outcome);
    }
    expect(seen).toEqual(new Set(["miss", "dodge"]));
  } finally {
    end();
  }
});

withEngine("a queued release acknowledges the cast and starts its own retry window", async () => {
  const { app, now, end } = await fight();
  try {
    app.pressKey("4");
    app.step(1.2);
    app.pressKey("8");
    expect(now().held).toBe("sunder_armor");
    app.step(0.35);
    expect(useFrame.getState().press).toMatchObject({
      slot: 104,
      result: { command: "sunder_armor", outcome: "cast" },
    });
    expect(now().forSlot(104)).toMatchObject({ flash: "bright", held: false });
    app.pressKey("8");
    expect(useFrame.getState().press?.repeat).toBe(true);
    expect(now().message).toBeUndefined();
    app.pressKey("5");
    expect(useFrame.getState().press?.repeat).toBe(false);
    expect(now().message).toBeTruthy();
  } finally {
    end();
  }
});

withEngine("marks a queued attack refused at release on the same key in the new stance", async () => {
  const { app, now, events, end } = await fight();
  try {
    app.pressKey("8");
    app.step(1.2);
    app.pressKey("4");
    expect(now().held).toBe("whirlwind");
    app.pressKey("META-1");
    expect(app.state().stance).toBe("battle");
    app.step(0.35);
    expect(now().held).toBeUndefined();
    expect(now().message).toBe("Wrong stance");
    expect(now().forSlot(76)).toMatchObject({ flash: "bright", tag: "STANCE", held: false });
    expect(events.at(-1)).toMatchObject({
      kind: "denied", command: "whirlwind", reason: "stance", repeat: false,
    });
  } finally {
    end();
  }
});

withEngine("a stance change and a second 4 cast Whirlwind before the repeated tap", async () => {
  const { app, events, now, end } = await fight();
  try {
    app.pressKey("META-1");
    app.step(1.1);
    app.pressKey("4");
    expect(app.state().stance).toBe("berserker");
    app.step(0.058);
    app.pressKey("4");
    expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: undefined });
    app.step(0.15);
    app.pressKey("4");
    expect(events.filter((e) => e.kind === "cast" && e.command === "whirlwind")).toHaveLength(1);
    expect(useFrame.getState().press?.repeat).toBe(true);
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("retires WAIT when the queue opens, before the previous GCD ends", async () => {
  const { app, now, end } = await fight();
  try {
    app.pressKey("4");
    app.step(0.91);
    app.pressKey("8");
    expect(now().message).toBe("Global cooldown · 0.6 s");
    app.step(0.176);
    expect(now().message).toBe("Global cooldown · 0.4 s");
    expect(now().forSlot(104)?.tag).toBe("WAIT");
    app.step(0.05);
    expect(app.state().gcd?.remaining).toBeGreaterThan(0);
    expect(now().message).toBeUndefined();
    expect(now().forSlot(104)?.tag).toBeUndefined();
    app.pressKey("8");
    expect(now().held).toBe("sunder_armor");
  } finally {
    end();
  }
});

withEngine("with queueing off, still groups retries but keeps WAIT until the actual unlock", async () => {
  const { app, now, end } = await fight();
  try {
    const config = structuredClone(app.config);
    config.session.queueWindowMs = 0;
    app.setup.apply(config);
    app.start("manual", 7);
    app.step(0.2);
    app.pressKey("4");
    app.step(0.208);
    app.pressKey("4");
    expect(useFrame.getState().press?.repeat).toBe(true);
    expect(now().message).toBeUndefined();
    app.step(0.9);
    app.pressKey("8");
    app.step(0.25);
    expect(now().forSlot(104)?.tag).toBe("WAIT");
    expect(now().message).toBe("Global cooldown · 0.1 s");
    app.step(0.15);
    expect(now().forSlot(104)?.tag).toBeUndefined();
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("keeps a cursor refusal readable while the underlying item remains usable", async () => {
  const { app, now, end } = await fight();
  try {
    const config = structuredClone(app.config);
    config.consumables.dynamite = true;
    app.setup.apply(config);
    app.start("manual", 43);
    app.step(2);
    app.pressKey("ALT-3");
    expect(now().message).toBe("Point at the ground in the yard");
    app.step(0.6);
    expect(now().message).toBe("Point at the ground in the yard");
    app.step(0.61);
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine("a successful equip on the same key leaves the stance failure visible", async () => {
  const { app, now, end } = await fight();
  try {
    app.pressKey("META-2");
    expect(app.state().stance).toBe("defensive");
    app.step(0.1);
    app.pressKey("META-3");
    expect(app.state().stance).toBe("defensive");
    expect(app.state().equipment?.shield).toBe(false);
    expect(now().message).toMatch(/^On cooldown/);
    expect(useFrame.getState().press?.result.command).toBe("equip_frostbite");
  } finally {
    end();
  }
});

withEngine.each([0.1, 0.196])(
  "keeps every denied key visible locally without restarting a six-second warning at %ss intervals",
  async (interval) => {
    const { app, now, end, events } = await fight(false, true);
    try {
      const presses = Math.ceil(6 / interval);
      for (let i = 0; i < presses; i++) {
        const key = i % 2 ? "5" : "4";
        app.pressKey(key);
        const signal = now();
        expect(signal.forSlot(i % 2 ? 101 : 100)).toMatchObject({ tag: "RANGE", flash: "bright" });
        if ((i - i % 2) * interval < 1.2 - 1e-8) expect(signal.message).toMatch(/^Out of/);
        if ((i - i % 2) * interval > 1.2 + 1e-8) expect(signal.message).toBeUndefined();
        app.step(interval);
      }
      expect(events.filter((event) => event.kind === "denied")).toHaveLength(presses);
      app.step(1.21);
      app.pressKey("5");
      expect(now().message).toBe("Out of melee range");
    } finally {
      end();
    }
  },
);

withEngine("leaves passive Rapid Regeneration outside active press and refusal feedback", async () => {
  const { app, now, events, end } = await fight();
  try {
    app.pressKey("4");
    const previous = useFrame.getState().press;
    const confirmation = now().forSlot(100);
    expect(confirmation?.flash).toBe("bright");
    const start = events.length;
    app.pressKey("SHIFT-META-1");
    expect(useFrame.getState().press).toBe(previous);
    expect(now().forSlot(100)).toEqual(confirmation);
    expect(now().forSlot(37)).toBeUndefined();
    expect(events).toHaveLength(start);
    expect(now().message).toBeUndefined();
    app.pressSlot(37);
    expect(now().forSlot(37)).toBeUndefined();
    expect(events).toHaveLength(start);
    expect(now().message).toBeUndefined();
  } finally {
    end();
  }
});

withEngine.each([false, true])(
  "depresses the key again at 8 and 16 frames without overwriting the accepted result (out of range %s)",
  async (outside) => {
    const { app, now, end, events } = await fight(false, outside);
    try {
      for (let i = 0; i <= 20; i++) {
        if (i) app.step(1 / 60);
        if (i % 8 === 0) {
          expect(now().forSlot(100)?.tap).toBeUndefined();
          app.pressKey("4");
          expect(now().forSlot(100)?.tap).toBe("down");
          expect(now().forSlot(100)?.tag).toBe(outside ? "RANGE" : undefined);
        }
        if (i % 8 === 3) expect(now().forSlot(100)?.tap).toBe("lift");
        if (i % 8 === 6) expect(now().forSlot(100)?.tap).toBeUndefined();
        if (!outside) expect(now().message).toBeUndefined();
      }
      expect(events.filter((e) => e.kind === "denied")).toHaveLength(outside ? 3 : 2);
      if (!outside) expect(events.filter((e) => e.kind === "denied" && e.repeat)).toHaveLength(2);
    } finally {
      end();
    }
  },
);

withEngine("separates the tap on a queued key from its later automatic confirmation", async () => {
  const { app, now, end } = await fight();
  try {
    app.pressKey("4");
    app.step(1.2);
    app.pressKey("8");
    expect(now().forSlot(104)).toMatchObject({ tap: "down", held: true });
    app.step(0.32);
    expect(now().forSlot(104)).toMatchObject({ tap: undefined, flash: "bright", held: false });
    app.pressKey("8");
    expect(now().forSlot(104)).toMatchObject({ tap: "down", tag: undefined, flash: "bright" });
  } finally {
    end();
  }
});
