import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { Profile } from "../../../contracts/profile";
import type { EncounterEvent } from "../../../contracts/engine";
import { createPractice } from "../controller";
import { Start } from "../screens/Start";
import { createSetup, editField, editGear, practiceGear, withGear } from "./config";
import { markerIssue, markerTime, withMarker } from "./markers";
import { keyName, movementKeys, practiceKeys } from "./opening";
import { profileStatus } from "./profileStatus";
import { referenceKey } from "./reference";
import { bagStatus, practiceConfig } from "./stock";
import { GearReview } from "./Gear";
import { practiceNotes } from "./PracticeNotes";
import { earlierFuryCapture, furyCapture, passThrough } from "./evidence";
import { engine, profile } from "./testEngine";

const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
const latest = profile.capturedAt === furyCapture;
const early: EncounterEvent = { id: "Check position", kind: "marker", trigger: { kind: "time", at: 1.5 } };
const late: EncounterEvent = { id: "Final quarter", kind: "marker", trigger: { kind: "health", remaining: 0.25 } };

function storage() {
  const records = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
      removeItem: (key: string) => records.delete(key),
    },
  });
  return records;
}

afterEach(() => vi.unstubAllGlobals());

it("opens on the captured Fury set and matches its independently simulated sheet", () => {
  const app = createPractice(engine, profile, false, scene, "");
  const { current, defaults } = app.setup;
  expect(profileStatus(app.setup)).toMatchObject({ characterMatch: true, spread: "17/34/0", spec: "Fury" });
  expect(current.config.gear).toEqual(practiceGear(profile.gear.worn));
  expect(current.config.gear).toHaveLength(17);
  expect(current.config.gear.filter(({ enchant }) => enchant === 2543).map(({ slot }) => slot)).toEqual(latest ? ["head", "legs"] : ["legs"]);
  expect(current.snapshot.swing.main.total).toBeCloseTo(latest ? 2.74483 : 2.77228, 4);
  expect(current.snapshot.swing.off?.total).toBeCloseTo(latest ? 2.64680 : 2.67327, 4);
  const { stats } = engine.expectation(defaults, 2, 42);
  expect(stats).toMatchObject(latest ? { attackPower: 1310, strength: 411, agility: 315, hit: 9, stamina: 334, offHandHit: 19 } :
    { attackPower: 1304, strength: 408, agility: 325, hit: 7 });
  expect(stats?.crit).toBeCloseTo(latest ? 35.75 : 34.25);
  expect(stats?.haste).toBeCloseTo(latest ? 2.01 : 1);
  expect(defaults.consumables).toMatchObject({ ragePotion: "great", dynamite: false, sapper: false });
  expect(defaults.encounter).toMatchObject({ duration: 180, variation: 0, events: [] });
  expect(app.setup.opening().rage).toBe(0);
  const html = renderToStaticMarkup(<Start app={app} />);
  for (const text of ["Matches Fury snapshot", "Saved talents", "Worn Fury gear", "No boss events.", "Script opener",
    "Start practice", "X then 2", "Cmd+Wheel up", "Hold W", "0 rage", "Expected DPS"]) {
    expect(html.includes(text), text).toBe(true);
  }
});

it.runIf(latest)("uses all 17 worn pieces and switches among both snapshots and the unchanged plan", () => {
  const records = storage();
  const app = createPractice(engine, profile, false, scene, "");
  const { setup } = app;
  const worn = [
    ["head", 12640, 2543], ["neck", 22150, 0], ["shoulder", 226858, 0], ["back", 272414, 0],
    ["chest", 272479, 0], ["wrist", 12936, 927], ["hands", 226861, 927], ["waist", 272403, 0],
    ["legs", 226859, 2543], ["feet", 226857, 0], ["finger1", 272408, 0], ["finger2", 19325, 0],
    ["trinket1", 274444, 0], ["trinket2", 20130, 0], ["mainHand", 22384, 1900],
    ["offHand", 19103, 1900], ["ranged", 19107, 0],
  ];
  const rows = (config: typeof setup.defaults) => config.gear.map(g => [g.slot, g.id, g.enchant]);
  const swap = (pieces: Profile["gear"]["worn"]) => setup.apply(withGear(setup.current.draft, pieces));
  expect(rows(setup.defaults)).toEqual(worn);
  expect(setup.defaults.buffs).toEqual(engine.defaultConfig("troll").buffs);
  expect(profile.gear.previous?.capturedAt).toBe(earlierFuryCapture);
  const preview = { change: () => true, rejection: undefined, error: undefined };
  const gear = () => renderToStaticMarkup(<GearReview setup={setup} preview={preview} />);
  expect(gear()).toContain("Use 18:47:38 gear");
  expect(gear()).toContain("4 slots differ from the worn set");
  expect(gear()).toContain("Use planned gear");
  swap(profile.gear.previous!.worn);
  expect(rows(setup.current.config)).toEqual([["head", 16731, 0], ...worn.slice(1)]);
  expect(setup.current.snapshot.swing.main.total).toBeCloseTo(2.77228, 4);
  expect(profileStatus(setup)).toMatchObject({ previous: earlierFuryCapture, characterMatch: false, differences: ["head"] });
  expect(gear()).toContain("Use worn gear");
  expect(renderToStaticMarkup(<Start app={app} />)).toContain("Use 20:04:23 gear");
  const modified = {
    ...setup.current.draft, encounter: { ...setup.current.config.encounter, duration: 45, events: [early] },
    rotation: { ...setup.current.config.rotation, startingRage: 22 },
    consumables: { ...setup.current.config.consumables, ragePotion: "mighty" as const },
  };
  const [key] = records.keys();
  records.set(key, JSON.stringify({ version: 1, config: modified, confirmed: true, talentSnapshot: earlierFuryCapture }));
  const restored = createSetup(engine, profile, "");
  expect(restored.current.draft).toEqual(modified);
  expect(restored.current.confirmed).toBe(false);
  expect(restored.current.config.consumables.ragePotion).toBe("great");
  const active = withGear(restored.current.draft, profile.gear.worn);
  restored.apply(active);
  expect(active).toEqual({ ...modified, gear: setup.defaults.gear });
  expect(profileStatus(restored).characterMatch).toBe(true);
  expect(createSetup(engine, profile, "").current.draft).toEqual(active);
  swap(profile.gear.planned!);
  expect(profileStatus(setup).planned).toBe(true);
  const plan = new Map([
    ["neck", [15411, 0]], ["chest", [252484, 928]], ["trinket1", [22321, 0]], ["trinket2", [19289, 0]],
  ]);
  expect(rows(setup.current.config)).toEqual(worn.map(([slot,...item]) => [slot, ...plan.get(String(slot)) ?? item]));
  swap(profile.gear.worn);
  expect(setup.current.config).toEqual(setup.defaults);
});

it("shows the selected page, owner's four movement keys and separate defaults", () => {
  const app = createPractice(engine, profile, false, scene, "");
  const move = movementKeys(app);
  expect(move).toMatchObject({ left: "Q", right: "E", strafeLeft: "A", strafeRight: "D", autorun: "Backtick" });
  expect(move.confirmed.sort()).toEqual(["A", "D", "E", "Q"]);
  expect(move.defaults.sort()).toEqual(["S", "Space", "W"]);
  expect(move.zoomIn).toBe("Shift+Wheel down");
  expect(move.zoomOut).toBe("Shift+Wheel up");
  expect(move.target).toBe("Alt+Wheel down");
  const html = renderToStaticMarkup(<Start app={app} />);
  expect(html).toContain("Trainer defaults let you drag to orbit or steer");
  expect(html).toContain("hold both mouse buttons to run and hold the right button while turning to strafe");
  expect(profile.binds.find(b => b.key === "Z")?.command).toBe("NONE");
  expect(html).not.toContain("Reset camera (trainer only)");
  const noZ = { ...profile, binds: profile.binds.filter(b => b.key !== "Z") };
  const fallback = createPractice(engine, noZ, false, scene, "");
  expect(renderToStaticMarkup(<Start app={fallback} />)).toContain("Reset camera (trainer only)");
  const prep = practiceKeys(app, false);
  const combat = practiceKeys(app, true);
  expect(prep.get("bloodrage")).toBe("X");
  expect(prep.get("intercept")).toBe("2");
  expect(combat.get("bloodthirst")).toBe("5");
  expect(combat.get("heroic_strike")).toBe("Wheel up");
  expect(combat.get("cleave")).toBe("Wheel down");
  expect(combat.get("Cross")).toBe("Alt+0");
  expect(combat.get("Skull")).toBe("Alt+Minus");
  expect(combat.get(app.lookup("Great Rage Potion")!.id)).toBe("Shift+1");
  for (const step of app.setup.opening().steps) expect(prep.has(step.command), step.command).toBe(true);
  app.setup.apply({ ...app.config, talents: "--2" });
  expect(practiceKeys(app, true).has("bloodthirst")).toBe(false);
});

it("keeps the stationary pass-through confirmation separate from inferred melee reach", () => {
  const app = createPractice(engine, profile, false, scene, "");
  const field = app.setup.fields.find(f => f.path === "session.startingDistance");
  expect(field?.help).toContain(passThrough);
  const contact = (app: ReturnType<typeof createPractice>) =>
    practiceNotes(app).assumptions.find(note => note.id === "melee-contact")!;
  const note = contact(app);
  expect(note.text).toContain(passThrough);
  expect(note.text).toContain("logs omit facing and melee reach");
  expect(note.usedInstead).toContain("5 yards");
  const next = structuredClone(profile);
  next.capturedAt = "later";
  next.assumptions.find(entry => entry.id === note.id)!.text = note.text;
  expect(contact(createPractice(engine, next, false, scene, "")).text).toBe(note.text);
});

it("distinguishes the loaded gear, five older pulls and the later buffed sheet", () => {
  const setup = createSetup(engine, profile, "");
  const preview = { change: () => true, rejection: undefined, error: undefined };
  const review = () => renderToStaticMarkup(<GearReview setup={setup} preview={preview} />);
  const before = review();
  expect(before).toContain(`Items and enchants match the ${profile.capturedAt} snapshot.`);
  expect(before).toContain(latest ? "2 Arcanums of Rapidity. Initial swings are 2.745 / 2.647 s." :
    "1 Arcanum of Rapidity. Initial swings are 2.772 / 2.673 s.");
  expect(before).toContain("Dec 13 · You confirmed Persuader, Frostbite and both Arcanums for all five pulls.");
  expect(before).toContain("2.80 / 2.70 s. The model predicts 2.745 / 2.647 s before buffs.");
  expect(before).toContain("Dec 14, 20:04:23 · The Fury sheet shows both Arcanums, 2.01% gear haste, 17.31% melee haste");
  expect(before).toContain("2.39 / 2.30 s swings. Warchief’s Blessing and Rallying Cry were active on the sheet.");
  expect(before).toContain("Loading gear does not add these buffs.");
  setup.apply(editGear(setup.defaults, { slot: "offHand", id: 0, enchant: 0 }));
  expect(review()).not.toContain("all five pulls");
});

it("can actually pull by playing the displayed opener with the imported macros", () => {
  const app = createPractice(engine, profile, false, scene, "?duration=12");
  const { steps } = app.setup.opening();
  const keys = practiceKeys(app, false);
  const binds = steps.map(({ command }) => profile.binds.find(({ key }) => keyName(key) === keys.get(command))?.key);
  expect(binds).toEqual(["G", "X", "META-MOUSEWHEELUP", "1", "2"]);
  app.start("manual", 1);
  let previous = 0;
  for (const [i, { time }] of steps.entries()) {
    app.step(time - previous);
    app.pressKey(binds[i]!);
    previous = time;
  }
  expect(app.state()).toMatchObject({ phase: "fight", t: 0, travel: { kind: "intercept" } });
  app.step(12);
  const report = app.report()!;
  expect(report.timeline?.pullAt).toBeCloseTo(previous, 6);
  const accepted = report.timeline?.prepPresses?.filter(({ outcome }) => outcome === "cast");
  expect(accepted?.map(({ command }) => command)).toEqual(steps.slice(0, -1).map(({ command }) => command));
  expect(report.presses[0]).toMatchObject({ command: "intercept", outcome: "cast" });
  app.back();
});

it("distinguishes an alternative set, explicit review, the actual worn gear and stale confirmations", () => {
  storage();
  const setup = createSetup(engine, profile, "");
  const plan = { ...setup.defaults, gear: practiceGear(profile.gear.planned!) };
  setup.apply(plan);
  expect(profileStatus(setup).differences).toEqual([...(latest ? [] : ["head"]), "neck", "chest", "trinket1", "trinket2"]);
  expect(setup.current.reviewed).toBe(false);
  expect(setup.current.snapshot.swing.main.total).toBeCloseTo(2.74483, 4);
  expect(setup.current.snapshot.swing.off?.total).toBeCloseTo(2.64680, 4);
  setup.apply(plan, true, true);
  expect(profileStatus(setup).characterMatch).toBe(false);
  expect(createSetup(engine, profile, "").current).toMatchObject({ reviewed: true, confirmed: true });
  expect(createSetup(engine, { ...profile, capturedAt: "later" }, "").current).toMatchObject({ reviewed: false, confirmed: false });
  setup.apply(editGear(plan, { slot: "head", id: 12640, enchant: 0 }));
  expect(setup.current.reviewed).toBe(false);
  const worn = { ...plan, gear: practiceGear(profile.gear.worn) };
  setup.apply(worn);
  expect(setup.current.config).toEqual(setup.defaults);
  expect(profileStatus(setup).characterMatch).toBe(true);
  setup.apply({ ...worn, race: "Orc" });
  expect(profileStatus(setup).characterMatch).toBe(false);
  setup.apply({ ...worn, talents: "" });
  expect(profileStatus(setup).characterMatch).toBe(false);
});

it("keeps assumed Fury talents separate from a saved Arms snapshot even after review", () => {
  const previous: Profile = {
    ...profile,
    talents: {
      saved: { spec: "arms", nodes: [] },
      trainer: { string: profile.talents.trainer.string, origin: "assumed-standard-fury" },
    },
    gear: { worn: profile.gear.worn, trainer: profile.gear.planned! },
  };
  const setup = createSetup(engine, previous, "");
  expect(profileStatus(setup)).toMatchObject({
    spec: "Arms", saved: false, worn: false, talentLabel: "Assumed Fury talents", characterMatch: false,
  });
  setup.apply(setup.defaults, true, true);
  expect(profileStatus(setup)).toMatchObject({
    gearLabel: "You reviewed this practice set", talentLabel: "You confirmed these talents", characterMatch: false,
  });
  setup.apply({ ...setup.defaults, gear: practiceGear(previous.gear.worn) });
  expect(profileStatus(setup)).toMatchObject({ gearLabel: "Worn Arms gear", characterMatch: false });
});

it("preserves explicit stock overrides and offers a precise correction, leaving unknown quantities alone", () => {
  storage();
  const setup = createSetup(engine, profile, "");
  const consumables = { ...setup.defaults.consumables, ragePotion: "mighty" as const, dynamite: true, sapper: true };
  setup.apply({ ...setup.defaults, consumables });
  const { draft: restored, config: effective } = createSetup(engine, profile, "").current;
  expect(restored.consumables).toEqual(consumables);
  expect(effective.consumables).toEqual({ ...consumables, ragePotion: "great" });
  const { issues, corrected } = bagStatus(profile, restored);
  expect(issues).toHaveLength(3);
  expect(issues.join(" ")).toMatch(/Mighty Rage Potion.*Great Rage Potion.*SAF-T Clever Dynamite.*Goblin Sapper Charge/);
  expect(corrected).toEqual(setup.defaults.consumables);
  const unknown = { ...profile, itemCounts: undefined };
  expect(bagStatus(unknown, restored).corrected).toEqual({ ...consumables, ragePotion: "great" });
  expect(createSetup(engine, { ...profile, itemCounts: { "Great Rage Potion": 0 } }, "").defaults.consumables.ragePotion).toBe("none");
});

it("keeps a hypothetical rank separate across old saves, edits and reload", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "?duration=30");
  const mighty = { ...setup.defaults, consumables: { ...setup.defaults.consumables, ragePotion: "mighty" as const } };
  setup.apply(mighty);
  const [[key, raw]] = records;
  expect(JSON.parse(raw)).toMatchObject({ hypotheticalPotion: "mighty", config: { consumables: { ragePotion: "great" } } });
  records.set(key, JSON.stringify({ version: 1, config: mighty }));
  const old = createSetup(engine, profile, "");
  expect(old.current.config).toEqual(setup.defaults);
  expect(old.current.draft).toEqual(mighty);
  const changes = { ...old.current.draft, gear: practiceGear(profile.gear.planned!) };
  old.apply(changes);
  const restored = createSetup(engine, profile, "");
  expect(restored.current.draft).toEqual(changes);
  expect(restored.current.config.gear).toEqual(changes.gear);
  expect(restored.current.config.consumables.ragePotion).toBe("great");
  const rank = (p: Profile, draft = mighty) => practiceConfig(p, draft).consumables.ragePotion;
  expect(rank({ ...profile, ragePotion: "none" })).toBe("none");
  expect(rank({ ...profile, itemCounts: { "Great Rage Potion": 0 } })).toBe("none");
  expect(rank({ ...profile, itemCounts: undefined })).toBe("great");
  expect(rank({ ...profile, ragePotion: "mighty" })).toBe("mighty");
  restored.apply({ ...changes, consumables: bagStatus(profile, changes).corrected });
  expect(restored.current.draft).toBe(restored.current.config);
  expect(JSON.parse(records.get(key)!)).not.toHaveProperty("hypotheticalPotion");
});

it.each(["mighty", "great", "none"] as const)("scores the actionable potion when planning %s", (rank) => {
  const app = createPractice(engine, profile, false, scene, "?duration=30");
  const { setup } = app;
  const draft = { ...setup.defaults, consumables: { ...setup.defaults.consumables, ragePotion: rank } };
  setup.apply(draft);
  const effective = rank === "none" ? "none" : "great";
  expect(setup.current.config.consumables.ragePotion).toBe(effective);
  const plan = setup.expectation(draft);
  const expected = setup.expectation(setup.current.config);
  const positivePotions = (rows: { name: string; count: number }[]) =>
    rows.filter(row => row.name.endsWith("Rage Potion") && row.count > 0).map(row => [row.name, row.count]);
  if (rank === "mighty") {
    expect(positivePotions(plan.perFight.uses)).toEqual([["Mighty Rage Potion", 1]]);
    expect(plan.dps.mean).not.toBe(expected.dps.mean);
    expect(renderToStaticMarkup(<Start app={app} />)).toContain("Mighty Rage Potion is hypothetical. Practice and its estimate use Great Rage Potion.");
  }
  for (const mode of ["manual", "autopilot"] as const) {
    app.start(mode, 2953009322);
    if (mode === "manual") {
      app.step(0.25);
      app.pressKey("SHIFT-1");
      app.pressKey("X");
      app.pressKey("2");
    }
    app.step(35);
    const report = app.report()!;
    expect(report.config.consumables.ragePotion).toBe(effective);
    expect(report.expectation).toEqual(expected);
    const used = rank === "none" ? [] : [["Great Rage Potion", 1]];
    expect(positivePotions(report.tally.uses)).toEqual(used);
    expect(positivePotions(report.expectation.perFight.uses)).toEqual(used);
    if (mode === "manual") {
      const cast = report.inputLog.filter(line => line.includes("Rage Potion · cast"));
      expect(cast).toEqual(rank === "none" ? [] : [expect.stringContaining("Great Rage Potion · cast")]);
    }
    app.back();
    expect(setup.current.draft.consumables.ragePotion).toBe(rank);
  }
});

it("uses the same starting rage with every preparation mode and migrates an older save", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "");
  for (const prepull of [true, false]) for (const autoPrepull of [true, false]) {
    const config = { ...setup.defaults,
      session: { ...setup.defaults.session, autoPrepull },
      rotation: { ...setup.defaults.rotation, startingRage: 37, prepull },
    };
    setup.apply(config);
    expect(setup.current.snapshot.rage).toBe(37);
    expect(setup.opening().rage).toBe(37);
  }
  const [[key, raw]] = records;
  const saved = JSON.parse(raw);
  delete saved.config.session.prepullRage;
  delete saved.config.encounter.events;
  saved.config.rotation.inFront = true;
  saved.config.encounter.inFront = false;
  records.set(key, JSON.stringify(saved));
  const restored = createSetup(engine, profile, "");
  expect(restored.current.snapshot.rage).toBe(37);
  expect(restored.opening().rage).toBe(37);
  expect(restored.current.warnings.join(" ")).toContain("37 starting rage");
  expect(restored.current.config.encounter.events).toEqual([]);
  expect(restored.current.config.encounter.inFront).toBe(true);
  expect(restored.current.snapshot.inFront).toBe(true);
  const field = restored.fields.find(({ path }) => path === "encounter.inFront")!;
  restored.apply(editField(restored.current.config, field, false));
  expect(restored.current.config.rotation.inFront).toBe(false);
  expect(restored.current.snapshot.inFront).toBe(false);
});

it("validates each marker, preserves earlier accepted settings and recovers just the valid rows", () => {
  const records = storage();
  const setup = createSetup(engine, profile, "?duration=12");
  const one = withMarker(setup.defaults, 0, { ...early, id: "  Check position  " });
  const both = withMarker(one, 1, late);
  setup.apply(both);
  expect(markerTime(late, 12)).toBe(9);
  expect(markerIssue(both.encounter)).toBeUndefined();
  expect(withMarker(both, 1)).toEqual(one);
  expect(() => setup.apply(withMarker(both, 1, early))).toThrow(/already exists/);
  expect(() => setup.apply(withMarker(both, 0, { ...early, trigger: { kind: "time", at: 12.01 } }))).toThrow(/extend/);
  expect(() => setup.apply(withMarker(both, 1, { ...late, trigger: { kind: "health", remaining: -0.01 } }))).toThrow(/0 to 100/);
  expect(setup.current.config).toEqual(both);
  const [[key, raw]] = records;
  const saved = JSON.parse(raw);
  saved.config.encounter.events.splice(1, 0, { ...early, id: "Bad", damage: 5 }, early);
  records.set(key, JSON.stringify(saved));
  const { current } = createSetup(engine, profile, "");
  expect(current.config).toEqual(both);
  expect(current.warnings.join(" ")).toContain("Unexpected marker fields");
});

it("uses the 5,000-fight seed 42 estimate for the exact report config regardless of key order", () => {
  const setup = createSetup(engine, profile, "?duration=12");
  const config = withMarker(setup.defaults, 0, early);
  const estimate = setup.expectation(config);
  expect(estimate).toMatchObject({ iterations: 5000, seed: 42 });
  const reordered = { ...config, session: Object.fromEntries(Object.entries(config.session).reverse()) };
  expect(referenceKey(reordered as typeof config)).toEqual(referenceKey(config));
  expect(setup.expectation(reordered as typeof config)).toBe(estimate);
  expect(referenceKey(setup.defaults)).not.toEqual(referenceKey(config));
  expect(estimate).toEqual(engine.expectation(config, 5000, 42));
});
