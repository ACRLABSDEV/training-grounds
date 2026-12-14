import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Profile } from "../../../contracts/profile";
import { createPractice } from "../controller";
import { wrap } from "../engine/wasmEngine";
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

const pkg = process.cwd() + "/../engine-wasm/pkg/forever_trainer_engine";
const profilePath = "../profile/profile.json";
const withEngine = it.skipIf(!existsSync(pkg + "_bg.wasm") || !existsSync(profilePath));

async function fight(plainRend = false) {
  const wasm = await import(pkg + ".js");
  wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
  const profile: Profile = JSON.parse(readFileSync(profilePath, "utf8"));
  if (plainRend) profile.slots[102] = profile.slots[78];
  const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
  const app = createPractice(wrap(wasm), profile, false, scene, "?duration=60");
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
    const { app, now, end, feedback } = await fight();
    try {
      app.start("manual", 7);
      if (app.state().snapshot?.phase !== "prepull") return;
      app.pressKey("4");
      expect(now().message).toBe("Out of melee range");
      expect(now().forSlot(100)).toMatchObject({ flash: "bright", tag: "RANGE" });
      app.fastForward(0.2);
      expect(now().forSlot(100)?.flash).toBeUndefined();
      expect(now().message).toBe("Out of melee range");
      app.fastForward(1.1);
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
