function installProbe() {
  const api = window.__trainer;
  const inputs = [];
  for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'wheel']) {
    addEventListener(type, event => {
      if (type === 'mousemove' && !event.buttons) return;
      const key = event.code ?? (type === 'wheel' ? event.deltaY : event.buttons);
      inputs.push([api.state()?.t, type, key, event.isTrusted, event.shiftKey, event.metaKey]);
    }, { capture: true, passive: true });
  }
  const audio = () => {
    if (typeof api.audio !== 'function') return null;
    const a = api.audio();
    const cues = (a?.log ?? []).filter(c => c.event?.kind === 'damage' && c.event.amount > 0 && c.gain > 0);
    return {
      running: a?.running, blocked: a?.blocked, error: a?.error, volume: a?.settings?.volume,
      muted: a?.settings?.muted, voices: a?.voices, dropped: a?.dropped, meter: a?.meter,
      lastHit: cues.at(-1) && { t: cues.at(-1).event.t, kind: cues.at(-1).kind, gain: cues.at(-1).gain },
    };
  };
  const sample = () => {
    const s = api.state() ?? {};
    const keys = ['t', 'duration', 'elapsed', 'finished', 'phase', 'mode', 'distance', 'travel', 'rage', 'stance',
      'damage', 'targetHealthPct', 'inExecute', 'heroicStrikeQueued', 'autoAttacking', 'player', 'target', 'actors',
      'position', 'facing', 'height', 'playerHealth', 'maxHealth', 'camera', 'controls', 'inMelee', 'facingTarget',
      'moving', 'airborne', 'turning', 'speed', 'inFront'];
    const values = Object.fromEntries(keys.map(k => [k, s[k] ?? s.snapshot?.[k]]).filter(([, v]) => v !== undefined));
    if (values.actors) values.actors = values.actors.map(({ id, position, facing, health, maxHealth, grounded }) =>
      ({ id, position, facing, health, maxHealth, grounded }));
    const draw = api.scene?.();
    const actor = a => a && ({ position: a.position, facing: a.facing, screen: a.screen });
    const camera = draw?.camera;
    return {
      ...values, gcd: s.gcd?.remaining, melee: s.commands?.bloodthirst?.reason ?? (s.commands?.bloodthirst?.usable && 'ready'),
      audio: audio(), deniedWalk: document.body.innerText.includes('Only out of combat'),
      draw: draw && { time: draw.time, frozen: draw.frozen, player: actor(draw.player), target: actor(draw.target),
        camera: camera && { heading: camera.heading, pitch: camera.pitch, distance: camera.distance, requested: camera.requested } },
    };
  };
  const step = seconds => typeof api.step === 'function' ? api.step(seconds) : api.fastForward(seconds);
  const advance = ticks => {
    for (let i = 0; i < ticks; ++i) step(1 / 60);
    return api.state()?.t;
  };
  const scriptStart = () => {
    for (let i = 0; i < 600 && api.state()?.t < 1e-9; ++i) step(1 / 60);
    if (!api.state()?.t) throw Error('The scripted countdown never reached a combat tick');
    return api.state().t;
  };
  const results = async () => {
    const s = api.state();
    if (!s?.finished && Math.abs(s?.t - s?.duration) < 1e-6) step(1 / 60);
    if (s?.finished || s?.phase === 'ending' || api.state()?.t >= s?.duration) api.freeze(false);
    else return { error: 'Clock never reached the end of the fight', inputs };
    let settled = false;
    for (let i = 0; i < 3600; i++) {
      await new Promise(requestAnimationFrame);
      const ready = document.querySelector('main.results') || [...document.querySelectorAll('button')]
        .some(b => !b.disabled && /Save JSON/i.test(b.innerText));
      if (!ready || document.querySelector('[data-pricing="pending"]')) continue;
      if (!/Replaying your presses|Testing script changes|Refining prices/i.test(document.body.innerText) && api.report()) {
        settled = true;
        break;
      }
    }
    const r = api.report();
    if (!r) return { error: 'Report never appeared', inputs };
    const pricing = document.querySelector('main.results')?.dataset.pricing;
    const actions = [...document.querySelectorAll('main.results button')]
      .filter(b => /Practice same seed|Try again|Practice moment|Save JSON/i.test(b.innerText))
      .map(b => ({ title: b.innerText.trim(), enabled: !b.disabled && b.getAttribute('aria-disabled') !== 'true' }));
    const practice = [...document.querySelectorAll('main.results button')].find(b => b.innerText.trim() === 'Practice moment');
    const card = practice?.parentElement?.firstElementChild;
    const drill = card && { title: card.querySelector('span')?.innerText, text: card.innerText };
    const hints = document.body.innerText.split('\n').filter(line => /Turn with|Strafe with/i.test(line));
    return {
      inputs, settled, pricing, actions, drill, hints, ui: document.body.innerText.slice(0, 1800),
      report: {
        mode: r.mode, seed: r.seed, version: r.engineVersion, config: r.config, tally: r.tally,
        presses: r.presses, deniedByReason: r.deniedByReason, warnings: r.warnings, standIns: r.standIns,
        prepPresses: r.timeline?.prepPresses, executeAt: r.timeline?.executeAt,
        wrongFacing: r.timeline?.wrongFacing, inFront: r.timeline?.inFront, outOfRange: r.timeline?.outOfRange,
        expectation: r.expectation, findings: r.findings?.map(f => {
          const { ability, command, firstMove, effect, testedAt, method, reproducedDps, testedDps, standardError, pending } = f.evidence ?? {};
          return { id: f.id, title: f.title, gap: f.dpsGap, ability, command, firstMove, effect, testedAt, method,
            reproducedDps, testedDps, standardError, pending, spans: f.spans?.map(({ start, end }) => [start, end]) };
        }),
      },
    };
  };
  window.__sessionProbe = { sample, advance, scriptStart, results };
  return { hooks: Object.keys(api), tick: typeof api.step === 'function' ? 'step' : 'fastForward' };
}

function traceMotion(state, scene) {
  const s = state.snapshot ?? state;
  const actor = id => s.actors?.find(a => a.id === id);
  return {
    player: actor('player')?.position, target: actor('target')?.position,
    facing: actor('player')?.facing, heading: scene?.camera?.heading,
    drawn: scene?.player?.position, dummy: scene?.target?.position,
    playerScreen: scene?.player?.screen, targetScreen: scene?.target?.screen,
    controls: state.controls, frozen: scene?.frozen, phase: state.phase ?? s.phase,
    speed: s.speed, travel: s.travel?.kind, inMelee: s.inMelee, facingTarget: s.facingTarget, inFront: s.inFront,
  };
}

export function plan({ seconds, seed, dir, mode, opener, route = 'baseline', passageFrames = false }) {
  const steps = [];
  const add = step => steps.push({ ...step, quiet: true });
  const evaluate = (name, js) => add({ do: 'eval', name, js });
  const observe = name => evaluate(name, '__sessionProbe.sample()');
  const press = k => add({ do: 'realkey', k });
  const down = k => add({ do: 'keydown', k });
  const up = k => add({ do: 'keyup', k });
  const mouse = (action, args) => add({ do: 'mouse', action, ...args });
  const move = (x, y) => mouse('move', { x, y, steps: 4 });
  const shot = name => add({ do: 'shot', path: dir + '/' + name + '.jpg' });
  const manual = mode === 'manual';
  add({ do: 'viewport', w: 1728, h: 1117 });
  add({ do: 'open', query: '?duration=' + seconds });
  evaluate('freeze', '__trainer.freeze(true); 1');
  add({ do: 'start', mode, seed, frozen: true });
  evaluate('probe', `__trainer.freeze(true); (${installProbe.toString()})()`);
  observe('start');
  let frame = 0;
  const frames = options => {
    const trace = manual && passageFrames && (frame < 37 ? 'charge' : frame >= 942 && frame < 994 ? 'both' :
      frame >= 1030 && frame < 1082 ? 'return' : undefined);
    add({ do: 'frames', ...options, ...(trace && { trace, exact: true, sample: '(' + traceMotion + ')(state, scene)' }) });
  };
  const events = [];
  const at = (tick, act, name, capture = false) => events.push({ tick, act, name, capture });
  const wheel = dy => mouse('wheel', { dy });
  if (manual) {
    evaluate('prepare', 'typeof __trainer.step === "function" ? __sessionProbe.advance(24) : null');
    press('Meta+Digit1');
    evaluate('prepareCharge', 'typeof __trainer.step === "function" ? __sessionProbe.advance(107) : null');
    observe('battle');
    press('Digit2');
    observe('pull');
    evaluate('checkPull', 'if (__trainer.state().phase !== "fight" && !__trainer.state().started) throw Error("The keyboard pull did not start combat. No forced opener."); true');
    at(1, null, 'chargeStart', true);
    at(14, null, 'chargeMiddle', true);
    at(27, null, 'chargeApproach', true);
    at(37, null, 'contact', true);
    for (const [tick, key, name] of opener) at(tick, () => press(key), name);
    at(70, () => down('KeyW'), 'forwardStart');
    at(88, () => up('KeyW'), 'forwardEnd', true);
    at(93, () => press('Space'), 'jumpStart');
    at(116, null, 'jumpPeak', true);
    at(164, null, 'jumpEnd', true);
    at(230, () => down('KeyA'), 'strafeStart');
    at(249, () => { up('KeyA'); down('KeyD'); }, 'strafeLeft', true);
    at(268, () => up('KeyD'), 'strafeEnd');
    at(273, () => down('KeyQ'), 'turnStart');
    at(292, () => { up('KeyQ'); down('KeyE'); }, 'turnLeft', true);
    at(311, () => up('KeyE'), 'turnEnd');
    for (const [button, start, prefix] of [['left', 355, 'orbit'], ['right', 395, 'steer']]) {
      at(start, () => { move(845, 388); mouse('down', { button }); }, prefix + 'Start', true);
      at(start + 2, () => move(973, 406));
      at(start + 12, null, prefix + 'Drag', true);
      at(start + 15, () => move(845, 388));
      at(start + 26, () => mouse('up', { button }), prefix + 'End');
      at(start + 29, () => move(990, 369), prefix + 'Released');
    }
    at(462, () => down('Shift'), 'zoomStart');
    at(464, () => wheel(-120));
    at(487, null, 'zoomOut', true);
    at(489, () => wheel(120));
    at(509, () => up('Shift'), 'zoomEnd');
    at(548, () => down('KeyS'), 'backStart');
    at(605, () => up('KeyS'), 'backEnd', true);
    at(607, () => press('Digit8'), 'rangeTest');
    at(611, () => down('KeyW'));
    at(641, () => up('KeyW'), 'backReturn', true);
    at(739, null, 'bareWheelStart');
    at(740, () => wheel(-120));
    at(743, null, 'heroicStrike');
    at(756, () => shot('combat'));
    at(942, () => { move(850, 388); mouse('down', { button: 'left' }); mouse('down', { button: 'right' }); }, 'bothStart');
    const releaseBoth = () => { mouse('up', { button: 'left' }); mouse('up', { button: 'right' }); };
    if (route === 'pass-through') {
      at(954, null, 'bothNear', true);
      at(980, null, 'bothPast', true);
      at(994, releaseBoth, 'bothEnd', true);
      at(1005, () => press('Digit8'), 'facingTest');
      at(1010, () => { move(850, 388); mouse('down', { button: 'right' }); });
      at(1012, () => move(1478, 388));
      at(1020, null, 'frontSteer', true);
      at(1022, () => mouse('up', { button: 'right' }));
      at(1030, () => down('KeyW'), 'returnStart');
      at(1042, null, 'returnNear', true);
      at(1068, null, 'returnPast', true);
      at(1082, () => up('KeyW'), 'returnEnd', true);
      at(1089, null, 'returnStopped');
      at(1090, () => { move(1478, 388); mouse('down', { button: 'right' }); });
      at(1092, () => move(850, 388));
      at(1100, null, 'rearSteer', true);
      at(1102, () => mouse('up', { button: 'right' }));
      at(1110, null, 'rearReleased');
    } else at(954, releaseBoth, 'bothEnd');
    const execute = Math.ceil(seconds * 60 * 0.8);
    for (let cycle = 0, tick = 1370; tick < execute; tick += 486, cycle++) {
      const actions = [[150, 'wheel'], [298, 'Digit4'], [401, 'Digit5']];
      if (cycle % 2) actions.push([0, 'Digit1']);
      if (cycle % 4 === 0) actions.push([0, 'KeyG']);
      if (!cycle) actions.push([95, 'Minus'], [100, 'Digit0']);
      if (cycle > 0 && cycle % 8 === 0) actions.push([65, 'KeyX']);
      for (const [delay, key] of actions) {
        if (tick + delay < execute) at(tick + delay, () => key === 'wheel' ? wheel(-120) : press(key));
      }
    }
    for (let tick = execute + 12; tick < seconds * 60; tick += 96) {
      at(tick, () => press('Digit7'), tick === execute + 12 ? 'execute' : undefined);
    }
  } else {
    evaluate('tick-1', '__sessionProbe.scriptStart()');
    observe('scriptFirst');
    frame = 1;
    at(60, null, 'scriptOpen');
    at(600, null, 'scriptFight');
  }
  at(seconds * 60, null, 'end');
  for (const { tick, act, name, capture } of events.sort((a, b) => a.tick - b.tick)) {
    if (tick < frame || tick > seconds * 60) throw Error('Invalid step order: ' + tick);
    const before = capture ? tick - 1 : tick;
    if (frame < before) {
      frames({ count: before - frame, dt: 1 / 60, stride: 0 });
      frame = before;
    }
    if (capture) {
      if (frame + 1 !== tick) throw Error('Capture collides with another event: ' + name);
      frames({ count: 1, dt: 1 / 60, dir, prefix: name, clip: { x: 432, y: 191, width: 864, height: 540 } });
      frame++;
    }
    act?.();
    if (name) observe(name);
  }
  evaluate('results', '__sessionProbe.results()');
  shot('results');
  return steps;
}
