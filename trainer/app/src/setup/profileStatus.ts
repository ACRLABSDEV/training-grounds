import type { App } from "../controller";
import type { TrainerConfig } from "../../../contracts/engine";
import type { Profile } from "../../../contracts/profile";
import { changedSlots } from "./catalog";
import { slots } from "./config";

export function gearStatus(source: Profile, config: TrainerConfig) {
  const { gear, talents } = source;
  const differences = changedSlots(gear.worn, config.gear, Object.keys(slots));
  const worn = gear.worn.length > 0 && !differences.length;
  const previous = !worn && gear.previous?.worn.length && !changedSlots(gear.previous.worn, config.gear, Object.keys(slots)).length
    ? gear.previous.capturedAt : undefined;
  const planned = !worn && !previous && !!gear.planned?.length && !changedSlots(gear.planned, config.gear, Object.keys(slots)).length;
  const spec = talents.saved.spec[0].toUpperCase() + talents.saved.spec.slice(1);
  const label = worn ? `Worn ${spec} gear` : previous ? `Earlier ${spec} gear from ${previous}` :
    planned ? "Earlier Fury plan" : undefined;
  return { differences, worn, previous, planned, label, spec };
}

export function profileStatus({ source, current, defaults }: App["setup"]) {
  const { talents } = source;
  const { config, confirmed, reviewed } = current;
  const { differences, worn, previous, planned, label, spec } = gearStatus(source, config);
  const wasFury = talents.saved.spec === "fury";
  const custom = config.talents !== talents.trainer.string;
  const saved = talents.trainer.origin === "saved" && !custom;
  const raceChanged = config.race !== defaults.race;
  const points = config.talents.split("-");
  const spread = [0, 1, 2].map((i) => [...(points[i] ?? "")].reduce((sum, rank) => sum + Number(rank), 0)).join("/");
  const characterMatch = saved && worn && !raceChanged;
  const talentLabel = saved ? "Saved talents" : confirmed ? "You confirmed these talents" : custom ? "Custom talents" : "Assumed Fury talents";
  const gearLabel = label ?? (reviewed ? "You reviewed this practice set" : "Unreviewed practice gear");
  return { characterMatch, differences, gearLabel, planned, previous, raceChanged, saved, spec, spread, talentLabel, wasFury, worn };
}
