"use strict";

const { setTimeout: delay } = require("node:timers/promises");
const { loadavg } = require("node:os");
const { install } = require("./observer.cjs");
const { summarize } = require("./metrics.cjs");
const { full, pull, route, script } = require("./route.cjs");

function resource(app, target, screen, time) {
  const display = screen.getDisplayMatching(target.getBounds());
  const wc = target.webContents;
  const processes = app.getAppMetrics().map(({ type, cpu, memory, pid }) => [
    pid === wc.getOSProcessId() ? "Trainer" : type, cpu.percentCPUUsage, cpu.cumulativeCPUUsage ?? null,
    cpu.idleWakeupsPerSecond, memory.workingSetSize,
  ]);
  return {
    atMs: time(), load: loadavg(), processes, visible: target.isVisible(), focus: target.isFocused(),
    minimized: target.isMinimized(), contentFocus: wc.isFocused(), fullScreen: target.isSimpleFullScreen(),
    occluded: typeof target.isOccluded === "function" ? target.isOccluded() : null,
    throttle: wc.backgroundThrottling, content: target.getContentSize(), dpr: display.scaleFactor,
    hz: display.displayFrequency > 0 ? display.displayFrequency : null, zoom: wc.getZoomFactor(),
  };
}

function visible(row) {
  return row.visible && row.focus && !row.minimized && row.contentFocus && row.fullScreen &&
    row.occluded !== true && row.throttle !== false && row.content[0] === 1728 && row.content[1] === 1117 &&
    row.dpr === 2 && row.zoom === 1;
}

async function run({ app, target, screen, save, fail, done, startMs, mode }) {
  const wc = target.webContents;
  const attempts = route(mode);
  const expected = script(attempts);
  const ms = () => performance.now() - startMs;
  const native = {
    attachedMs: ms(), samples: [], sync: [],
    processFields: ["type", "percentCPUUsage", "cpuSeconds", "wakeupsPerSecond", "workingSetKB"],
    syncFields: ["mainStartMs", "rendererNowMs", "mainEndMs", "label"],
  };
  const result = {
    version: 1, mode, passed: false, native, script: expected, sends: [], checkpoints: [],
    scriptFields: ["event", "code", "meta", "attempt", "plannedAfterClickMs"],
    sendFields: ["scriptIndex", "mainMs", "lateMs"],
  };
  let step = "initial", attached = false, timer, violated = false;
  const home = "trainer://local/index.html";
  const sample = () => {
    try {
      const row = resource(app, target, screen, ms);
      native.samples.push(row);
      if (!visible(row)) violated = true;
    } catch {
      violated = true;
    }
  };
  const guard = () => {
    if (violated || target.isDestroyed() || wc.isDestroyed() || !target.isFocused() || !wc.isFocused() ||
        !target.isVisible() || !wc.isAudioMuted() || wc.getURL() !== home) throw Error("foreground");
  };
  const evaluate = expression => {
    guard();
    return wc.executeJavaScript(expression);
  };
  const snapshot = async label => {
    const begin = ms();
    const current = await evaluate("window.__nativePacing.snapshot()");
    native.sync.push([begin, current.now, ms(), label]);
    if (current.problems.length) throw Error("renderer");
    return current;
  };
  const pauseUntil = async time => {
    while (ms() < time) {
      if (violated) throw Error("foreground");
      await delay(Math.max(1, Math.min(time - ms(), 1000)));
    }
  };
  const waitFor = async (label, test, remaining) => {
    const limit = ms() + remaining;
    do {
      const current = await snapshot(label);
      if (test(current)) {
        result.checkpoints.push({ label, ...current });
        return current;
      }
      await delay(label === "startup" ? 100 : 65);
    } while (ms() < limit);
    throw Error("phase");
  };
  const send = (event, time) => {
    guard();
    const when = ms();
    if (time !== undefined) result.sends.push([result.sends.length, when, when - time]);
    wc.sendInputEvent(event);
    return when;
  };
  async function click(button) {
    const query = "window.__nativePacing.button(" + JSON.stringify(button) + ")";
    const p = await evaluate(query);
    if (!p) throw Error("control");
    send({ type: "mouseMove", ...p });
    await delay(75);
    const again = await evaluate(query);
    if (!again || again.x !== p.x || again.y !== p.y) throw Error("shifted");
    send({ type: "mouseDown", ...p, button: "left", clickCount: 1 });
    await delay(75);
    return send({ type: "mouseUp", ...p, button: "left", clickCount: 1 }, ms());
  }
  async function play({ button, duration, actions }, index) {
    const id = index + 1;
    step = "button " + id;
    const anchor = await click(button);
    step = "manual " + id;
    const snapshot = await waitFor(step, s => s.attempts === id && s.phase === "prepull", 4500);
    if (snapshot.distance !== 15 || snapshot.damage !== 0 || snapshot.stance !== "berserker") throw Error("setup");
    let next = 1000, at = 0;
    const milestones = [1000, 3200, 9100, 65000, 145000, 179000];
    for (const action of actions) {
      if (action.time >= next) {
        await pauseUntil(anchor + next);
        step = "attempt " + id + " at " + next;
        const state = await waitFor(step, () => true, 1000);
        if (next === 1000 && (state.phase !== "prepull" || state.stance !== "battle" || !(state.distance < 15))) {
          throw Error("opener");
        }
        if (next >= 3200 && state.phase !== "fight") throw Error("fight");
        next = milestones[++at] ?? Infinity;
      }
      await pauseUntil(anchor + action.time);
      send(action.send, anchor + action.time);
    }
    await pauseUntil(anchor + pull + duration);
    if (duration === full) {
      step = "results " + id;
      await waitFor(step, s => s.phase === "results", 30000);
      await delay(2500);
      await waitFor("review " + id, s => s.phase === "results", 1000);
    } else {
      step = "smoke";
      await waitFor(step, s => s.phase === "fight" && s.seconds >= duration / 1000, 3000);
      await delay(125);
    }
  }
  try {
    if (process.env.GAUNTLET_RESERVED !== "1" || !Number.isFinite(startMs)) throw Error("reservation");
    sample();
    guard();
    native.displayHz = native.samples[0].hz;
    timer = setInterval(sample, 1000);
    step = "observe";
    const begin = ms();
    const initial = await evaluate("(" + install + ")(" + JSON.stringify(expected) + ")");
    attached = true;
    native.sync.push([begin, initial.now, ms(), "observer"]);
    step = "startup";
    await waitFor(step, s => s.ready && s.phase === "start", 60000);
    native.readyMs = ms();
    await delay(550);
    for (const [index, attempt] of attempts.entries()) await play(attempt, index);
    step = "final";
    await snapshot(step);
    sample();
    guard();
  } catch {
    result.failure = violated ? "foreground" : step;
  } finally {
    clearInterval(timer);
    native.stopMs = ms();
  }
  try {
    if (attached && !wc.isDestroyed() && wc.getURL() === home) {
      result.raw = await wc.executeJavaScript("window.__nativePacing.stop()");
      result.summary = summarize(result);
      result.passed = !result.failure && !result.summary.problems.length;
    }
    await save(result);
    await done();
  } catch {
    fail(Error("foreground " + (result.failure ?? (result.passed ? "exit" : "incomplete measurement"))));
  }
}

module.exports = { run, visible };
