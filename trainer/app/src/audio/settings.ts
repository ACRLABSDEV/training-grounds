import { defaultVolume } from "./catalog";

const key = "forever.trainer.sound.v1";

export type Settings = { volume: number; muted: boolean };

export function readSettings() {
  const defaults: Settings = { volume: defaultVolume, muted: false };
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof value?.volume !== "number" || !Number.isFinite(value.volume) || value.volume < 0 || value.volume > 100)
      return defaults;
    return { volume: Math.round(value.volume), muted: value.muted === true };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(key, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
