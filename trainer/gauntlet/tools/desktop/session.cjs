const assert = require("node:assert/strict");

function key(code, type, modifiers) {
  const map = { MetaLeft: ["Meta", 91], AltLeft: ["Alt", 18], Escape: ["Escape", 27], Space: [" ", 32] };
  const mark = code.at(-1);
  const [name, vk] = map[code] ?? [mark.toLowerCase(), mark.charCodeAt(0)];
  return { type, code, key: name, windowsVirtualKeyCode: vk, modifiers };
}

function frame(seconds) {
  const api = window.__trainer;
  api.step(seconds);
  const s = api.state();
  const a = s.actors?.find((actor) => actor.id === "player");
  return {
    phase: s.phase, t: s.t, elapsed: s.elapsed, seconds: s.duration,
    auto: s.autoPrepull, mode: s.mode, stance: s.stance, rage: s.rage, distance: s.distance,
    travel: s.travel?.kind, melee: s.inMelee, controls: s.controls, location: a?.position, facing: a?.facing,
    shield: s.equipment?.shield, jumping: s.airborne, execute: s.inExecute, damage: s.damage,
    focus: document.activeElement?.tagName, lock: !!document.pointerLockElement,
  };
}

function results() {
  const r = window.__trainer.report();
  const commands = r.presses.map(({ command, outcome, t, reason, ground }) => ({ command, outcome, t, reason, ground }));
  return {
    title: document.querySelector("h1")?.textContent,
    mode: r.mode, seed: r.seed, seconds: r.tally.seconds, damage: r.tally.damage, dps: r.tally.dps,
    expected: r.expectation.dps.mean, samples: r.expectation.iterations, findings: r.findings.length,
    moves: r.timeline?.movement?.length, practiceStock: r.config.consumables.dynamite,
    gear: r.config.gear.length, phase: window.__trainer.state().phase, standIns: r.standIns,
    presses: commands.length, cursor: commands.filter((item) => item.ground),
    casts: [...new Set(commands.filter((item) => item.outcome === "cast").map((item) => item.command))],
    attempts: [...new Set(commands.map((item) => item.command))],
    input: window.desktopInput,
  };
}

async function sound() {
  const api = window.__trainer;
  const s = api.audio();
  const notes = s.log.filter((row) => row.event.kind === "damage" && row.event.amount > 0);
  const result = {
    ready: s.ready, state: s.state, running: s.running, stalls: s.stalls, dropped: s.dropped,
    meter: s.meter, events: s.log.length, damageCues: notes.length,
  };
  if (notes.length) {
    const note = notes[0];
    const audio = await api.renderAudio([note]);
    result.first = {
      source: note.event.source, kind: note.kind, amount: note.event.amount, startTime: note.startTime,
      contactTime: note.contactTime, sampleRate: audio.sampleRate, peak: audio.peak,
      rms: audio.rms, samplesClipped: audio.clipped,
    };
  }
  return result;
}

async function exercise(send, proof) {
  const points = proof.points = {};
  const gaps = proof.gaps = [];
  const expect = (ok, message) => { if (!ok) gaps.push(message); };
  const call = async (fn, ...params) => {
    const result = await send("Runtime.evaluate", {
      expression: "(" + fn + ")(..." + JSON.stringify(params) + ")",
      awaitPromise: true, returnByValue: true,
    });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const step = async (name, seconds = 0) => {
    proof.at = name;
    const s = await call(frame, seconds);
    expect(!s.lock, "pointer lock requested during " + name);
    return points[name] = s;
  };
  const dispatch = (code, type, modifiers = 0) => send("Input.dispatchKeyEvent", key(code, type, modifiers));
  const down = (code, flags) => dispatch(code, "rawKeyDown", flags);
  const up = (code, flags) => dispatch(code, "keyUp", flags);
  async function tap(code, flags = 0) {
    const held = flags === 4 ? "MetaLeft" : flags === 1 ? "AltLeft" : null;
    if (held) await down(held, flags);
    await down(code, flags);
    await up(code, flags);
    if (held) await up(held, 0);
  }
  const mouse = (type, point, other = {}) => send("Input.dispatchMouseEvent", { type, ...point, ...other });
  async function find(selector, label = "") {
    proof.at = "find " + selector + " " + label;
    return call(async (selector, label) => {
      for (let n = 0; n < 240; n++) {
        const candidate = [...document.querySelectorAll(selector)].find((el) =>
          !el.disabled && el.getClientRects().length && el.textContent.trim().startsWith(label));
        if (candidate) {
          candidate.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
          const rect = candidate.getBoundingClientRect();
          const x = Math.round(rect.left + rect.width / 2);
          const y = Math.round(rect.top + rect.height / 2);
          if (candidate.contains(document.elementFromPoint(x, y))) return { x, y };
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw Error("missing selectable control");
    }, selector, label);
  }
  async function click(selector, label) {
    const at = await find(selector, label);
    await mouse("mouseMoved", at);
    await mouse("mousePressed", at, { button: "left", buttons: 1, clickCount: 1 });
    await mouse("mouseReleased", at, { button: "left", buttons: 0, clickCount: 1 });
  }
  proof.at = "freeze and inspect";
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  proof.start = await call(async () => {
    const api = window.__trainer;
    await api.ready;
    api.freeze(true);
    window.desktopInput = { keys: [], wheel: 0, clicks: 0, cursor: null };
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.altKey) window.desktopInput.keys.push([e.code, e.metaKey, e.altKey, e.isTrusted]);
    }, true);
    addEventListener("mousemove", (e) => { window.desktopInput.cursor = [e.clientX, e.clientY, e.isTrusted]; }, true);
    addEventListener("wheel", (e) => { if (e.isTrusted) window.desktopInput.wheel++; }, true);
    addEventListener("click", (e) => { if (e.isTrusted) window.desktopInput.clicks++; }, true);
    return {
      title: document.querySelector("h1")?.textContent, origin: location.origin,
      standIns: api.state().standIns, phase: api.state().phase, frozen: api.scene().frozen,
      bridge: typeof window.trainerManualControls, node: typeof window.require,
      viewport: [innerWidth, innerHeight], focusEmulated: true,
    };
  });
  assert.equal(proof.start.phase, "start");
  assert.equal(proof.start.frozen, true);
  assert.equal(proof.start.bridge, "function");
  assert.equal(proof.start.node, "undefined");
  assert.deepEqual(proof.start.standIns, []);
  await click("button", "Consumables");
  await click('[aria-label="Dynamite"]');
  await click('[role="option"]', "SAF-T Clever Dynamite");
  await find('[aria-label="Dynamite"]', "SAF-T");
  proof.practiceStockWarning = await call(() => document.body.innerText.includes("uses practice stock"));
  expect(proof.practiceStockWarning, "stock warning missing");
  await click("button", "Start practice");
  const idle = await step("idle", 2);
  assert.equal(idle.phase, "prepull");
  assert.equal(idle.seconds, 180);
  assert.equal(idle.auto, false);
  expect(idle.t === 0 && idle.rage === 0 && idle.damage === 0, "premature pull");
  await click('button[aria-label="Sound settings"]');
  await find('input[aria-label="Master volume"]');
  await down("KeyW");
  const w = await step("soundW", 1 / 60);
  expect(w.controls.forward === 1 && w.distance < idle.distance, "Sound panel swallowed W");
  await call(() => window.dispatchEvent(new Event("blur")));
  const blurred = await step("syntheticBlur", 1 / 60);
  expect(blurred.controls.forward === 0 && blurred.distance === w.distance, "held movement survived DOM blur");
  await up("KeyW");
  await tap("Escape");
  for (const [key, axis, sign] of [["Q", "turn", -1], ["E", "turn", 1], ["A", "strafe", -1], ["D", "strafe", 1]]) {
    await down("Key" + key);
    const held = await step(key, 1 / 60);
    await up("Key" + key);
    const released = await step(key + "Up");
    expect(held.controls[axis] === sign && released.controls[axis] === 0, "incorrect axis for " + key);
  }
  await tap("Digit1", 4);
  const battle = await step("command1", 1.6);
  expect(battle.stance === "battle", "Command+1 stance");
  await tap("Digit2");
  const rush = await step("charge", 0.2);
  const contact = await step("contact", 1.8);
  expect(rush.distance < battle.distance && rush.distance > contact.distance, "charge trajectory");
  assert.ok(contact.phase === "fight" && contact.melee, "no melee contact");
  const cursor = proof.cursor = { x: 848, y: 510 };
  await mouse("mouseMoved", cursor);
  await tap("Digit3", 1);
  await step("alt3", 2);
  await tap("Digit2", 4);
  const shield = await step("command2", 2);
  expect(shield.stance === "defensive", "Command+2 stance");
  await tap("Digit3", 4);
  const dual = await step("command3", 2);
  expect(dual.stance === "berserker", "Command+3 stance");
  await tap("KeyX");
  await tap("Digit5");
  await mouse("mouseWheel", cursor, { deltaX: 0, deltaY: -100 });
  await tap("Space");
  const jump = await step("jump", 0.2);
  expect(jump.jumping, "jump missing");
  await step("land", 1.4);
  proof.at = "manual rotation";
  let active = points.land;
  for (let index = 0; active.t < 178 && index < 120; index++) {
    const code = active.execute ? "Digit7" : ["Digit4", "Digit5", "Digit8", "Digit5"][index % 4];
    await tap(code);
    active = await call(frame, 1.6);
    if (active.execute && !points.execute) points.execute = active;
  }
  expect(points.execute?.execute === true, "execute phase never reached");
  await step("end", 5);
  proof.at = "results";
  proof.report = await call(results);
  const r = proof.report;
  expect(r.phase === "results" && r.title === "Session results" && r.mode === "manual", "Results did not mount");
  expect(r.seconds === 180 && r.damage > 0 && r.dps > 0 && r.expected > 0 && r.samples === 5000, "report figures");
  expect(r.gear === 17 && r.findings > 0 && r.moves > 0 && r.standIns.length === 0, "report completeness");
  expect(r.practiceStock && r.cursor.some((p) => p.outcome === "cast" && Number.isFinite(p.ground.x) &&
    Number.isFinite(p.ground.z)), "ground projection");
  expect(r.input.wheel > 0 && r.attempts.some((name) => /heroic[ _]?strike/i.test(name)), "wheel input");
  expect(r.input.cursor?.[0] === cursor.x && r.input.cursor?.[1] === cursor.y && r.input.cursor?.[2], "trusted cursor");
  for (const digit of ["Digit1", "Digit2", "Digit3"]) {
    expect(r.input.keys.some(([key, meta, , trusted]) => key === digit && meta && trusted), "missing trusted " + digit);
  }
  proof.at = "muted audio graph";
  proof.audio = await call(sound);
  const a = proof.audio;
  expect(a.ready && a.running && a.damageCues > 0 && a.meter?.audible > 0 && a.first?.peak > 0 &&
    a.first?.rms > 0 && a.first?.samplesClipped === 0, "no verified impact signal");
  assert.deepEqual(gaps, []);
}

module.exports = { exercise, key };
