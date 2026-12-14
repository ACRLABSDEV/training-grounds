import { afterEach, expect, it, vi } from "vitest";
import { defaultVolume } from "./catalog";
import { readSettings, saveSettings } from "./settings";

afterEach(() => vi.unstubAllGlobals());

it("keeps mute independent of the level, including stored zero", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
  });
  for (const settings of [{ volume: 35, muted: true }, { volume: 35, muted: false }, { volume: 0, muted: false }]) {
    expect(saveSettings(settings)).toBe(true);
    expect(readSettings()).toEqual(settings);
  }
});

it("does not amplify the mixer after bad data or require permission to store preferences", () => {
  const defaults = { volume: defaultVolume, muted: false };
  for (const value of ["NaN", "null", '{"volume":500}', '{"volume":-5}', '{"volume":"75"}']) {
    vi.stubGlobal("localStorage", { getItem: () => value });
    expect(readSettings()).toEqual(defaults);
  }
  const unavailable = () => { throw Error("blocked"); };
  vi.stubGlobal("localStorage", { getItem: unavailable, setItem: unavailable });
  expect(readSettings()).toEqual(defaults);
  expect(saveSettings({ volume: 25, muted: true })).toBe(false);
});
