import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPractice, useFrame } from "../../../app/src/controller";
import { wrap } from "../../../app/src/engine/wasmEngine";
import { assemble } from "../../../app/src/scene/stage";
import { standins } from "../../../app/src/scene/standins";
import * as T from "../../../app/node_modules/three";
import type { SceneSetup } from "../../../contracts/scene";

const root = resolve(import.meta.dirname, "../../..");
const pkg = root + "/engine-wasm/pkg/forever_trainer_engine";
const profile = JSON.parse(readFileSync(root + "/profile/profile.json", "utf8"));
const wasm = await import(pkg + ".js");
wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") });
const engine = wrap(wasm);

async function fixture() {
  vi.stubGlobal("ResizeObserver", class { observe() {} });
  const element = () => ({ style: {}, setAttribute() {}, append() {}, remove() {} });
  vi.stubGlobal("document", { createElementNS: element, createElement: element, getElementById: element });
  const joint = new T.Bone();
  joint.name = "dummy";
  const scene = new T.Group();
  scene.add(joint);
  const animations = ["idle","hit_light_r","defeated"].map((name,i) => new T.AnimationClip(name, 1, [
    new T.NumberKeyframeTrack("dummy.position[x]", [0, 1], [0, i]),
  ]));
  const setup = {
    scene: new T.Scene(),
    assets: {
      manifest: {}, standins, rig: async () => undefined,
      model: async (key:string) => key === "target" ? {scene, animations} : undefined,
    },
    container: { clientWidth:1728, clientHeight:1117, append() {}, querySelectorAll: () => [] },
    renderer:null, canvas:{},
  } as unknown as SceneSetup;
  const stage = await assemble(setup, {gear:[], twoHand:false, shield:false});
  const app = createPractice(engine, profile, false, stage, "?duration=120");
  return {app, stage, joint};
}
afterEach(() => vi.unstubAllGlobals());

it("keeps the HUD in combat, advances the ending, then shows exactly the original engine result", async () => {
  const {app, stage, joint} = await fixture();
  app.start("autopilot",7);
  app.fastForward(116);
  let now = performance.now();
  let contact = -1;
  for(let f=0; f<450 && !app.report(); f++){
    app.frame(now+=1000/60);
    if(app.state().phase === "ending"){
      if(contact<0) contact=app.state().t;
      expect(useFrame.getState().snapshot?.finished).toBe(false);
      expect(app.active()).toBe(false);
      expect(stage.ending?.remaining).toBeGreaterThan(0);
    }
  }
  expect(app.state().phase).toBe("results");
  expect(stage.ending?.remaining).toBeLessThanOrEqual(0);
  expect(joint.position.x).toBeCloseTo(2);
  const session=engine.createSession(app.config,7,"autopilot");
  const blows = session.advance(130).filter(e => e.kind === "damage" && e.amount > 0 && e.outcome !== "tick");
  const lastHit = blows.at(-1)!;
  expect(contact).toBeGreaterThanOrEqual(lastHit.t - 1e-6);
  expect(contact - lastHit.t).toBeLessThan(1 / 60 + 1e-6);
  expect(app.report()?.tally.damage).toBeGreaterThan(0);
  expect(app.report()?.tally.damage).toBe(session.finish().tally.damage);
  session.dispose();
  app.start("manual",7);
  expect(stage.ending).toBeUndefined();
  expect(joint.position.x).toBe(0);
  app.back();
});

it("accepts a skip without recording a practice input", async () => {
  const {app} = await fixture();
  app.start("manual",7);
  app.fastForward(120);
  expect(app.state().phase).toBe("ending");
  app.pressKey("Q");
  expect(app.state().phase).toBe("results");
  expect(app.report()?.presses).toHaveLength(0);
});

it("steps an injected strike and end without advancing the session", async () => {
  const {app, stage, joint} = await fixture();
  app.start("manual",7);
  stage.hooks.freeze(true);
  stage.hooks.fire({kind:"damage",source:"mh_white",outcome:"hit",amount:123,label:"Swing",t:0});
  app.fastForward(.1);
  expect(joint.position.x).toBeCloseTo(.1);
  stage.hooks.fire({kind:"phase",phase:"end",t:0});
  app.fastForward(.6);
  expect(joint.position.x).toBeCloseTo(1.2);
  app.fastForward(2);
  expect(joint.position.x).toBeCloseTo(2);
  expect(app.state().t).toBe(0);
  expect(app.report()).toBeNull();
  app.back();
});
